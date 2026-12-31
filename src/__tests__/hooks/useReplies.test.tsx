import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStore, Provider } from 'jotai';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useReplies } from '../../hooks/useReplies';
import { optimisticRepliesAtom } from '../../state/global/optimisticReplies';
import { removedResourcesAtom } from '../../state/global/removedContent';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import { SEARCH_RETRY_DELAYS_MS } from '../../hooks/useSearchRetry';
import {
  peekReplyCount,
  publishReplyCount,
  resetReplyCounts,
} from '../../hooks/replyCountStore';

function renderUseReplies(postId: string, store = createStore()) {
  return {
    store,
    ...renderHook(() => useReplies(postId), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
  };
}

describe('useReplies', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetQdnResourceCaches();
    resetReplyCounts();
  });

  it('asks again when the reply search fails instead of showing 0', async () => {
    vi.useFakeTimers();
    try {
      const mock = makeGlobalMock();
      let failures = 1;
      mock.lists.fetchResourcesResultsOnly = vi.fn(async () => {
        if (failures > 0) {
          failures -= 1;
          throw new Error('torq request released');
        }
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      });
      vi.mocked(useGlobal).mockReturnValue(
        mock as unknown as ReturnType<typeof useGlobal>
      );

      const { result } = renderUseReplies('post-1');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
      expect(result.current.count).toBe(0);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(SEARCH_RETRY_DELAYS_MS[0]);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(result.current.count).toBe(1);
      expect(result.current.isLoading).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the reply count and unique commenter list', async () => {
    const replies = [
      { name: 'alice', created: 10 },
      { name: 'bob', created: 20 },
      { name: 'alice', created: 30 },
    ];
    const mock = makeGlobalMock({ listResults: replies });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('post-1');

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(3);
    const search = mock.lists.fetchResourcesResultsOnly.mock.calls[0]?.[0] as {
      limit?: number;
    };
    expect(search.limit).toBeGreaterThan(0);
    expect(search.limit).toBeLessThanOrEqual(40);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'alice',
      'bob',
    ]);
  });

  it('includes optimistic replies in the count immediately', async () => {
    const mock = makeGlobalMock({
      listResults: [{ name: 'alice', identifier: 'reply-a', created: 10 }],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    const { result } = renderUseReplies('post-1', store);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(1);

    act(() => {
      store.set(optimisticRepliesAtom, [
        {
          id: 'opt-1',
          parentId: 'post-1',
          userName: 'carol',
          text: 'Just posted',
          timestamp: 50,
        },
      ]);
    });

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
      'alice',
    ]);
  });

  it('drops a deleted reply from the count immediately', async () => {
    const mock = makeGlobalMock({
      listResults: [
        { name: 'alice', identifier: 'reply-a', created: 10 },
        { name: 'bob', identifier: 'reply-b', created: 20 },
      ],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    const { result } = renderUseReplies('post-1', store);
    await waitFor(() => expect(result.current.count).toBe(2));

    act(() => {
      store.set(removedResourcesAtom, [
        { name: 'alice', identifier: 'reply-a' },
      ]);
    });

    await waitFor(() => expect(result.current.count).toBe(1));
    expect(result.current.users.map((user) => user.userName)).toEqual(['bob']);
  });

  it('drops replies under a deleted reply from the count', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'PREFIX:POST_1') {
          return [
            { name: 'alice', identifier: 'reply-a', created: 10 },
            { name: 'carol', identifier: 'reply-c', created: 30 },
          ];
        }
        if (params.identifier === 'PREFIX:reply-a') {
          return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
        }
        return [];
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    const { result } = renderUseReplies('POST_1', store);
    await waitFor(() => expect(result.current.count).toBe(3));

    act(() => {
      store.set(removedResourcesAtom, [
        { name: 'alice', identifier: 'reply-a' },
      ]);
    });

    await waitFor(() => expect(result.current.count).toBe(1));
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
    ]);
  });

  it('counts replies to replies in the post total', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async () => [
      { name: 'alice', identifier: 'REPLY_POST_1_aaa', created: 10 },
      { name: 'bob', identifier: 'REPLY_POST_1_aaa_bbb', created: 20 },
      { name: 'carol', identifier: 'REPLY_POST_1_ccc', created: 30 },
    ]);
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('POST_1');

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(3);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
      'bob',
      'alice',
    ]);
  });

  it('counts replies stored under each reply, not only the first line', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'PREFIX:POST_1') {
          return [
            { name: 'alice', identifier: 'reply-a', created: 10 },
            { name: 'carol', identifier: 'reply-c', created: 40 },
          ];
        }
        if (params.identifier === 'PREFIX:reply-a') {
          return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
        }
        if (params.identifier === 'PREFIX:reply-b') {
          return [{ name: 'dave', identifier: 'reply-d', created: 30 }];
        }
        return [];
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('POST_1');

    await waitFor(() => expect(result.current.count).toBe(4));
    expect(result.current.directCount).toBe(2);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
      'dave',
      'bob',
      'alice',
    ]);

    const nested = renderUseReplies('reply-a');
    await waitFor(() => expect(nested.result.current.count).toBe(2));
    expect(nested.result.current.directCount).toBe(1);
  });

  it('does not treat a reply to a reply as a second reply on the post', async () => {
    const direct = 'APP-REPLY-postHash-uid-v1';
    const nested = 'APP-REPLY-replyHash-uid-v1';
    const mock = makeGlobalMock();
    mock.identifierOperations.buildSearchPrefix = vi.fn(
      async (_entity: string, parentId: string) => {
        if (parentId === 'POST_1') return 'APP-REPLY-postHash-';
        if (parentId === direct) return 'APP-REPLY-replyHash-';
        return `PREFIX:${parentId}`;
      }
    );
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'APP-REPLY-postHash-') {
          return [
            { name: 'alice', identifier: direct, created: 10 },
            { name: 'carol', identifier: nested, created: 20 },
          ];
        }
        if (params.identifier === 'APP-REPLY-replyHash-') {
          return [{ name: 'carol', identifier: nested, created: 20 }];
        }
        return [];
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('POST_1');

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(result.current.directCount).toBe(1);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
      'alice',
    ]);
  });

  it('counts a new reply published under a nested reply', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'PREFIX:POST_1') {
          return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
        }
        return [];
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    const { result } = renderUseReplies('POST_1', store);
    await waitFor(() => expect(result.current.count).toBe(1));

    act(() => {
      store.set(optimisticRepliesAtom, [
        {
          id: 'opt-nested',
          parentId: 'reply-a',
          userName: 'carol',
          text: 'Under the reply',
          timestamp: 50,
        },
      ]);
    });

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(result.current.directCount).toBe(1);
  });

  it('counts replies from a short search so a busy card can still be opened', async () => {
    const replies = Array.from({ length: 22 }, (_, index) => ({
      name: index % 2 === 0 ? 'alice' : 'bob',
      identifier: `reply-${index}`,
      created: index,
    }));
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async (params: { identifier?: string }) =>
        params.identifier === 'PREFIX:post-1' ? replies : []
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('post-1');

    await waitFor(() =>
      expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(23)
    );
    expect(result.current.count).toBe(22);
    expect(result.current.directCount).toBe(22);
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 20,
        reverse: true,
        prefix: true,
        mode: 'ALL',
      })
    );
  });

  it('keeps a counted total when a later search comes back empty', async () => {
    publishReplyCount('post-1', {
      count: 4,
      directCount: 4,
      settled: true,
    });
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('post-1');
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.count).toBe(0);
    expect(peekReplyCount('post-1')?.count).toBe(4);
  });
});
