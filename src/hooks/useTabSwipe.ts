import { useCallback, useEffect, useRef } from 'react';
import { releaseSpeed } from './useBottomSheetDrag';
import { prefersReducedMotion } from '../utils/revMotion';
import {
  hasTextSelection,
  suppressPostNavigation,
} from '../utils/textSelection';
import {
  EDGE_GUTTER_PX,
  canTabSwipeFrom,
  swipeAxis,
  swipeOutcome,
  swipeShift,
  type SwipeDirection,
} from '../utils/tabSwipe';

const SETTLE_MS = 240;
const SETTLE_EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
const LEAVE_MS = 160;
// Carries on from the finger and slows down as it fades.
const LEAVE_EASE = 'cubic-bezier(0.2, 0.6, 0.35, 1)';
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
};

export interface TabSwipeOptions {
  /** Whether there is a tab that way. */
  canGo: (direction: SwipeDirection) => boolean;
  /** The content has slid out: open the tab that way. */
  onCommit: (direction: SwipeDirection) => void;
}

/**
 * Swipe sideways on `node` to change tab. The content follows the finger,
 * gives a little at the first and last tab, and slides out before
 * `onCommit`; call `settle` once the new tab is showing. Touch and pen only,
 * so a mouse still selects text. Give the node `touch-action: pan-y
 * pinch-zoom` so the page keeps scrolling up and down.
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
  const settleRef = useRef(() => {});

  useEffect(() => {
    if (!node) return;
    let drag: Drag | null = null;
    let restTimer = 0;
    let commitTimer = 0;
    let commitDirection: SwipeDirection = 1;
    let swallowUntil = 0;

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
      node.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}`;
      node.style.transform = '';
      restTimer = window.setTimeout(clear, SETTLE_MS + 20);
    };

    const down = (event: PointerEvent) => {
      // The lifting finger's click comes before any new press, and Android
      // sends none after a swipe, so this press is a real tap.
      swallowUntil = 0;
      if (drag || !event.isPrimary || event.pointerType === 'mouse') return;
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
      };
    };

    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (!drag.axis) {
        const axis = swipeAxis(dx, event.clientY - drag.y);
        if (!axis) return;
        if (axis === 'y') {
          drag = null;
          return;
        }
        drag.axis = 'x';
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
          node.style.willChange = 'transform';
        }
      }
      drag.samples.push({ y: event.clientX, at: performance.now() });
      if (drag.samples.length > SPEED_SAMPLES) drag.samples.shift();
      drag.shift = swipeShift(dx, optionsRef.current.canGo(dx < 0 ? 1 : -1));
      if (!prefersReducedMotion()) {
        node.style.transform = `translate3d(${drag.shift}px, 0, 0)`;
      }
    };

    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const done = drag;
      drag = null;
      if (done.axis !== 'x') return;
      swallowUntil = performance.now() + SWALLOW_CLICK_MS;
      suppressPostNavigation();
      const { canGo } = optionsRef.current;
      const direction = swipeOutcome(
        event.clientX - done.x,
        releaseSpeed(done.samples, performance.now()),
        done.width,
        { next: canGo(1), prev: canGo(-1) }
      );
      if (!direction) {
        springBack();
        return;
      }
      commitDirection = direction;
      if (prefersReducedMotion()) {
        clear();
        commit();
        return;
      }
      const distance = Math.max(Math.abs(done.shift) + 24, done.width * 0.3);
      node.style.transition = `transform ${LEAVE_MS}ms ${LEAVE_EASE}, opacity ${LEAVE_MS}ms linear`;
      node.style.transform = `translate3d(${-direction * distance}px, 0, 0)`;
      node.style.opacity = '0';
      commitTimer = window.setTimeout(commit, LEAVE_MS);
      restTimer = window.setTimeout(clear, LEAVE_SAFETY_MS);
    };

    // The browser took the gesture, as a scroll or a pinch.
    const cancel = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const claimed = drag.axis === 'x';
      drag = null;
      if (!claimed) return;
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
      // Gone mid-swipe: don't keep posts shut for the full hold.
      if (drag?.axis === 'x') suppressPostNavigation();
      settleRef.current = () => {};
      clear();
    };
  }, [node]);

  const settle = useCallback(() => settleRef.current(), []);
  return { settle };
}
