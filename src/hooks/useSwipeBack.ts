import { useEffect, useRef, useState } from 'react';
import { backdropClasses, dialogClasses } from '@mui/material';
import { releaseSpeed } from './useBottomSheetDrag';
import { prefersReducedMotion, releaseTiming } from '../utils/revMotion';
import {
  hasTextSelection,
  suppressPostNavigation,
} from '../utils/textSelection';
import { EDGE_GUTTER_PX, isSwipeClaimed, swipeAxis } from '../utils/tabSwipe';
import {
  backSwipeCloses,
  backSwipeShade,
  canBackSwipeFrom,
  edgeBackFrame,
  edgeBackProgress,
  markBackSwipeArrival,
  type BackSwipeMode,
} from '../utils/pageSwipe';

/** The side bar's own motion, so a window closes the way it does. */
const SLIDE_OUT_MIN_MS = 170;
const SLIDE_OUT_MAX_MS = 300;
const EDGE_OUT_MS = 200;
const EDGE_OUT_EASE = 'cubic-bezier(0.4, 0, 1, 1)';
const SETTLE_MS = 260;
const SETTLE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** The window's corners round as it shrinks under a pull from the edge. */
const CARD_RADIUS_PX = 24;
/** The edge it shows as it slides off. */
const SLIDE_SHADOW = '-12px 0 40px rgba(0, 0, 0, 0.35)';
/** A window still here this long after closing didn't go: it comes back. */
const RESTORE_AFTER_MS = 900;
/** A click this soon after a swipe is the finger lifting, not a tap. */
const SWALLOW_CLICK_MS = 400;
/** Keeps posts shut for the whole swipe; letting go shortens it. */
const HOLD_POSTS_SHUT_MS = 60_000;
const SPEED_SAMPLES = 12;
// Fixed bars a window draws itself, such as a header pinned on a phone,
// are this close to its top. A moving window carries them along.
const PIN_SEARCH = [
  ':scope > *',
  ':scope > * > *',
  ':scope > * > * > *',
  ':scope > * > * > * > *',
].join(', ');

type Drag = {
  id: number;
  target: EventTarget | null;
  x: number;
  y: number;
  edge: 'left' | 'right' | null;
  mode: BackSwipeMode | null;
  dx: number;
  dy: number;
  width: number;
  samples: { y: number; at: number }[];
};

type Saved = { element: HTMLElement; style: Record<string, string> };

export interface SwipeBackOptions {
  /** Off where a window stays put, such as on a computer. */
  enabled: boolean;
  /** The window has gone off screen: close it. */
  onBack: () => void;
  /** Lies behind the window and darkens what it uncovers. */
  scrim?: HTMLElement | null;
  /**
   * Parts of the window kept elsewhere in the page, such as a phone header
   * portaled to <body>. They move with it. Asked as each swipe starts.
   */
  companions?: () => readonly HTMLElement[];
}

const MOVED_STYLES = [
  'transform',
  'transform-origin',
  'transition',
  'opacity',
  'will-change',
  'clip-path',
];

function save(element: HTMLElement, keys: string[]): Saved {
  const style: Record<string, string> = {};
  for (const key of keys) {
    style[key] = element.style.getPropertyValue(key);
  }
  return { element, style };
}

function restore({ element, style }: Saved) {
  for (const [key, value] of Object.entries(style)) {
    if (value) element.style.setProperty(key, value);
    else element.style.removeProperty(key);
  }
}

/**
 * Swipe a window away on a phone, the two ways Android has: slide it off to
 * the right from anywhere, the way the side bar closes, or pull in from the
 * right edge, where it shrinks back like Android's predictive back and goes
 * once let go. The left edge slides it too. `onBack` runs once it has gone.
 *
 * Tabs inside it (useTabSwipe) hear the finger first: they keep the swipe
 * while there is a tab that way, and pass a swipe back past the first tab
 * to the window. Touch and pen only. The node gets `touch-action: pan-y
 * pinch-zoom` while this is on, so the page still scrolls up and down.
 */
