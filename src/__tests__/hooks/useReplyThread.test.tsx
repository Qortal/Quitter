import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStore, Provider } from 'jotai';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  usePublish: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, usePublish } from 'qapp-core';
import { useReplyThread } from '../../hooks/useReplyThread';
import {
  readReplyPreviews,
  rememberReplyPreviews,
  resetReplyPreviewCache,
} from '../../hooks/replyThread';
import { optimisticRepliesAtom } from '../../state/global/optimisticReplies';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';

function renderUseReplyThread(
  postId: string,
  enabled: boolean,
  store = createStore()
) {
  return {
    store,
    ...renderHook(() => useReplyThread(postId, undefined, enabled), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
  };
}

describe('useReplyThread', () => {
  const fetchPublish = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchPublish.mockReset();
    resetQdnResourceCaches();
    resetReplyPreviewCache();
    vi.mocked(usePublish).mockReturnValue({ fetchPublish } as any);
  });

  it('does not fetch comment bodies until the peek is opened', () => {
    const mock = makeGlobalMock();
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplyThread('post-1', false);

    expect(result.current.ready).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
    expect(fetchPublish).not.toHaveBeenCalled();
  });

  it('shows replies already loaded in the thread without fetching them again', () => {
    rememberReplyPreviews(
      'post-1',
      [
        {
          identifier: 'reply-a',
          userName: 'alice',
          timestamp: 10,
          text: 'Top comment',
          isEncrypted: false,
          replies: [
            {
              identifier: 'reply-b',
              userName: 'bob',
              timestamp: 20,
              text: 'Nested reply',
              isEncrypted: false,
              replies: [],
            },
          ],
        },
      ],
      true
    );
    const mock = makeGlobalMock();
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplyThread('post-1', true);

    expect(result.current.isLoading).toBe(false);
    expect(result.current.ready).toBe(true);
    expect(result.current.comments[0].replies[0].text).toBe('Nested reply');
    expect(mock.lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
    expect(fetchPublish).not.toHaveBeenCalled();
  });

  it('loads top-level comments and nested replies after open', async () => {
    const mock = makeGlobalMock();
    mock.identifierOperations.buildSearchPrefix = vi.fn(
      async (_entity: string, parentId: string) => `PREFIX-${parentId}`
    );
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX-post-1') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX-reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier === 'reply-a' ? 'Top comment' : 'Nested reply',
          },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplyThread('post-1', true);

    await waitFor(() =>
      expect(result.current.comments[0]?.replies[0]?.text).toBe('Nested reply')
    );
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'PREFIX-post-1',
        limit: 30,
        reverse: true,
      })
    );
    expect(result.current.comments).toEqual([
      {
        identifier: 'reply-a',
        userName: 'alice',
        timestamp: 10,
        text: 'Top comment',
        mediaLabel: undefined,
        isEncrypted: false,
        replies: [
          {
            identifier: 'reply-b',
            userName: 'bob',
            timestamp: 20,
            text: 'Nested reply',
            mediaLabel: undefined,
            isEncrypted: false,
            replies: [],
          },
        ],
      },
    ]);
    expect(readReplyPreviews('post-1')?.[0]?.text).toBe('Top comment');
    expect(readReplyPreviews('reply-a')?.[0]?.text).toBe('Nested reply');
  });

  it('shows an optimistic comment before QDN returns', async () => {
    const mock = makeGlobalMock({ listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    store.set(optimisticRepliesAtom, [
      {
        id: 'opt-1',
        parentId: 'post-1',
        userName: 'carol',
        text: 'Just posted',
        timestamp: 50,
      },
    ]);

    const { result } = renderUseReplyThread('post-1', false, store);

    expect(result.current.ready).toBe(true);
    expect(result.current.comments).toEqual([
      {
        identifier: 'opt-1',
        userName: 'carol',
        timestamp: 50,
        text: 'Just posted',
        mediaLabel: undefined,
        isEncrypted: false,
        replies: [],
      },
    ]);

    act(() => {
      store.set(optimisticRepliesAtom, [
        {
          id: 'opt-1',
          parentId: 'post-1',
          userName: 'carol',
          text: 'Just posted',
          timestamp: 50,
          publishedId: 'reply-real',
        },
      ]);
    });

    await waitFor(() =>
      expect(
        result.current.comments.map((comment) => comment.identifier)
      ).toEqual(['reply-real'])
    );
  });

  it('does not list a nested reply at the root when a prefix is too broad', async () => {
    const mock = makeGlobalMock();
    mock.identifierOperations.buildSearchPrefix = vi.fn(
      async (_entity: string, parentId: string) => `PREFIX-${parentId}`
    );
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX-post-1') {
        return [
          { name: 'alice', identifier: 'reply-a', created: 10 },
          { name: 'bob', identifier: 'reply-b', created: 20 },
        ];
      }
      if (identifier === 'PREFIX-reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier === 'reply-a' ? 'Top comment' : 'Nested reply',
            location:
              identifier === 'reply-b'
                ? { name: 'alice', identifier: 'reply-a', service: 'DOCUMENT' }
                : { name: 'root', identifier: 'post-1', service: 'DOCUMENT' },
          },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplyThread('post-1', true);

    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(
      result.current.comments.map((comment) => comment.identifier)
    ).toEqual(['reply-a']);
    expect(
      result.current.comments[0].replies.map((reply) => reply.identifier)
    ).toEqual(['reply-b']);
  });
});
