import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSearchUsers } from '../../hooks/useSearchUsers';

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

describe('useSearchUsers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with empty results and not loading', () => {
    const { result } = renderHook(() => useSearchUsers());
    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('returns matching users from qortalRequest response', async () => {
    qortalRequestMock.mockResolvedValueOnce([
      { name: 'alice' },
      { name: 'alfred' },
    ]);

    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('ali');
    });

    expect(result.current.results).toEqual([
      { name: 'alice' },
      { name: 'alfred' },
    ]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('accepts plain string entries in the response', async () => {
    qortalRequestMock.mockResolvedValueOnce(['bob', 'bobby']);

    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('bob');
    });

    expect(result.current.results).toEqual([{ name: 'bob' }, { name: 'bobby' }]);
  });

  it('returns empty results and clears error for an empty query', async () => {
    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('');
    });

    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('returns empty results and clears error for a whitespace-only query', async () => {
    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('   ');
    });

    expect(result.current.results).toEqual([]);
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('sets error and clears results when qortalRequest fails', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('Network failure'));

    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('alice');
    });

    expect(result.current.results).toEqual([]);
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('Network failure');
    expect(result.current.isLoading).toBe(false);
  });

  it('calls qortalRequest with SEARCH_NAMES action and the query', async () => {
    qortalRequestMock.mockResolvedValueOnce([]);

    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('charlie');
    });

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'SEARCH_NAMES',
      query: 'charlie',
      limit: 20,
    });
  });

  it('handles a non-array response gracefully (returns empty)', async () => {
    qortalRequestMock.mockResolvedValueOnce(null);

    const { result } = renderHook(() => useSearchUsers());

    await act(async () => {
      await result.current.searchUsers('dave');
    });

    expect(result.current.results).toEqual([]);
  });
});
