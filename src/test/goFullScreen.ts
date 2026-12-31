import type { Mock } from 'vitest';
import { resetQortalFullScreen } from '../hooks/useQortalFullScreen';

/**
 * A phone in Qortal GO: a touch screen, and any other media queries listed,
 * until the returned function puts things back. Full screen starts off.
 */
export function phoneInGo(alsoMatches: string[] = []): () => void {
  resetQortalFullScreen();
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches:
      query.includes('coarse') ||
      alsoMatches.some((part) => query.includes(part)),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
    resetQortalFullScreen();
  };
}

/** What a mocked qortalRequest was asked about full screen, in order. */
export function fullScreenRequests(qortalRequest: Mock): unknown[] {
  return qortalRequest.mock.calls
    .map(([request]) => request as { action?: string; enabled?: boolean })
    .filter((request) => request?.action === 'SET_FULL_SCREEN')
    .map((request) => request.enabled);
}
