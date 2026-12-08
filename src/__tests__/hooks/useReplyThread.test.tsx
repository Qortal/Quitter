import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
  REPLY_PREVIEW_BODY_WAIT_MS,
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
    ...renderHook(
      ({ open }: { open: boolean }) => useReplyThread(postId, undefined, open),
      {
        initialProps: { open: enabled },
        wrapper: ({ children }) => (
          <Provider store={store}>{children}</Provider>
        ),
      }
    ),
  };
}

/** A post with one comment (reply-a) and one reply to that comment (reply-b). */
function mockReplyToReply() {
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
  vi.mocked(useGlobal).mockReturnValue(
    mock as unknown as ReturnType<typeof useGlobal>
  );
  return mock;
}

const topComment = {
  hasResource: true,
  resource: { data: { text: 'Top comment' } },
};

async function advance(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

// The hooks download posts through fetchPublishJson: hand those to the
// fetchPublish each test sets up on usePublish.
vi.mock('../../utils/fetchPublishJson', async () => {
  // The test's stand-in for usePublish, called here as a plain function.
  const { usePublish: publishStandIn } = await import('qapp-core');
  return {
    fetchPublishJson: (ref: unknown) =>
      (
        publishStandIn() as unknown as {
          fetchPublish: (ref: unknown) => unknown;
        }
      ).fetchPublish(ref),
  };
});

describe('useReplyThread', () => {
  const fetchPublish = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchPublish.mockReset();
    resetQdnResourceCaches();
    resetReplyPreviewCache();
    vi.mocked(usePublish).mockReturnValue({ fetchPublish } as any);
  });

  afterEach(() => {
    vi.useRealTimers();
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

  it('shows a reply to a reply while its text is still downloading', async () => {
    vi.useFakeTimers();
    mockReplyToReply();
    let finishNested: (value: unknown) => void = () => {};
    fetchPublish.mockImplementation(({ identifier }: { identifier: string }) =>
      identifier === 'reply-a'
        ? Promise.resolve(topComment)
        : new Promise((resolve) => {
            finishNested = resolve;
          })
    );

    const { result } = renderUseReplyThread('post-1', true);
    await advance(REPLY_PREVIEW_BODY_WAIT_MS);

    expect(result.current.comments).toHaveLength(1);
    expect(result.current.comments[0].text).toBe('Top comment');
    expect(result.current.comments[0].replies).toEqual([
      expect.objectContaining({
        identifier: 'reply-b',
        userName: 'bob',
        text: '',
        bodyState: 'loading',
      }),
    ]);

    await act(async () => {
      finishNested({
        hasResource: true,
        resource: { data: { text: 'Nested reply' } },
      });
      await vi.advanceTimersByTimeAsync(0);
    });

    const nested = result.current.comments[0].replies[0];
    expect(nested.text).toBe('Nested reply');
    expect(nested.bodyState).toBeUndefined();
    expect(readReplyPreviews('reply-a')?.[0]?.text).toBe('Nested reply');
  });

  it('marks a reply the node could not download and retries it on the next open', async () => {
    vi.useFakeTimers();
    mockReplyToReply();
    let nestedResult: unknown = { hasResource: true, resource: null };
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) =>
        identifier === 'reply-a' ? topComment : nestedResult
    );

    const { result, rerender } = renderUseReplyThread('post-1', true);
    await advance();

    expect(result.current.comments[0].replies).toEqual([
      expect.objectContaining({
        identifier: 'reply-b',
        text: '',
        bodyState: 'unavailable',
      }),
    ]);

    rerender({ open: false });
    nestedResult = {
      hasResource: true,
      resource: { data: { text: 'Nested reply' } },
    };
    // The failed read is still cached. Opening again asks the node anyway.
    rerender({ open: true });
    await advance();

    const nested = result.current.comments[0].replies[0];
    expect(nested.text).toBe('Nested reply');
    expect(nested.bodyState).toBeUndefined();
  });

  it('drops a slow comment whose text shows it answers another reply', async () => {
    vi.useFakeTimers();
    const mock = makeGlobalMock();
    mock.identifierOperations.buildSearchPrefix = vi.fn(
      async (_entity: string, parentId: string) => `PREFIX-${parentId}`
    );
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) =>
      identifier === 'PREFIX-post-1'
        ? [
            { name: 'alice', identifier: 'reply-a', created: 10 },
            { name: 'bob', identifier: 'reply-x', created: 20 },
          ]
        : []
    );
    vi.mocked(useGlobal).mockReturnValue(
      mock as unknown as ReturnType<typeof useGlobal>
    );
    let finishStray: (value: unknown) => void = () => {};
    fetchPublish.mockImplementation(({ identifier }: { identifier: string }) =>
      identifier === 'reply-a'
        ? Promise.resolve(topComment)
        : new Promise((resolve) => {
            finishStray = resolve;
          })
    );

    const { result } = renderUseReplyThread('post-1', true);
    await advance(REPLY_PREVIEW_BODY_WAIT_MS);
    expect(
      result.current.comments.map((comment) => comment.identifier)
    ).toEqual(['reply-a', 'reply-x']);

    await act(async () => {
      finishStray({
        hasResource: true,
        resource: {
          data: {
            text: 'Answering someone else',
            location: { identifier: 'reply-z', service: 'DOCUMENT' },
          },
        },
      });
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(
      result.current.comments.map((comment) => comment.identifier)
    ).toEqual(['reply-a']);
    expect(
      readReplyPreviews('post-1')?.map((comment) => comment.identifier)
    ).toEqual(['reply-a']);
  });
});
