import { useCallback, useEffect, useRef } from 'react';
import { useTheme, type Theme } from '@mui/material/styles';
import { releaseSpeed } from './useBottomSheetDrag';
import { prefersReducedMotion, releaseTiming } from '../utils/revMotion';
import {
  hasTextSelection,
  suppressPostNavigation,
} from '../utils/textSelection';
import {
  EDGE_GUTTER_PX,
  canTabSwipeFrom,
  claimSwipe,
  insideSwipeBack,
  releaseSwipe,
  swipeArmed,
  swipeAxis,
  swipeFade,
  swipeOutcome,
  swipeShift,
  type SwipeDirection,
} from '../utils/tabSwipe';
import { createSwipePeek, type SwipePeekColors } from '../utils/swipePeek';

const SETTLE_MS = 240;
const SETTLE_EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
/** The content carries on from the finger's speed as it goes. */
const LEAVE_MIN_MS = 120;
const LEAVE_MAX_MS = 220;
/** It leaves at least this far past where the finger let it go. */
const LEAVE_PAST_PX = 56;
const LEAVE_WIDTH_FRACTION = 0.45;
/** The new tab normally settles the content long before this. */
const LEAVE_SAFETY_MS = 900;
/** A click this soon after a swipe is the finger lifting, not a tap. */
const SWALLOW_CLICK_MS = 400;
/** Keeps posts shut for the whole swipe; letting go shortens it. */
const HOLD_POSTS_SHUT_MS = 60_000;
const SPEED_SAMPLES = 12;

type Drag = {
  id: number;
  x: number;
  y: number;
  axis: 'x' | null;
  shift: number;
  width: number;
  samples: { y: number; at: number }[];
  /** The tab whose name rides in beside the content, if any. */
  peek: SwipeDirection | null;
};

export interface TabSwipeOptions {
  /** Whether there is a tab that way. */
  canGo: (direction: SwipeDirection) => boolean;
  /** The content has slid out: open the tab that way. */
  onCommit: (direction: SwipeDirection) => void;
  /** The name of the tab that way, shown beside the content as it moves. */
  label?: (direction: SwipeDirection) => string | null | undefined;
}

function peekColors(theme: Theme): SwipePeekColors {
  return {
    text: theme.palette.text.primary,
    fill: theme.palette.background.paper,
    border: theme.palette.divider,
    armedText: theme.palette.primary.contrastText,
    armedFill: theme.palette.primary.main,
  };
}

/**
 * Swipe sideways on `node` to change tab. The content follows the finger,
 * fading a little, with the next tab's name riding in beside it; it gives
 * only a little at the first and last tab, and slides out before
 * `onCommit`. Call `settle` once the new tab is showing. Touch and pen only,
 * so a mouse still selects text. Give the node `touch-action: pan-y
 * pinch-zoom` so the page keeps scrolling up and down.
 *
 * Inside a window that closes with a swipe to the right (useSwipeBack), the
 * first tab leaves that swipe to the window.
 *
 * The listeners are native: React's stopPropagation can't hide a gesture
 * from them, and menus and dialogs portaled out of the content never reach
 * them.
 */
