import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMentionSearch } from '../../hooks/useMentionSearch';

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

describe('useMentionSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue([
      { name: 'Qortal' },
      { name: 'Qortal Justin' },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows followed names immediately for a bare @', () => {
    const { result } = renderHook(() =>
      useMentionSearch(['Qortal Justin', 'bob'])
    );

    act(() => {
      result.current.search('');
    });

    expect(result.current.suggestions).toEqual(['bob', 'Qortal Justin']);
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('searches Qortal names after debounce and keeps spaced matches', async () => {
    const { result } = renderHook(() => useMentionSearch([]));

    act(() => {
      result.current.search('Qortal');
    });
    expect(result.current.isSearching).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(result.current.suggestions).toContain('Qortal Justin');
    expect(qortalRequestMock).toHaveBeenCalled();
    expect(result.current.isSearching).toBe(false);
  });
});
