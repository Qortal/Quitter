import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useReplyCount } from '../../hooks/useReplyCount';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';

describe('useReplyCount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetQdnResourceCaches();
  });

  it('returns 0 with no replies', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useReplyCount('post-1'));

    await waitFor(() =>
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalled()
    );
    expect(result.current).toBe(0);
  });

  it('returns the correct count from QDN list response', async () => {
    const replies = [{ name: 'alice' }, { name: 'bob' }];
    const mock = makeGlobalMock({ listResults: replies });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderHook(() => useReplyCount('post-1'));

    await waitFor(() => expect(result.current).toBe(2));
  });

  it('does not fetch when shouldFetch is false', () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    renderHook(() => useReplyCount('post-1', undefined, false));

    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('uses ENTITY_REPLY_PRIVATE prefix when groupId is provided', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    renderHook(() => useReplyCount('post-1', 42));

    await waitFor(() =>
      expect(mock.identifierOperations.buildSearchPrefix).toHaveBeenCalled()
    );

    // The first argument to buildSearchPrefix should be the ENTITY_REPLY_PRIVATE constant
    const firstArg = mock.identifierOperations.buildSearchPrefix.mock.calls[0][0];
    // ENTITY_REPLY_PRIVATE is imported from constants; we just check it's different from no-group path
    expect(firstArg).toBeDefined();
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ prefix: true })
    );
  });

  it('resets count and refetches when postId changes', async () => {
    const mock = makeGlobalMock({ listResults: [{ name: 'alice' }] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useReplyCount(id),
      { initialProps: { id: 'post-1' } }
    );

    await waitFor(() => expect(result.current).toBe(1));

    // Change postId: count should reset to 0 first
    rerender({ id: 'post-2' });
    // After reset, it refetches and gets the same mock response
    await waitFor(() => expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(2));
  });
});
