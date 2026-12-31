/**
 * jsdom never loads images, so code that preloads with `new Image()` would
 * wait forever. Stub `Image` so every request settles on its own: `decide`
 * picks load or error from the URL and how many times it was requested.
 *
 *   stubImageLoading((src, attempt) => (attempt > 1 ? 'load' : 'error'));
 *
 * Undo with vi.unstubAllGlobals().
 */
import { vi } from 'vitest';

export type FakeImageOutcome = 'load' | 'error';

export function stubImageLoading(
  decide: (src: string, attempt: number) => FakeImageOutcome = () => 'load'
): Map<string, number> {
  const attempts = new Map<string, number>();

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    crossOrigin: string | null = null;
    referrerPolicy = '';
    srcset = '';
    private current = '';

    get src() {
      return this.current;
    }

    set src(value: string) {
      this.current = value;
      const attempt = (attempts.get(value) || 0) + 1;
      attempts.set(value, attempt);
      const outcome = decide(value, attempt);
      setTimeout(() => {
        if (outcome === 'load') this.onload?.();
        else this.onerror?.();
      }, 0);
    }
  }

  vi.stubGlobal('Image', FakeImage);
  return attempts;
}
