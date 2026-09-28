import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  SEARCH_RETRY_DELAYS_MS,
  useSearchRetry,
} from '../../hooks/useSearchRetry';

describe('useSearchRetry', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tries again after each delay, then gives up', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSearchRetry('post-1'));

    for (const [index, delay] of SEARCH_RETRY_DELAYS_MS.entries()) {
      expect(result.current.attempt).toBe(index);
      let scheduled = false;
      act(() => {
        scheduled = result.current.retryLater();
      });
      expect(scheduled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(delay);
      });
    }

    expect(result.current.attempt).toBe(SEARCH_RETRY_DELAYS_MS.length);
    expect(result.current.retryLater()).toBe(false);
  });

  it('starts over for a different post', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useSearchRetry(id),
      { initialProps: { id: 'post-1' } }
    );
    act(() => {
      result.current.retryLater();
    });
    act(() => {
      vi.advanceTimersByTime(SEARCH_RETRY_DELAYS_MS[0]);
    });
    expect(result.current.attempt).toBe(1);

    rerender({ id: 'post-2' });
    expect(result.current.attempt).toBe(0);
  });
});