export function useTabSwipe(
  node: HTMLElement | null,
  options: TabSwipeOptions
) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const theme = useTheme();
  const colorsRef = useRef(peekColors(theme));
  colorsRef.current = peekColors(theme);
  const settleRef = useRef(() => {});

  useEffect(() => {
    if (!node) return;
    let drag: Drag | null = null;
    let restTimer = 0;
    let commitTimer = 0;
    let commitDirection: SwipeDirection = 1;
    let swallowUntil = 0;
    const peek = createSwipePeek();

    // Nothing stays on the content once it rests: a transform would trap
    // position: fixed children such as the portrait video stage.
    const clear = () => {
      window.clearTimeout(restTimer);
      node.style.transition = '';
      node.style.transform = '';
      node.style.opacity = '';
      node.style.willChange = '';
    };
    settleRef.current = () => {
      if (drag?.axis !== 'x') clear();
    };

    const commit = () => {
      window.clearTimeout(commitTimer);
      commitTimer = 0;
      optionsRef.current.onCommit(commitDirection);
    };

    const springBack = () => {
      peek.hide();
      node.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}, opacity ${SETTLE_MS}ms ease`;
      node.style.transform = '';
      node.style.opacity = '';
      restTimer = window.setTimeout(clear, SETTLE_MS + 20);
    };

    /** Names the tab the content is moving toward, if there is one. */
    const showPeek = (active: Drag, direction: SwipeDirection | null) => {
      const label =
        direction && optionsRef.current.canGo(direction)
          ? optionsRef.current.label?.(direction)
          : null;
      const want = label ? direction : null;
      if (want === active.peek) return;
      active.peek = want;
      if (!label || !want) {
        peek.hide();
        return;
      }
      const box = node.getBoundingClientRect();
      const top = Math.max(0, box.top);
      const bottom = Math.min(window.innerHeight, box.bottom);
      peek.show(
        label,
        want,
        {
          left: box.left,
          right: box.right,
          middle:
            bottom - top > 80 ? (top + bottom) / 2 : window.innerHeight / 2,
        },
        colorsRef.current
      );
    };

    const down = (event: PointerEvent) => {
      // The lifting finger's click comes before any new press, and Android
      // sends none after a swipe, so this press is a real tap.
      swallowUntil = 0;
      if (drag || !event.isPrimary || event.pointerType === 'mouse') return;
      // The sides are for Android's back gesture, or the window's own.
      if (
        event.clientX < EDGE_GUTTER_PX ||
        event.clientX > window.innerWidth - EDGE_GUTTER_PX
      ) {
        return;
      }
      if (hasTextSelection() || !canTabSwipeFrom(event.target, node)) return;
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        axis: null,
        shift: 0,
        width: node.clientWidth || window.innerWidth,
        samples: [{ y: event.clientX, at: performance.now() }],
        peek: null,
      };
    };

    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const direction: SwipeDirection = dx < 0 ? 1 : -1;
      if (!drag.axis) {
        const axis = swipeAxis(dx, event.clientY - drag.y);
        if (!axis) return;
        if (axis === 'y') {
          drag = null;
          return;
        }
        // Back past the first tab is the window's: it closes.
        if (
          direction === -1 &&
          !optionsRef.current.canGo(-1) &&
          insideSwipeBack(node)
        ) {
          drag = null;
          return;
        }
        drag.axis = 'x';
        claimSwipe(drag.id);
        // Post opens from a window listener that runs before `up`, so a
        // swipe dragged back near where it started would open it.
        suppressPostNavigation(HOLD_POSTS_SHUT_MS);
        // A second swipe while the first slides out: open that tab now, so
        // this one moves on from it.
        if (commitTimer) commit();
        window.clearTimeout(restTimer);
        try {
          node.setPointerCapture(event.pointerId);
        } catch {
          // Not a live pointer, as in tests.
        }
        if (!prefersReducedMotion()) {
          node.style.transition = 'none';
          node.style.opacity = '';
          node.style.willChange = 'transform, opacity';
        }
      }
      drag.samples.push({ y: event.clientX, at: performance.now() });
      if (drag.samples.length > SPEED_SAMPLES) drag.samples.shift();
      const canGo = optionsRef.current.canGo(direction);
      drag.shift = swipeShift(dx, canGo, drag.width);
      if (prefersReducedMotion()) return;
      node.style.transform = `translate3d(${drag.shift}px, 0, 0)`;
      node.style.opacity = canGo
        ? String(swipeFade(drag.shift, drag.width))
        : '';
      showPeek(drag, dx ? direction : null);
      peek.move(drag.shift, canGo && swipeArmed(dx, drag.width));
    };

    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const done = drag;
      drag = null;
      if (done.axis !== 'x') return;
      releaseSwipe(done.id);
      swallowUntil = performance.now() + SWALLOW_CLICK_MS;
      suppressPostNavigation();
      const { canGo } = optionsRef.current;
      const velocity = releaseSpeed(done.samples, performance.now());
      const direction = swipeOutcome(
        event.clientX - done.x,
        velocity,
        done.width,
        { next: canGo(1), prev: canGo(-1) }
      );
      if (!direction) {
        springBack();
        return;
      }
      commitDirection = direction;
      peek.hide();
      if (prefersReducedMotion()) {
        clear();
        commit();
        return;
      }
      // On out the way it was going, at the finger's speed, as it fades.
      const target =
        -direction *
        Math.max(
          Math.abs(done.shift) + LEAVE_PAST_PX,
          done.width * LEAVE_WIDTH_FRACTION
        );
      const { duration, easing } = releaseTiming(
        Math.abs(target - done.shift),
        direction === 1 ? -velocity : velocity,
        { min: LEAVE_MIN_MS, max: LEAVE_MAX_MS }
      );
      node.style.transition = `transform ${duration}ms ${easing}, opacity ${duration}ms linear`;
      node.style.transform = `translate3d(${target}px, 0, 0)`;
      node.style.opacity = '0';
      commitTimer = window.setTimeout(commit, duration);
      restTimer = window.setTimeout(clear, LEAVE_SAFETY_MS);
    };

    // The browser took the gesture, as a scroll or a pinch.
    const cancel = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const claimed = drag.axis === 'x';
      const id = drag.id;
      drag = null;
      if (!claimed) return;
      releaseSwipe(id);
      // Shortens the hold on posts from the start of the swipe.
      suppressPostNavigation();
      springBack();
    };

    // Stopped on its way down to the post under the finger, so React's
    // onClick never sees it and the post does not open.
    const click = (event: MouseEvent) => {
      if (performance.now() > swallowUntil) return;
      swallowUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    };

    node.addEventListener('pointerdown', down, { passive: true });
    node.addEventListener('pointermove', move, { passive: true });
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('click', click, true);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
      window.clearTimeout(commitTimer);
      if (drag) releaseSwipe(drag.id);
      // Gone mid-swipe: don't keep posts shut for the full hold.
      if (drag?.axis === 'x') suppressPostNavigation();
      settleRef.current = () => {};
      peek.destroy();
      clear();
    };
  }, [node]);

  const settle = useCallback(() => settleRef.current(), []);
  return { settle };
}
