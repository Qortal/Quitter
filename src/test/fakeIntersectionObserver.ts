import { act } from '@testing-library/react';

/**
 * Puts in an IntersectionObserver, which jsdom lacks, that reports only when
 * a test says what is in view. `restore` takes it away again.
 */
export function fakeIntersectionObserver() {
  const observers: FakeObserver[] = [];

  class FakeObserver {
    elements = new Set<Element>();
    constructor(public callback: IntersectionObserverCallback) {
      observers.push(this);
    }
    observe(element: Element) {
      this.elements.add(element);
    }
    unobserve(element: Element) {
      this.elements.delete(element);
    }
    disconnect() {
      this.elements.clear();
    }
    takeRecords() {
      return [];
    }
  }

  const scope = globalThis as { IntersectionObserver?: unknown };
  const had = 'IntersectionObserver' in scope;
  const original = scope.IntersectionObserver;
  scope.IntersectionObserver = FakeObserver;

  return {
    /** Whether anything is watching `element` now. */
    watched: (element: Element) =>
      observers.some((observer) => observer.elements.has(element)),
    /** Tells whatever watches `element` that it is in view now, or not. */
    report(element: Element, isIntersecting: boolean) {
      act(() => {
        for (const observer of observers) {
          if (!observer.elements.has(element)) continue;
          observer.callback(
            [
              {
                target: element,
                isIntersecting,
              } as unknown as IntersectionObserverEntry,
            ],
            observer as unknown as IntersectionObserver
          );
        }
      });
    },
    restore() {
      if (had) scope.IntersectionObserver = original;
      else delete scope.IntersectionObserver;
    },
  };
}
