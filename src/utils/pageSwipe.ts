import { playMotion } from './revMotion';

/**
 * Closing a window on a phone with a swipe, the two ways Android has: slide
 * it off to the right from anywhere, as the side bar closes, or pull in from
 * the right edge, where it shrinks back as the finger comes in and goes once
 * let go.
 */

/** 'slide' follows the finger to the right; 'edge' is Android's back. */
export type BackSwipeMode = 'slide' | 'edge';

/** Like the side bar: let go past a third of the way, or flick it. */
const SLIDE_CLOSE_FRACTION = 0.35;
const SLIDE_CLOSE_MIN_PX = 90;
/** A pull from the edge goes back sooner, as Android's does. */
const EDGE_CLOSE_FRACTION = 0.18;
const EDGE_CLOSE_MIN_PX = 64;
/** Across this share of the width the window has shrunk all it will. */
const EDGE_FULL_FRACTION = 0.5;
const FLICK_MIN_PX = 28;
/** The side bar's fling speed (350px/s). */
const FLICK_SPEED_PX_PER_MS = 0.35;

/** How small the window gets under the finger. */
const EDGE_MIN_SCALE = 0.9;
/** It leans toward the finger, but stays this far off the far side. */
const EDGE_MARGIN_PX = 8;
const EDGE_LIFT_PX = 16;

/** Velocity is px/ms in the swipe's own direction, so a fling back is < 0. */
function passes(travel: number, toward: number, distance: number): boolean {
  if (travel <= 0) return false;
  if (travel >= distance) return toward > -FLICK_SPEED_PX_PER_MS;
  return travel >= FLICK_MIN_PX && toward >= FLICK_SPEED_PX_PER_MS;
}

/**
 * Whether a released swipe closes the window. `dx` and `velocity` are
 * positive to the right, as the finger moved.
 */
export function backSwipeCloses(
  mode: BackSwipeMode,
  dx: number,
  velocity: number,
  width: number
): boolean {
  if (mode === 'slide') {
    return passes(
      dx,
      velocity,
      Math.max(SLIDE_CLOSE_MIN_PX, width * SLIDE_CLOSE_FRACTION)
    );
  }
  return passes(
    -dx,
    -velocity,
    Math.max(EDGE_CLOSE_MIN_PX, width * EDGE_CLOSE_FRACTION)
  );
}

/** How far along a pull from the right edge is, 0 to 1. */
export function edgeBackProgress(dx: number, width: number): number {
  if (dx >= 0 || width <= 0) return 0;
  return Math.min(1, -dx / (width * EDGE_FULL_FRACTION));
}

/**
 * The window under a pull from the right edge: it shrinks, leans toward the
 * finger, and rides up or down with it a little. Quick at first, then
 * gentler, as Android's.
 */
export function edgeBackFrame(
  progress: number,
  width: number,
  dy = 0
): { scale: number; x: number; y: number } {
  const p = Math.max(0, Math.min(1, progress));
  const eased = 1 - (1 - p) * (1 - p);
  const lift = Math.max(-EDGE_LIFT_PX, Math.min(EDGE_LIFT_PX, dy * 0.1));
  // Half the width it lost at its smallest, less the margin.
  const lean = Math.max(0, (width * (1 - EDGE_MIN_SCALE)) / 2 - EDGE_MARGIN_PX);
  return {
    scale: 1 - (1 - EDGE_MIN_SCALE) * eased,
    x: -lean * eased,
    y: lift * eased,
  };
}

/** How dark what lies behind is, 0 to 1, as the window moves away. */
export function backSwipeShade(mode: BackSwipeMode, progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  // Sliding away uncovers less and less to shade; a shrinking window keeps
  // the room behind it dark.
  return mode === 'slide' ? 1 - p : 1;
}

// Places with sideways gestures or controls of their own. A pull from the
// very edge still starts over pictures and players, as Android's does.
const NEVER = [
  '[data-no-swipe-back]',
  '[data-no-tab-swipe]',
  '[role="slider"]',
  '.MuiSlider-root',
  '[role="dialog"]',
  '[role="listbox"]',
  '[data-portrait-stage="true"]',
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ');
const NOT_FROM_MIDDLE = [
  'video',
  'iframe',
  '[data-embed-player]',
  '[data-audio-player]',
].join(', ');

/**
 * Whether a swipe that closes the window may start on `target`, inside the
 * window `root`. `fromEdge` is a press at the screen's side.
 */
export function canBackSwipeFrom(
  target: EventTarget | null,
  root: Element,
  fromEdge: boolean
): boolean {
  if (!(target instanceof Element)) return true;
  // Only what lies inside the window counts: a dialog's own paper is one.
  const inside = (found: Element | null) =>
    Boolean(found && found !== root && root.contains(found));
  if (inside(target.closest(NEVER))) return false;
  if (!fromEdge && inside(target.closest(NOT_FROM_MIDDLE))) return false;
  for (
    let node: Element | null = target;
    node && node !== root;
    node = node.parentElement
  ) {
    const style = window.getComputedStyle(node);
    // A control that takes every touch gesture for itself.
    if (style.touchAction === 'none') return false;
    // A row that scrolls sideways takes the swipe as a scroll.
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1
    ) {
      return false;
    }
  }
  return true;
}

// A window closed by a swipe has slid away already: the one under it comes
// in with a short fade rather than at once. Set as the swipe lets go, read
// by whichever page or the feed shows next.
const ARRIVAL_FRESH_MS = 1500;
/** The page a swipe uncovers comes in this quickly. */
const ARRIVAL_MS = 180;
let arrivalAt = 0;

export function markBackSwipeArrival() {
  arrivalAt = Date.now();
}

/** Whether the page now showing was uncovered by a swipe; asks only once. */
export function takeBackSwipeArrival(): boolean {
  const fresh = arrivalAt > 0 && Date.now() - arrivalAt < ARRIVAL_FRESH_MS;
  arrivalAt = 0;
  return fresh;
}

/** The page shown after a swipe closed the one above it: a short fade. */
export function playBackSwipeArrival(element: HTMLElement | null) {
  if (!element || !takeBackSwipeArrival()) return;
  void playMotion(element, [{ opacity: 0 }, { opacity: 1 }], {
    duration: ARRIVAL_MS,
    easing: 'ease-out',
  });
}
