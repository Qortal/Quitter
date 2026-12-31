/** Calls back once an element comes near the screen. Returns a stop. */
export type Watch = (element: Element, onVisible: () => void) => () => void;

/** One observer for every tile, rather than one each. */
export function createWatcher(
  init: IntersectionObserverInit = { rootMargin: '200px 0px' }
): { watch: Watch; stop: () => void } {
  if (typeof IntersectionObserver === 'undefined') {
    // No observer to ask: treat every tile as on screen.
    return {
      watch: (_element, onVisible) => {
        onVisible();
        return () => undefined;
      },
      stop: () => undefined,
    };
  }
  const callbacks = new Map<Element, () => void>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const callback = callbacks.get(entry.target);
      callbacks.delete(entry.target);
      observer.unobserve(entry.target);
      callback?.();
    }
  }, init);
  return {
    watch: (element, onVisible) => {
      callbacks.set(element, onVisible);
      observer.observe(element);
      return () => {
        callbacks.delete(element);
        observer.unobserve(element);
      };
    },
    stop: () => {
      callbacks.clear();
      observer.disconnect();
    },
  };
}
