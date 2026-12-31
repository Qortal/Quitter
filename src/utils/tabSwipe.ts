/** 1 is the next tab (a swipe to the left), -1 the one before. */
export type SwipeDirection = 1 | -1;

/** Movement before a swipe picks an axis. */
export const AXIS_SLOP_PX = 10;
/**
 * With touch-action pan-y the browser already took any mostly-upright
 * gesture as a scroll, so a stricter ratio would only leave dead gestures.
 */
export const AXIS_RATIO = 1.1;
/**
 * Android's back gesture starts this close to the screen's sides. Where
 * Android leaves it to the page, a window's own swipe back starts there.
 */
export const EDGE_GUTTER_PX = 28;

/** With no tab that way, the content gives this much at most. */
const RESIST_PX = 28;
const RESIST_SPREAD_PX = 120;
/** How much the content has faded once it has moved its whole width. */
const FOLLOW_FADE = 0.5;

const COMMIT_MIN_PX = 56;
const COMMIT_FRACTION = 0.22;
/** A quick flick changes tab before it reaches the full distance. */
const FLICK_MIN_PX = 28;
const FLICK_SPEED_PX_PER_MS = 0.45;

export function swipeAxis(dx: number, dy: number): 'x' | 'y' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < AXIS_SLOP_PX && ay < AXIS_SLOP_PX) return null;
  return ax > ay * AXIS_RATIO ? 'x' : 'y';
}

/**
 * How far the content moves under the finger: with it, all the way, where
 * there is a tab that way, and only a little where there is none.
 */
export function swipeShift(
  dx: number,
  canGo: boolean,
  width = Number.POSITIVE_INFINITY
): number {
  if (canGo) return Math.max(-width, Math.min(width, dx));
  const travel = Math.abs(dx);
  return Math.sign(dx) * RESIST_PX * (1 - Math.exp(-travel / RESIST_SPREAD_PX));
}

/** The content's opacity as it moves away: it fades a little on its way. */
export function swipeFade(shift: number, width: number): number {
  if (!(width > 0)) return 1;
  return 1 - FOLLOW_FADE * Math.min(1, Math.abs(shift) / width);
}

/** Whether letting go here, without a flick, opens the tab that way. */
export function swipeArmed(dx: number, width: number): boolean {
  return Math.abs(dx) >= Math.max(COMMIT_MIN_PX, width * COMMIT_FRACTION);
}

/**
 * Which tab a released swipe opens: far enough and not pushed back at the
 * end, or a quick flick. `velocity` is px/ms, positive to the right like dx.
 * Returns 0 to stay.
 */
export function swipeOutcome(
  dx: number,
  velocity: number,
  width: number,
  can: { next: boolean; prev: boolean }
): SwipeDirection | 0 {
  if (!dx) return 0;
  const direction: SwipeDirection = dx < 0 ? 1 : -1;
  if (!(direction === 1 ? can.next : can.prev)) return 0;
  const travel = Math.abs(dx);
  // Speed in the swipe's own direction.
  const toward = dx < 0 ? -velocity : velocity;
  if (swipeArmed(dx, width)) {
    return toward > -FLICK_SPEED_PX_PER_MS ? direction : 0;
  }
  return travel >= FLICK_MIN_PX && toward >= FLICK_SPEED_PX_PER_MS
    ? direction
    : 0;
}

// Swipes the tabs took, by pointer, so the window around them does not
// also close. Tabs hear the finger first: their content is inside.
const claimedSwipes = new Set<number>();

export function claimSwipe(pointerId: number) {
  claimedSwipes.add(pointerId);
}

export function releaseSwipe(pointerId: number) {
  claimedSwipes.delete(pointerId);
}

export function isSwipeClaimed(pointerId: number): boolean {
  return claimedSwipes.has(pointerId);
}

/** Whether `node` sits in a window that a swipe to the right closes. */
export function insideSwipeBack(node: Element): boolean {
  return Boolean(node.closest('[data-swipe-back="on"]'));
}

// Things with sideways gestures of their own, and places a swipe would only
// get in the way of: writing, picking, playing, and anything laid on top.
const NO_TAB_SWIPE = [
  '[data-no-tab-swipe]',
  '[role="tablist"]',
  '[role="slider"]',
  '.MuiSlider-root',
  'input',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
  'video',
  'iframe',
  '[data-embed-player]',
  '[data-audio-player]',
  '[role="dialog"]',
].join(', ');

/** A tab swipe may start here, inside `root`. */
export function canTabSwipeFrom(
  target: EventTarget | null,
  root: Element
): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest(NO_TAB_SWIPE)) return false;
  for (
    let node: Element | null = target;
    node && node !== root;
    node = node.parentElement
  ) {
    const style = window.getComputedStyle(node);
    // A full-screen stage, such as the portrait video.
    if (style.position === 'fixed') return false;
    // A control that takes every touch gesture for itself, such as the
    // Subscreen rating row you drag along.
    if (style.touchAction === 'none') return false;
    // A row that scrolls sideways, such as a poll's image choices.
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1
    ) {
      return false;
    }
  }
  return true;
}
