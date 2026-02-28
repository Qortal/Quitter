import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useHasReposted } from '../../hooks/useHasReposted';
import { makeGlobalMock } from '../../test/qappCoreMock';

describe('useHasReposted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns hasReposted=false with no repost resources found', async () => {
    const mock = makeGlobalMock({ authName: 'alice', listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useHasReposted('post-1', 'bob'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasReposted).toBe(false);
  });

  it('returns hasReposted=true when a repost resource exists', async () => {
    const mock = makeGlobalMock({
      authName: 'alice',
      listResults: [{ name: 'alice', identifier: 'repost-abc' }],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useHasReposted('post-1', 'bob'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasReposted).toBe(true);
  });

  it('returns hasReposted=false when the viewer is the original author', async () => {
    // auth.name === originalAuthor → should not repost own content
    const mock = makeGlobalMock({
      authName: 'alice',
      listResults: [{ name: 'alice' }],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useHasReposted('post-1', 'alice'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasReposted).toBe(false);
    // Should not have called the API at all
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('returns hasReposted=false when shouldFetch is false', () => {
    const mock = makeGlobalMock({ authName: 'alice', listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useHasReposted('post-1', 'bob', false));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasReposted).toBe(false);
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('does not fetch when auth is null', async () => {
    const mock = makeGlobalMock({ authName: '', listResults: [] });
    (mock as any).auth = null;
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useHasReposted('post-1', 'bob'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('resets state when postId changes', async () => {
    const mock = makeGlobalMock({ authName: 'alice', listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useHasReposted(id, 'bob'),
      { initialProps: { id: 'post-1' } }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender({ id: 'post-2' });

    // After rerender, expect isLoading to become true briefly, then settle
    await waitFor(() =>
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(2)
    );
  });
});
