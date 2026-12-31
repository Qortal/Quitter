/** Finger travel before a touch counts as a pull or as something else. */
export const PULL_SLOP_PX = 6;
/** How far the feed has to come down before letting go refreshes it. */
export const PULL_TRIGGER_PX = 64;
/** The feed never comes down further than this, however far the finger goes. */
export const PULL_MAX_PX = 140;
/** Finger travel over which the pull stiffens toward PULL_MAX_PX. */
const PULL_EASE_PX = 150;
/** Where the feed rests while the spinner turns. */
export const PULL_HOLD_PX = 56;
/** Keep the spinner up long enough to read as a refresh. */
export const PULL_MIN_SPIN_MS = 650;
/** Posts already on screen stay, so a slow node should not hold the spinner. */
export const PULL_MAX_SPIN_MS = 12_000;
export const PULL_SETTLE_MS = 340;

/**
 * Feed offset for a finger that has moved `dy` px down. It follows the
 * finger closely at first, then stiffens like a rubber band.
 */
export function pullDistance(dy: number): number {
  if (dy <= 0) return 0;
  return PULL_MAX_PX * (1 - Math.exp(-dy / PULL_EASE_PX));
}

/** Null while the finger has barely moved; then whether this is a pull down. */
export function pullDirection(dx: number, dy: number): 'pull' | 'other' | null {
  if (Math.abs(dx) < PULL_SLOP_PX && Math.abs(dy) < PULL_SLOP_PX) return null;
  return dy > 0 && dy > Math.abs(dx) * 1.2 ? 'pull' : 'other';
}

function isTextEntry(node: Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return (
    node.isContentEditable ||
    node.matches(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
    )
  );
}

/**
 * A pull may start here: not while writing a post, not on a form field, and
 * not on anything laid over the feed, such as a portrait video stage.
 */
export function canPullFrom(
  target: EventTarget | null,
  root: Element
): boolean {
  if (!(target instanceof Element)) return true;
  if (
    target.closest(
      '[data-no-pull-refresh], [role="dialog"], input, textarea, select'
    )
  ) {
    return false;
  }
  const active = document.activeElement;
  if (active && root.contains(active) && isTextEntry(active)) return false;
  for (
    let node: Element | null = target;
    node && node !== root;
    node = node.parentElement
  ) {
    if (window.getComputedStyle(node).position === 'fixed') return false;
  }
  return true;
}
