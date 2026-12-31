/**
 * Motion shared by the Rev editor, viewer, and tray: easings, a
 * reduced-motion check, and a small Web Animations helper. Only transform and
 * opacity move, so phones (GO) keep the work on the compositor, and nothing
 * loops while idle.
 */

/** Settles quickly without overshoot: sheets, slides, fades. */
export const REV_EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** Gathers speed: things leaving the screen. */
export const REV_EASE_IN = 'cubic-bezier(0.55, 0, 0.75, 0.2)';
/** Overshoots a little and settles: pops, hearts, bubbles. */
export const REV_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
/** A gentler overshoot for large surfaces. */
export const REV_SOFT_SPRING = 'cubic-bezier(0.2, 1.2, 0.35, 1)';

// A release curve's first handle across; its height sets the start speed.
const RELEASE_HANDLE_X = 0.2;
// A flick's curve starts this many times faster than its average pace
// (cubic-bezier(0.2, 0.6, 0.35, 1)); its length is picked to match that.
const RELEASE_START_PACE = 3;

/**
 * Timing for something let go mid-drag, `remainingPx` from where it is
 * going: it carries on at the finger's speed (px/ms, positive toward there)
 * and slows to a stop, so nothing pauses or jumps as the finger lets go, as
 * an ease-in would. A finger that had stopped or turned back starts it
 * from rest.
 */
export function releaseTiming(
  remainingPx: number,
  speed: number,
  { min = 140, max = 260 } = {}
): { duration: number; easing: string } {
  const distance = Math.abs(remainingPx);
  const pace = Math.max(0, speed);
  const ideal = pace > 0 ? (RELEASE_START_PACE * distance) / pace : max;
  const duration = Math.round(Math.min(max, Math.max(min, ideal)));
  const lift =
    distance > 0
      ? Math.min(1, (pace * duration * RELEASE_HANDLE_X) / distance)
      : 0;
  return {
    duration,
    easing: `cubic-bezier(${RELEASE_HANDLE_X}, ${Number(lift.toFixed(3))}, 0.35, 1)`,
  };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** True when the element can animate and motion is welcome. */
export function canAnimate(
  element: Element | null | undefined
): element is HTMLElement {
  return Boolean(
    element &&
      typeof (element as HTMLElement).animate === 'function' &&
      !prefersReducedMotion()
  );
}

function applyFrame(element: HTMLElement, frame: Keyframe | undefined) {
  if (!frame) return;
  for (const [key, value] of Object.entries(frame)) {
    if (key === 'offset' || key === 'easing' || key === 'composite') continue;
    (element.style as unknown as Record<string, string>)[key] =
      value == null ? '' : String(value);
  }
}

export interface RevMotionOptions extends KeyframeAnimationOptions {
  /**
   * Keep the last frame as inline style once done, so the element stays
   * where the motion left it (for example off screen until the next motion).
   * Leave it off for elements whose style React owns.
   */
  commit?: boolean;
}

/**
 * Plays keyframes and resolves when they finish, or at once where animation
 * is unavailable (tests, reduced motion). Resolves false if it was cancelled
 * by a newer motion on the same element.
 */
export async function playMotion(
  element: HTMLElement | null | undefined,
  keyframes: Keyframe[],
  { commit = false, ...options }: RevMotionOptions
): Promise<boolean> {
  if (!element) return false;
  const last = keyframes[keyframes.length - 1];
  if (!canAnimate(element)) {
    if (commit) applyFrame(element, last);
    return true;
  }
  const animation = element.animate(keyframes, {
    fill: 'forwards',
    ...options,
  });
  try {
    await animation.finished;
  } catch {
    return false;
  }
  if (commit) applyFrame(element, last);
  animation.cancel();
  return true;
}

/**
 * A quick squeeze and spring back, as a + does when tapped. Scale, so a hover
 * transform stays.
 */
export function bounceMotion(element: HTMLElement) {
  void playMotion(
    element,
    [
      { scale: '1' },
      { scale: '0.8', offset: 0.3 },
      { scale: '1.15', offset: 0.65 },
      { scale: '1' },
    ],
    { duration: 380, easing: 'ease-out' }
  );
}

/** Stops whatever is moving the element, leaving it where it is now. */
export function stopMotion(element: HTMLElement | null | undefined) {
  if (!element || typeof element.getAnimations !== 'function') return;
  for (const animation of element.getAnimations()) {
    try {
      animation.commitStyles();
    } catch {
      // Not rendered: nothing to keep.
    }
    animation.cancel();
  }
}
