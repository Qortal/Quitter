const IDLE_AFTER_MS = 10_000;
const IDLE_ATTR = 'data-torq-idle';

const RESUME_EVENTS: (keyof WindowEventMap)[] = [
  'pointerdown',
  'pointermove',
  'touchstart',
  'keydown',
  'wheel',
  'scroll',
  'focus',
];

let installed = false;

/**
 * GO 3.0 shares one WebView thread with every Q-App. A looping transform
 * keeps that thread painting. After a short idle, freeze those loops.
 * Spinners stay animated. Any touch brings the loops back.
 */
export function installMobileIdleAnimations(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const root = document.documentElement;
  let timer: number | null = null;
  let idle = false;
  let lastArmedAt = 0;

  const setIdle = (next: boolean) => {
    if (idle === next) return;
    idle = next;
    if (next) root.setAttribute(IDLE_ATTR, 'on');
    else root.removeAttribute(IDLE_ATTR);
  };

  const arm = () => {
    if (timer != null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      if (!document.hidden) setIdle(true);
    }, IDLE_AFTER_MS);
  };

  const onActivity = () => {
    setIdle(false);
    const now = Date.now();
    if (timer != null && now - lastArmedAt < 1000) return;
    lastArmedAt = now;
    arm();
  };

  for (const name of RESUME_EVENTS) {
    window.addEventListener(name, onActivity, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (timer != null) window.clearTimeout(timer);
      timer = null;
      return;
    }
    onActivity();
  });

  arm();
}
