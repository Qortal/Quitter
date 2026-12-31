/**
 * One timer for everything that updates by the minute, such as the time
 * left on poll cards, instead of a timer per card. It stops while Torq is
 * in the background, and ticks once as soon as Torq is back.
 */

const MINUTE_MS = 60_000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function tick() {
  listeners.forEach((listener) => listener());
}

function pageHidden() {
  return typeof document !== 'undefined' && document.hidden;
}

/** Runs the timer only while someone listens and Torq is in front. */
function sync() {
  const run = listeners.size > 0 && !pageHidden();
  if (run && timer === null) {
    timer = setInterval(tick, MINUTE_MS);
  } else if (!run && timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function onVisibility() {
  if (!pageHidden()) tick();
  sync();
}

/** Calls `listener` each minute; returns the function that stops it. */
export function onMinuteTick(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  sync();
  return () => {
    if (!listeners.delete(listener)) return;
    if (listeners.size === 0 && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    sync();
  };
}
