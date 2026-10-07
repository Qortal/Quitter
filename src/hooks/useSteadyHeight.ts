import { useLayoutEffect, type RefObject } from 'react';

/** How long the keyboard takes to slide away after typing stops. */
const KEYBOARD_SETTLE_MS = 800;

function typing(): boolean {
  const active = document.activeElement as HTMLElement | null;
  return Boolean(
    active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable)
  );
}

/**
 * Phones shrink the window while the keyboard is up. This keeps an element
 * (absolutely placed in its parent) at the height the parent had before, so
 * what it shows doesn't shrink under the keyboard and grow back after. A
 * real resize, such as turning the phone, still resizes it.
 */
export function useSteadyHeight(
  ref: RefObject<HTMLElement | null>,
  enabled = true
) {
  useLayoutEffect(() => {
    const element = ref.current;
    const container = element?.parentElement;
    if (!enabled || !element || !container) return;
    let width = container.clientWidth;
    let height = container.clientHeight;
    let steady = height;
    let settleTimer = 0;

    const apply = () => {
      element.style.bottom = 'auto';
      element.style.height = `${steady}px`;
    };

    const measure = () => {
      const nextWidth = container.clientWidth;
      const nextHeight = container.clientHeight;
      if (nextWidth !== width || nextHeight >= steady) {
        steady = nextHeight;
      } else if (nextHeight < height && !typing()) {
        // Smaller with nothing being typed: the window really shrank.
        steady = nextHeight;
      }
      width = nextWidth;
      height = nextHeight;
      apply();
    };

    // Typing ended: the keyboard is on its way down, and the window grows
    // back. If it hasn't once the keyboard is gone, the window is smaller.
    const onFocusOut = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        if (typing()) return;
        height = container.clientHeight;
        width = container.clientWidth;
        if (height < steady) {
          steady = height;
          apply();
        }
      }, KEYBOARD_SETTLE_MS);
    };

    apply();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(container);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      observer?.disconnect();
      document.removeEventListener('focusout', onFocusOut);
      window.clearTimeout(settleTimer);
      element.style.bottom = '';
      element.style.height = '';
    };
  }, [ref, enabled]);
}