export function useSwipeBack(
  node: HTMLElement | null,
  { enabled, onBack, scrim = null, companions }: SwipeBackOptions
) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const companionsRef = useRef(companions);
  companionsRef.current = companions;

  useEffect(() => {
    if (!node || !enabled) return;
    let drag: Drag | null = null;
    let restTimer = 0;
    let doneTimer = 0;
    let swallowUntil = 0;
    let leaving = false;
    // Inline styles as they were before a swipe moved anything.
    let saved: Saved[] = [];
    // The window, and whatever of it lies elsewhere, moving as one.
    let movers: HTMLElement[] = [node];

    const marked = save(node, ['touch-action']);
    node.setAttribute('data-swipe-back', 'on');
    node.style.touchAction = 'pan-y pinch-zoom';

    /** Puts every style a swipe changed back. */
    const clear = () => {
      window.clearTimeout(restTimer);
      restTimer = 0;
      saved.forEach(restore);
      saved = [];
      movers = [node];
      node.removeAttribute('data-swipe-back-active');
      leaving = false;
    };

    // A transform makes the window the box its fixed bars are placed in, so
    // each is moved to where it already shows before the window moves.
    const pinFixedBars = (box: DOMRect) => {
      const viewport = window.innerHeight;
      node.querySelectorAll<HTMLElement>(PIN_SEARCH).forEach((element) => {
        const style = window.getComputedStyle(element);
        if (style.position !== 'fixed') return;
        const top = parseFloat(style.top);
        const bottom = parseFloat(style.bottom);
        saved.push(save(element, ['top', 'bottom']));
        if (Number.isFinite(top)) element.style.top = `${top - box.top}px`;
        if (Number.isFinite(bottom)) {
          element.style.bottom = `${bottom + box.bottom - viewport}px`;
        }
      });
    };

    const prepare = (mode: BackSwipeMode) => {
      window.clearTimeout(restTimer);
      clear();
      const box = node.getBoundingClientRect();
      const viewport = window.innerHeight;
      movers = [
        node,
        ...(companionsRef.current?.() ?? []).filter(
          (element) => element !== node && !node.contains(element)
        ),
      ];
      movers.forEach((element) => saved.push(save(element, MOVED_STYLES)));
      saved.push(save(node, ['box-shadow']));
      if (scrim) {
        saved.push(save(scrim, ['opacity', 'visibility', 'transition']));
      }
      pinFixedBars(box);
      node.setAttribute('data-swipe-back-active', mode);
      // Shrinks about the middle of what shows of the window, as a card cut
      // to the screen.
      const middle =
        (Math.max(box.top, 0) + Math.min(box.bottom, viewport)) / 2;
      for (const element of movers) {
        element.style.transition = 'none';
        element.style.willChange = 'transform';
        if (mode === 'slide') continue;
        const own = element === node ? box : element.getBoundingClientRect();
        const top = Math.max(0, -own.top);
        const bottom = Math.max(0, own.bottom - viewport);
        // Only corners at the screen's corners round.
        const upper = own.top <= 1 ? CARD_RADIUS_PX : 0;
        const lower = own.bottom >= viewport - 1 ? CARD_RADIUS_PX : 0;
        element.style.transformOrigin = `50% ${middle - own.top}px`;
        element.style.clipPath = `inset(${top}px 0px ${bottom}px 0px round ${upper}px ${upper}px ${lower}px ${lower}px)`;
      }
      if (mode === 'slide') node.style.boxShadow = SLIDE_SHADOW;
      if (scrim) {
        scrim.style.transition = 'none';
        scrim.style.visibility = 'visible';
        scrim.style.opacity = String(backSwipeShade(mode, 0));
      }
    };

    /** Every part of the window to `transform`, and so on. */
    const place = (
      transform: string,
      transition?: string,
      opacity?: string
    ) => {
      for (const element of movers) {
        if (transition !== undefined) element.style.transition = transition;
        element.style.transform = transform;
        if (opacity !== undefined) element.style.opacity = opacity;
      }
    };

    const paint = (active: Drag) => {
      if (!active.mode) return;
      if (active.mode === 'slide') {
        const x = Math.max(0, active.dx);
        place(`translate3d(${x}px, 0, 0)`);
        if (scrim) {
          scrim.style.opacity = String(
            backSwipeShade('slide', x / active.width)
          );
        }
        return;
      }
      const frame = edgeBackFrame(
        edgeBackProgress(active.dx, active.width),
        active.width,
        active.dy
      );
      place(`translate3d(${frame.x}px, ${frame.y}px, 0) scale(${frame.scale})`);
    };

    const settleBack = (mode: BackSwipeMode) => {
      place(
        'translate3d(0, 0, 0)',
        `transform ${SETTLE_MS}ms ${SETTLE_EASE}, opacity ${SETTLE_MS}ms ease`,
        '1'
      );
      if (scrim) {
        scrim.style.transition = `opacity ${SETTLE_MS}ms ease`;
        scrim.style.opacity = String(
          mode === 'slide' ? backSwipeShade('slide', 0) : 0
        );
      }
      restTimer = window.setTimeout(clear, SETTLE_MS + 20);
    };

    const finish = () => {
      window.clearTimeout(doneTimer);
      doneTimer = 0;
      markBackSwipeArrival();
      onBackRef.current();
      // Normally the window is gone by now. One still here didn't close,
      // so it comes back rather than stay off screen.
      restTimer = window.setTimeout(() => {
        if (!node.isConnected) return;
        settleBack('slide');
      }, RESTORE_AFTER_MS);
    };

    const leave = (done: Drag, velocity: number) => {
      leaving = true;
      if (done.mode === 'slide') {
        const x = Math.max(0, done.dx);
        const target = done.width + 24;
        const { duration, easing } = releaseTiming(target - x, velocity, {
          min: SLIDE_OUT_MIN_MS,
          max: SLIDE_OUT_MAX_MS,
        });
        place(
          `translate3d(${target}px, 0, 0)`,
          `transform ${duration}ms ${easing}`
        );
        if (scrim) {
          scrim.style.transition = `opacity ${duration}ms linear`;
          scrim.style.opacity = '0';
        }
        doneTimer = window.setTimeout(finish, duration);
        return;
      }
      const frame = edgeBackFrame(
        edgeBackProgress(done.dx, done.width),
        done.width,
        done.dy
      );
      place(
        `translate3d(${frame.x - 32}px, ${frame.y}px, 0) scale(${frame.scale * 0.9})`,
        `transform ${EDGE_OUT_MS}ms ${EDGE_OUT_EASE}, opacity ${EDGE_OUT_MS}ms ${EDGE_OUT_EASE}`,
        '0'
      );
      if (scrim) {
        scrim.style.transition = `opacity ${EDGE_OUT_MS}ms ease`;
        scrim.style.opacity = '0';
      }
      doneTimer = window.setTimeout(finish, EDGE_OUT_MS);
    };

    const down = (event: PointerEvent) => {
      swallowUntil = 0;
      // A second finger, as a pinch starts: the swipe is over.
      if (drag && event.pointerId !== drag.id) {
        const was = drag;
        drag = null;
        if (was.mode) {
          suppressPostNavigation();
          settleBack(was.mode);
        }
        return;
      }
      if (leaving || !event.isPrimary || event.pointerType === 'mouse') return;
      if (hasTextSelection()) return;
      const edge =
        event.clientX <= EDGE_GUTTER_PX
          ? 'left'
          : event.clientX >= window.innerWidth - EDGE_GUTTER_PX
            ? 'right'
            : null;
      drag = {
        id: event.pointerId,
        target: event.target,
        x: event.clientX,
        y: event.clientY,
        edge,
        mode: null,
        dx: 0,
        dy: 0,
        width: window.innerWidth || node.clientWidth,
        samples: [{ y: event.clientX, at: performance.now() }],
      };
    };

    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.dx = event.clientX - drag.x;
      drag.dy = event.clientY - drag.y;
      if (!drag.mode) {
        const axis = swipeAxis(drag.dx, drag.dy);
        if (!axis) return;
        // Tabs inside took it, or it is a scroll.
        if (axis === 'y' || isSwipeClaimed(drag.id)) {
          drag = null;
          return;
        }
        const mode: BackSwipeMode | null =
          drag.edge === 'right'
            ? drag.dx < 0
              ? 'edge'
              : null
            : drag.dx > 0
              ? 'slide'
              : null;
        // Checked only once it is a sideways swipe: every tap and scroll
        // starts here too.
        if (!mode || !canBackSwipeFrom(drag.target, node, drag.edge !== null)) {
          drag = null;
          return;
        }
        drag.mode = mode;
        suppressPostNavigation(HOLD_POSTS_SHUT_MS);
        try {
          node.setPointerCapture(event.pointerId);
        } catch {
          // Not a live pointer, as in tests.
        }
        if (!prefersReducedMotion()) prepare(mode);
      }
      drag.samples.push({ y: event.clientX, at: performance.now() });
      if (drag.samples.length > SPEED_SAMPLES) drag.samples.shift();
      if (!prefersReducedMotion()) paint(drag);
    };

    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const done = drag;
      drag = null;
      if (!done.mode) return;
      swallowUntil = performance.now() + SWALLOW_CLICK_MS;
      suppressPostNavigation();
      done.dx = event.clientX - done.x;
      const velocity = releaseSpeed(done.samples, performance.now());
      const closes = backSwipeCloses(done.mode, done.dx, velocity, done.width);
      if (prefersReducedMotion()) {
        if (closes) onBackRef.current();
        return;
      }
      if (closes) leave(done, done.mode === 'slide' ? velocity : -velocity);
      else settleBack(done.mode);
    };

    // The browser took the gesture, as a scroll or a pinch.
    const cancel = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const was = drag;
      drag = null;
      if (!was.mode) return;
      suppressPostNavigation();
      if (!prefersReducedMotion()) settleBack(was.mode);
    };

    // Stopped on its way down to whatever was under the finger.
    const click = (event: MouseEvent) => {
      if (performance.now() > swallowUntil) return;
      swallowUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    };

    node.addEventListener('pointerdown', down, { passive: true });
    node.addEventListener('pointermove', onMove, { passive: true });
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('click', click, true);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
      window.clearTimeout(doneTimer);
      if (drag?.mode) suppressPostNavigation();
      clear();
      node.removeAttribute('data-swipe-back');
      restore(marked);
    };
  }, [node, enabled, scrim]);
}

/**
 * useSwipeBack for an MUI dialog: give the returned ref to the Dialog. Its
 * paper slides away over the backdrop, which lightens as it goes, and
 * `onClose` runs once it has gone.
 */
export function useDialogSwipeBack(enabled: boolean, onClose: () => void) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const paper =
    root?.querySelector<HTMLElement>(`.${dialogClasses.paper}`) ?? null;
  const backdrop =
    root?.querySelector<HTMLElement>(`.${backdropClasses.root}`) ?? null;
  useSwipeBack(paper, { enabled, onBack: onClose, scrim: backdrop });
  return setRoot;
}
