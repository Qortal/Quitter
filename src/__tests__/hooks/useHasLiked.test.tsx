import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { getDefaultStore } from 'jotai';
import {
  optimisticLikesAtom,
  setOptimisticLike,
} from '../../state/global/likes';

// Must mock qapp-core before importing the hook to avoid the dayjs ESM issue
vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useListReturn: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, useListReturn } from 'qapp-core';
import { useHasLiked } from '../../hooks/useHasLiked';
import { makeGlobalMock } from '../../test/qappCoreMock';

const setupGlobal = (listResults: unknown[] = [], authName = 'alice') => {
  const mock = makeGlobalMock({ authName, listResults });
  vi.mocked(useGlobal).mockReturnValue(mock as any);
  vi.mocked(useListReturn).mockReturnValue(listResults as any);
  return mock;
};

describe('useHasLiked', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getDefaultStore().set(optimisticLikesAtom, {});
  });

  it('shows a like immediately, before the like list includes the user', async () => {
    setupGlobal([]);
    getDefaultStore().set(
      optimisticLikesAtom,
      setOptimisticLike({}, {
        postId: 'post-123',
        userName: 'alice',
        liked: true,
      })
    );

    const { result } = renderHook(() => useHasLiked('post-123'));

    expect(result.current.hasLiked).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasLiked).toBe(true);
  });

  it('returns hasLiked=false when list is empty (no likes)', async () => {
    setupGlobal([]);

    const { result } = renderHook(() => useHasLiked('post-123'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasLiked).toBe(false);
  });

  it('returns hasLiked=true when the list has entries (user liked)', async () => {
    const mock = makeGlobalMock({ authName: 'alice', listResults: [{ name: 'alice' }] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([{ name: 'alice' }] as any);

    const { result } = renderHook(() => useHasLiked('post-123'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasLiked).toBe(true);
  });

  it('returns hasLiked=false and stops when shouldFetch is false', () => {
    setupGlobal([]);

    const { result } = renderHook(() => useHasLiked('post-123', false));

    // Should not be loading — shouldFetch=false means no fetch attempted
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasLiked).toBe(false);
  });

  it('does not fetch when auth.name is absent', async () => {
    const mock = makeGlobalMock({ authName: '', listResults: [] });
    // Simulate no auth
    (mock as any).auth = null;
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    const { result } = renderHook(() => useHasLiked('post-123'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // fetchResourcesResultsOnly should NOT have been called
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('calls hashString twice (once for "like", once for postIdentifier)', async () => {
    const mock = setupGlobal([]);

    renderHook(() => useHasLiked('post-abc'));

    await waitFor(() => {
      expect(mock.identifierOperations.hashString).toHaveBeenCalledTimes(2);
    });
    expect(mock.identifierOperations.hashString).toHaveBeenCalledWith('like', 'HIGH');
    expect(mock.identifierOperations.hashString).toHaveBeenCalledWith('post-abc', 'HIGH');
  });

  it('resets state when postIdentifier changes', async () => {
    setupGlobal([]);

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useHasLiked(id),
      { initialProps: { id: 'post-1' } }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Change postIdentifier — hook should reset and re-fetch
    setupGlobal([{ name: 'alice' }]);
    vi.mocked(useListReturn).mockReturnValue([{ name: 'alice' }] as any);

    rerender({ id: 'post-2' });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasLiked).toBe(true);
  });
});
