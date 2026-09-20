import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  usePublish: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

vi.mock('../../utils/pinQdn', () => ({
  fetchPinnedPost: vi.fn(),
}));

import { useGlobal, usePublish } from 'qapp-core';
import { fetchPinnedPost } from '../../utils/pinQdn';
import { usePinnedPost, usePinnedPostRef } from '../../hooks/usePinnedPost';
import { pinnedPostsByUserAtom } from '../../state/global/pins';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

describe('usePinnedPostRef', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
    vi.mocked(usePublish).mockReturnValue({ fetchPublish: vi.fn() } as any);
  });

  it('fetches and stores a user pin', async () => {
    vi.mocked(fetchPinnedPost).mockResolvedValueOnce({
      postIdentifier: 'POST_1',
      postName: 'alice',
    });
    const store = createTestStore();

    const { result } = renderHook(() => usePinnedPostRef('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.pin).toEqual({
      postIdentifier: 'POST_1',
      postName: 'alice',
    });
    expect(store.get(pinnedPostsByUserAtom).alice?.fetched).toBe(true);
  });

  it('does not refetch when the pin was already fetched', async () => {
    const store = createTestStore([
      [
        pinnedPostsByUserAtom,
        {
          alice: {
            pin: { postIdentifier: 'POST_9', postName: 'alice' },
            fetched: true,
          },
        },
      ],
    ]);

    const { result } = renderHook(() => usePinnedPostRef('alice'), {
      wrapper: jotaiWrapper(store),
    });

    expect(result.current.pin?.postIdentifier).toBe('POST_9');
    expect(fetchPinnedPost).not.toHaveBeenCalled();
  });
});

describe('usePinnedPost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
  });

  it('loads the pinned post body', async () => {
    const fetchPublish = vi.fn(async () => ({
      hasResource: true,
      resource: {
        data: { text: 'Pinned hello', timestamp: 1, name: 'alice' },
        qortalMetadata: { created: 99 },
      },
    }));
    vi.mocked(usePublish).mockReturnValue({ fetchPublish } as any);

    const store = createTestStore([
      [
        pinnedPostsByUserAtom,
        {
          alice: {
            pin: { postIdentifier: 'POST_1', postName: 'alice' },
            fetched: true,
          },
        },
      ],
    ]);

    const { result } = renderHook(() => usePinnedPost('alice'), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.post?.data.text).toBe('Pinned hello'));
    expect(result.current.post?.qortalMetadata.identifier).toBe('POST_1');
    expect(fetchPublish).toHaveBeenCalledWith({
      name: 'alice',
      service: 'DOCUMENT',
      identifier: 'POST_1',
    });
  });
});
