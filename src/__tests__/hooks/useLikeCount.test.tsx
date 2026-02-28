import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useListReturn: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, useListReturn } from 'qapp-core';
import { useLikeCount } from '../../hooks/useLikeCount';
import { makeGlobalMock } from '../../test/qappCoreMock';

describe('useLikeCount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 0 when no likes exist', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    const { result } = renderHook(() => useLikeCount('post-1'));

    await waitFor(() => expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalled());
    expect(result.current).toBe(0);
  });

  it('returns the number of entries in the list (= number of likers)', async () => {
    const likers = [{ name: 'alice' }, { name: 'bob' }, { name: 'carol' }];
    const mock = makeGlobalMock({ listResults: likers });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(likers as any);

    const { result } = renderHook(() => useLikeCount('post-1'));

    await waitFor(() => expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalled());
    expect(result.current).toBe(3);
  });

  it('does not fetch when shouldFetch is false', () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    renderHook(() => useLikeCount('post-1', false));

    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('calls fetchResourcesResultsOnly with the combined like identifier', async () => {
    const mock = makeGlobalMock({ hashStringResult: 'H', listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    renderHook(() => useLikeCount('post-xyz'));

    await waitFor(() => {
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
        expect.objectContaining({
          identifier: 'HH', // likeHash + postHash, both return 'H'
          service: 'DOCUMENT',
          limit: 0,
        })
      );
    });
  });

  it('resets and refetches when postIdentifier changes', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    const { rerender } = renderHook(
      ({ id }: { id: string }) => useLikeCount(id),
      { initialProps: { id: 'post-1' } }
    );

    await waitFor(() => expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1));

    rerender({ id: 'post-2' });

    await waitFor(() => expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(2));
  });
});
