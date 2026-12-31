import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStore, Provider } from 'jotai';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  usePublish: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, usePublish } from 'qapp-core';
import { useConversationThread } from '../../hooks/useConversationThread';
import {
  isPendingReplyBody,
  readReplyPreviews,
  REPLY_BODY_RETRY_MS,
  rememberOptimisticReplies,
  rememberReplyPreviews,
  rememberReplyPreviewTree,
  resetReplyPreviewCache,
} from '../../hooks/replyThread';
import { expandNestedRepliesAtom } from '../../state/global/settings';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  optimisticRepliesAtom,
} from '../../state/global/optimisticReplies';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { loadCachedReplyChildren } from '../../utils/listReplyChildren';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import {
  pinAncestryReplies,
  resetReplyAncestryCache,
} from '../../utils/replyAncestry';

function renderConversation(
  rootId: string,
  options?: Parameters<typeof useConversationThread>[2],
  store = createStore()
) {
  return {
    store,
    ...renderHook(() => useConversationThread(rootId, undefined, options), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
  };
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

describe('useConversationThread', () => {
  const fetchPublish = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchPublish.mockReset();
    resetQdnResourceCaches();
    resetReplyAncestryCache();
    resetReplyPreviewCache();
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: { text: identifier },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(usePublish).mockReturnValue({ fetchPublish } as any);
  });

  it('shows a notification reply before the thread search finishes', () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    pinAncestryReplies({
      root: { name: 'alice', identifier: 'POST_1' },
      chain: [
        {
          name: 'alice',
          identifier: 'POST_1',
          data: { text: 'Root post' },
          resource: {
            data: { text: 'Root post' },
            qortalMetadata: {
              name: 'alice',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
        },
        {
          name: 'bob',
          identifier: 'REPLY_A',
          data: {
            text: 'A reply',
            location: {
              name: 'alice',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
          resource: {
            data: {
              text: 'A reply',
              location: {
                name: 'alice',
                identifier: 'POST_1',
                service: 'DOCUMENT',
              },
            },
            qortalMetadata: {
              name: 'bob',
              identifier: 'REPLY_A',
              service: 'DOCUMENT',
            },
          },
        },
      ],
      focusId: 'REPLY_A',
      expandParentIds: ['POST_1'],
    });

    const { result } = renderConversation('POST_1', {
      focusId: 'REPLY_A',
      expandParentIds: ['POST_1'],
    });

    expect(result.current.isLoadingRoot).toBe(false);
    expect(result.current.branches['POST_1']?.expanded).toBe(true);
    expect(
      result.current
        .displayPosts('POST_1')
        .map((post) => post.qortalMetadata.identifier)
    ).toEqual(['REPLY_A']);
    expect(result.current.displayPosts('POST_1')[0]?.data.text).toBe('A reply');
  });

  it('shows a comment the hover card already fetched while the thread search is still running', async () => {
    rememberReplyPreviews('POST_1', [
      {
        identifier: 'REPLY_A',
        userName: 'Mugician',
        timestamp: 10,
        text: "You're welcome",
        isEncrypted: false,
        replies: [],
      },
    ]);
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('POST_1');

    await waitFor(() =>
      expect(
        result.current.displayPosts('POST_1').map((post) => post.data.text)
      ).toEqual(["You're welcome"])
    );
  });

  it('opens a nested hover reply before its body fetch finishes', async () => {
    rememberReplyPreviewTree('root-open', [
      {
        identifier: 'reply-a',
        userName: 'igorcoin',
        timestamp: 10,
        text: 'awesome, keep it going',
        isEncrypted: false,
        replies: [
          {
            identifier: 'reply-b',
            userName: 'Simon James',
            timestamp: 20,
            text: 'Should I create a tutorial?',
            isEncrypted: false,
            replies: [],
          },
        ],
      },
    ]);
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(() => new Promise(() => {}));
    fetchPublish.mockImplementation(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-open', {
      focusId: 'reply-b',
      expandParentIds: ['root-open'],
    });

    await waitFor(() => {
      expect(result.current.branches['reply-a']?.expanded).toBe(true);
      expect(
        result.current.displayPosts('reply-a').map((post) => post.data.text)
      ).toEqual(['Should I create a tutorial?']);
    });
    expect(fetchPublish).not.toHaveBeenCalled();
  });

  it('shows nested hover replies under that reply while their bodies are still fetching', async () => {
    rememberReplyPreviews('reply-a', [
      {
        identifier: 'reply-b',
        userName: 'IronFixXxeR',
        timestamp: 20,
        text: 'How quickly friends are cast aside.',
        isEncrypted: false,
        replies: [],
      },
      {
        identifier: 'reply-c',
        userName: 'Simon James',
        timestamp: 30,
        text: 'But You were not Qortians before I met You.',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-hover') {
        return [{ name: 'Simon James', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') return new Promise(() => {});
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'reply-a') {
          return {
            hasResource: true,
            resource: {
              data: {
                text: 'Parent reply',
                location: {
                  name: 'root',
                  identifier: 'root-hover',
                  service: 'DOCUMENT',
                },
              },
              qortalMetadata: {
                name: 'Simon James',
                identifier: 'reply-a',
                service: 'DOCUMENT',
              },
            },
          };
        }
        return new Promise(() => {});
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('root-hover', undefined, store);

    await waitFor(() =>
      expect(
        result.current.displayPosts('reply-a').map((post) => post.data.text)
      ).toEqual([
        'How quickly friends are cast aside.',
        'But You were not Qortians before I met You.',
      ])
    );
  });

  it('fills the thread when the hover card finishes after the reply search has started', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-late') {
        return [{ name: 'Simon James', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [
          { name: 'IronFixXxeR', identifier: 'reply-b', created: 20 },
          { name: 'Simon James', identifier: 'reply-c', created: 30 },
        ];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'reply-a') {
          return {
            hasResource: true,
            resource: {
              data: {
                text: 'Parent reply',
                location: {
                  name: 'root',
                  identifier: 'root-late',
                  service: 'DOCUMENT',
                },
              },
            },
          };
        }
        return new Promise(() => {});
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('root-late', undefined, store);

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );

    act(() => {
      rememberReplyPreviews('reply-a', [
        {
          identifier: 'reply-b',
          userName: 'IronFixXxeR',
          timestamp: 20,
          text: 'How quickly friends are cast aside.',
          isEncrypted: false,
          replies: [],
        },
        {
          identifier: 'reply-c',
          userName: 'Simon James',
          timestamp: 30,
          text: 'But You were not Qortians before I met You.',
          isEncrypted: false,
          replies: [],
        },
      ]);
    });

    await waitFor(() =>
      expect(
        result.current.displayPosts('reply-a').map((post) => post.data.text)
      ).toEqual([
        'How quickly friends are cast aside.',
        'But You were not Qortians before I met You.',
      ])
    );
  });

  it('keeps a hover reply after the thread search comes back without it', async () => {
    let finishChildren: (rows: unknown[]) => void = () => undefined;
    const children = new Promise<unknown[]>((resolve) => {
      finishChildren = resolve;
    });
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-keep') {
        return [{ name: 'Simon James', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') return children;
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'reply-a') {
          return {
            hasResource: true,
            resource: {
              data: {
                text: 'Parent reply',
                location: {
                  name: 'root',
                  identifier: 'root-keep',
                  service: 'DOCUMENT',
                },
              },
            },
          };
        }
        return { hasResource: false, resource: null };
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('root-keep', undefined, store);

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );

    act(() => {
      rememberReplyPreviews('reply-a', [
        {
          identifier: 'reply-b',
          userName: 'IronFixXxeR',
          timestamp: 20,
          text: 'Look at what I have on SubWire',
          isEncrypted: false,
          replies: [],
        },
      ]);
    });

    await waitFor(() =>
      expect(
        result.current.displayPosts('reply-a').map((post) => post.data.text)
      ).toEqual(['Look at what I have on SubWire'])
    );

    await act(async () => {
      finishChildren([]);
      await children;
    });

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.bodiesLoaded).toBe(true)
    );
    expect(
      result.current.displayPosts('reply-a').map((post) => post.data.text)
    ).toEqual(['Look at what I have on SubWire']);
  });

  it('loads top-level replies and can expand children of a nested reply', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-1') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-1', { focusId: 'keep-closed' });

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('root-1')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-a'])
    );

    await act(async () => {
      await result.current.expand('reply-a');
    });

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-b'])
    );
    expect(result.current.branches['reply-a']?.expanded).toBe(true);
  });

  it('does not refetch after collapse and a second expand', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async () => [
      { name: 'alice', identifier: 'reply-a', created: 10 },
    ]);
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-2', { focusId: 'keep-closed' });

    await waitFor(() =>
      expect(result.current.branches['root-2']?.bodiesLoaded).toBe(true)
    );
    const searches = mock.lists.fetchResourcesResultsOnly.mock.calls.length;
    const publishes = fetchPublish.mock.calls.length;

    act(() => {
      result.current.collapse('root-2');
    });
    expect(result.current.branches['root-2']?.expanded).toBe(false);

    await act(async () => {
      await result.current.expand('root-2');
    });

    expect(result.current.branches['root-2']?.expanded).toBe(true);
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(
      searches
    );
    expect(fetchPublish).toHaveBeenCalledTimes(publishes);
  });

  it('opens later pages so every reply can be shown', async () => {
    const mock = makeGlobalMock();
    const pageTwo = { name: 'bob', identifier: 'page-2-0', created: 100 };
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ offset, limit }) => {
      const first = Array.from({ length: 20 }, (_, index) => ({
        name: 'alice',
        identifier: `page-1-${index}`,
        created: index,
      }));
      if (limit === 0) return [...first, pageTwo];
      if (!offset) return first;
      return [pageTwo];
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-3');

    await waitFor(() =>
      expect(result.current.displayPosts('root-3')).toHaveLength(21)
    );
    expect(
      result.current
        .displayPosts('root-3')
        .some((post) => post.qortalMetadata.identifier === 'page-2-0')
    ).toBe(true);
  });

  it('shows a nested reply only under its location parent when the prefix is too broad', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-dup') {
        return [
          { name: 'alice', identifier: 'reply-a', created: 10 },
          { name: 'bob', identifier: 'reply-b', created: 20 },
        ];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'reply-b'
                ? { name: 'alice', identifier: 'reply-a', service: 'DOCUMENT' }
                : { name: 'root', identifier: 'root-dup', service: 'DOCUMENT' },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-dup', {
      focusId: 'keep-closed',
    });

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('root-dup')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-a'])
    );

    await act(async () => {
      await result.current.expand('reply-a');
    });

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-b'])
    );
    expect(
      result.current
        .displayPosts('root-dup')
        .map((post) => post.qortalMetadata.identifier)
    ).toEqual(['reply-a']);
  });

  it('auto-expands replies to replies so the whole thread is visible', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-deep') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      if (identifier === 'PREFIX:reply-b') {
        return [{ name: 'carol', identifier: 'reply-c', created: 30 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'reply-c'
                ? { name: 'bob', identifier: 'reply-b', service: 'DOCUMENT' }
                : identifier === 'reply-b'
                  ? {
                      name: 'alice',
                      identifier: 'reply-a',
                      service: 'DOCUMENT',
                    }
                  : {
                      name: 'root',
                      identifier: 'root-deep',
                      service: 'DOCUMENT',
                    },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-deep');

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );
    await waitFor(() =>
      expect(result.current.branches['reply-b']?.expanded).toBe(true)
    );
    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-b')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-c'])
    );
    expect(
      readReplyPreviews('root-deep')?.[0].replies[0].replies[0].identifier
    ).toBe('reply-c');
  });

  it('shows nested replies found only under the root prefix when expand threads is on', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-lost') {
        return [
          { name: 'alice', identifier: 'reply-a', created: 10 },
          { name: 'bob', identifier: 'reply-b', created: 20 },
          { name: 'carol', identifier: 'reply-c', created: 30 },
        ];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'reply-c'
                ? { name: 'bob', identifier: 'reply-b', service: 'DOCUMENT' }
                : identifier === 'reply-b'
                  ? {
                      name: 'alice',
                      identifier: 'reply-a',
                      service: 'DOCUMENT',
                    }
                  : {
                      name: 'root',
                      identifier: 'root-lost',
                      service: 'DOCUMENT',
                    },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-lost');

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );
    await waitFor(() =>
      expect(result.current.branches['reply-b']?.expanded).toBe(true)
    );
    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-b')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-c'])
    );
    expect(
      result.current
        .displayPosts('root-lost')
        .map((post) => post.qortalMetadata.identifier)
    ).toEqual(['reply-a']);
    expect(
      result.current
        .displayPosts('reply-a')
        .map((post) => post.qortalMetadata.identifier)
    ).toEqual(['reply-b']);
  });

  it('auto-expands four nested reply layers', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-four') {
        return [{ name: 'alice', identifier: 'layer-a', created: 10 }];
      }
      if (identifier === 'PREFIX:layer-a') {
        return [{ name: 'bob', identifier: 'layer-b', created: 20 }];
      }
      if (identifier === 'PREFIX:layer-b') {
        return [{ name: 'carol', identifier: 'layer-c', created: 30 }];
      }
      if (identifier === 'PREFIX:layer-c') {
        return [{ name: 'dave', identifier: 'layer-d', created: 40 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'layer-d'
                ? { name: 'carol', identifier: 'layer-c', service: 'DOCUMENT' }
                : identifier === 'layer-c'
                  ? { name: 'bob', identifier: 'layer-b', service: 'DOCUMENT' }
                  : identifier === 'layer-b'
                    ? {
                        name: 'alice',
                        identifier: 'layer-a',
                        service: 'DOCUMENT',
                      }
                    : {
                        name: 'root',
                        identifier: 'root-four',
                        service: 'DOCUMENT',
                      },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-four');

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('layer-c')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['layer-d'])
    );
    expect(result.current.branches['layer-a']?.expanded).toBe(true);
    expect(result.current.branches['layer-b']?.expanded).toBe(true);
    expect(result.current.branches['layer-c']?.expanded).toBe(true);
  });

  it('does not treat a top-level sibling as a nested child just because a prefix is broad', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-sib') {
        return [
          { name: 'alice', identifier: 'reply-a', created: 10 },
          { name: 'bob', identifier: 'reply-b', created: 20 },
        ];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location: {
              name: 'root',
              identifier: 'root-sib',
              service: 'DOCUMENT',
            },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderConversation('root-sib');

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('root-sib')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-a', 'reply-b'])
    );
    expect(result.current.displayPosts('reply-a')).toEqual([]);
  });

  it('keeps replies to replies hidden when expand threads is off', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-closed') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'reply-b'
                ? { name: 'alice', identifier: 'reply-a', service: 'DOCUMENT' }
                : {
                    name: 'root',
                    identifier: 'root-closed',
                    service: 'DOCUMENT',
                  },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    store.set(expandNestedRepliesAtom, false);
    const { result } = renderConversation('root-closed', undefined, store);

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('root-closed')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-a'])
    );
    expect(result.current.branches['reply-a']?.expanded).not.toBe(true);

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.bodiesLoaded).toBe(true)
    );
    expect(result.current.branches['reply-a']?.expanded).not.toBe(true);
    expect(
      result.current
        .displayPosts('reply-a')
        .map((post) => post.qortalMetadata.identifier)
    ).toEqual(['reply-b']);

    await act(async () => {
      await result.current.expand('reply-a');
    });
    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-b'])
    );
  });

  it('expands a counted reply before that reply body arrives', async () => {
    let releaseParent: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseParent = resolve;
    });
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-fast') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'reply-a') await gate;
        return {
          hasResource: true,
          resource: {
            data: {
              text: identifier,
              location:
                identifier === 'reply-b'
                  ? {
                      name: 'alice',
                      identifier: 'reply-a',
                      service: 'DOCUMENT',
                    }
                  : {
                      name: 'root',
                      identifier: 'root-fast',
                      service: 'DOCUMENT',
                    },
            },
            qortalMetadata: {
              name: identifier === 'reply-b' ? 'bob' : 'alice',
              identifier,
              service: 'DOCUMENT',
            },
          },
        };
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('root-fast', undefined, store);

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );
    expect(result.current.branches['root-fast']?.bodiesLoaded).not.toBe(true);

    releaseParent();
    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-b'])
    );
  });

  it('opens a reply notification after the conversation root changes', () => {
    vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
    const { result, rerender } = renderHook(
      ({ rootId }) => useConversationThread(rootId),
      {
        initialProps: { rootId: 'REPLY_FROM_NOTIFICATION' },
        wrapper: ({ children }) => <Provider>{children}</Provider>,
      }
    );

    expect(result.current.hiddenReplyIds.size).toBe(0);
    rerender({ rootId: 'ORIGINAL_POST' });
    expect(result.current.hiddenReplyIds.size).toBe(0);
  });

  it('leaves a collapsed reply hidden while expand reply threads stays on', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-hide') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'bob', identifier: 'reply-b', created: 20 }];
      }
      return [];
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('root-hide', undefined, store);

    await waitFor(() =>
      expect(result.current.branches['reply-a']?.expanded).toBe(true)
    );

    act(() => {
      result.current.collapse('reply-a');
    });
    expect(result.current.hiddenReplyIds.has('reply-a')).toBe(true);
    expect(result.current.branches['reply-a']?.expanded).toBe(false);

    await act(async () => {
      await (
        result.current.expand as (
          parentId: string,
          reason?: 'user' | 'auto'
        ) => Promise<void>
      )('reply-a', 'auto');
    });
    expect(result.current.branches['reply-a']?.expanded).toBe(false);

    await act(async () => {
      await result.current.expand('reply-a');
    });
    expect(result.current.hiddenReplyIds.has('reply-a')).toBe(false);
    expect(result.current.branches['reply-a']?.expanded).toBe(true);
  });

  it('shows an optimistic reply before its body is fetched', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(optimisticRepliesAtom, [
      createOptimisticReply({
        parentId: 'POST_1',
        userName: 'Simon James',
        text: 'LOL, I actually got the Mansioncoin stickers',
      }),
    ]);

    const { result } = renderConversation('POST_1', undefined, store);

    await waitFor(() =>
      expect(
        result.current.displayPosts('POST_1').map((post) => post.data.text)
      ).toContain('LOL, I actually got the Mansioncoin stickers')
    );
  });

  it('keeps a single card after a reply to a reply is published', async () => {
    const optimistic = createOptimisticReply({
      parentId: 'reply-a',
      userName: 'Simon James',
      text: 'No, IOS is only old GO',
    });
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:POST_1') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a') {
        return [{ name: 'Simon James', identifier: 'reply-real', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text:
              identifier === 'reply-real'
                ? 'No, IOS is only old GO'
                : identifier,
            location:
              identifier === 'reply-real'
                ? { name: 'alice', identifier: 'reply-a', service: 'DOCUMENT' }
                : { name: 'root', identifier: 'POST_1', service: 'DOCUMENT' },
          },
          qortalMetadata: {
            name: identifier === 'reply-real' ? 'Simon James' : 'alice',
            identifier,
            service: 'DOCUMENT',
          },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    rememberReplyPreviews('reply-a', [
      {
        identifier: optimistic.id,
        userName: 'Simon James',
        timestamp: optimistic.timestamp,
        text: 'No, IOS is only old GO',
        isEncrypted: false,
        replies: [],
      },
    ]);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    store.set(optimisticRepliesAtom, [
      confirmOptimisticReply([optimistic], optimistic.id, 'reply-real')[0],
    ]);

    const { result } = renderConversation('POST_1', undefined, store);

    await waitFor(() =>
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-real'])
    );
    expect(
      result.current
        .displayPosts('reply-a')
        .filter((post) =>
          String(post.data.text).includes('No, IOS is only old GO')
        )
    ).toHaveLength(1);
  });

  it('keeps the temp id of a published reply out of the parent after an in-flight expand', async () => {
    const parents: Record<string, string> = {
      'reply-a': 'POST_1',
      'reply-real': 'reply-a',
    };
    let published = false;
    let releaseTempFetch: () => void = () => {};
    const tempFetch = new Promise<void>((resolve) => {
      releaseTempFetch = resolve;
    });
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:POST_1') {
        return [{ name: 'bob', identifier: 'reply-a', created: 10 }];
      }
      if (identifier === 'PREFIX:reply-a' && published) {
        return [{ name: 'Simon James', identifier: 'reply-real', created: 20 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier.startsWith('optimistic-')) {
          await tempFetch;
          throw new Error('not published yet');
        }
        return {
          hasResource: true,
          resource: {
            data: {
              text: identifier,
              location: {
                name: 'bob',
                identifier: parents[identifier],
                service: 'DOCUMENT',
              },
            },
            qortalMetadata: { name: 'bob', identifier, service: 'DOCUMENT' },
          },
        };
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);
    const { result } = renderConversation('POST_1', undefined, store);
    await act(async () => {
      await result.current.expand('reply-a');
    });
    await waitFor(() =>
      expect(result.current.branches['reply-a']?.bodiesLoaded).toBe(true)
    );

    // The reply card lists the reply while it publishes, and the parent
    // expands again before the publish confirms.
    const optimistic = createOptimisticReply({
      parentId: 'reply-a',
      userName: 'Simon James',
      text: 'ok, maybe assumes a little bit',
    });
    act(() => {
      store.set(optimisticRepliesAtom, (list) =>
        addOptimisticReply(list, optimistic)
      );
      rememberOptimisticReplies('reply-a', store.get(optimisticRepliesAtom));
    });
    await waitFor(() =>
      expect(Object.keys(result.current.branches['reply-a'].posts)).toContain(
        optimistic.id
      )
    );
    let inflight: Promise<void> = Promise.resolve();
    act(() => {
      inflight = result.current.expand('reply-a');
    });

    published = true;
    act(() => {
      store.set(optimisticRepliesAtom, (list) =>
        confirmOptimisticReply(list, optimistic.id, 'reply-real')
      );
      rememberOptimisticReplies('reply-a', store.get(optimisticRepliesAtom));
    });
    await act(async () => {
      releaseTempFetch();
      await inflight;
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    const branch = result.current.branches['reply-a'];
    const listed = [
      ...branch.rawMetas,
      ...branch.metas,
      ...branch.inheritedMetas,
    ].map((meta) => meta.identifier);
    expect(listed).not.toContain(optimistic.id);
    expect(Object.keys(branch.posts)).toEqual(['reply-real']);
  });

  it('publishes reply metas before the slowest body returns', async () => {
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-slow') {
        return [{ name: 'alice', identifier: 'reply-slow', created: 10 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);

    const { result } = renderConversation('root-slow', undefined, store);

    await waitFor(() => {
      const branch = result.current.branches['root-slow'];
      expect(branch?.metasLoaded).toBe(true);
      expect(branch?.bodiesLoaded).not.toBe(true);
      expect(branch?.metas.map((meta) => meta.identifier)).toContain(
        'reply-slow'
      );
    });
  });

  it('opens a hover tree even when nested searches come back empty', async () => {
    rememberReplyPreviewTree('root-hover', [
      {
        identifier: 'reply-a',
        userName: 'alice',
        timestamp: 10,
        text: 'first',
        isEncrypted: false,
        replies: [
          {
            identifier: 'reply-b',
            userName: 'bob',
            timestamp: 20,
            text: 'second',
            isEncrypted: false,
            replies: [
              {
                identifier: 'reply-c',
                userName: 'carol',
                timestamp: 30,
                text: 'third',
                isEncrypted: false,
                replies: [],
              },
            ],
          },
        ],
      },
    ]);
    const mock = makeGlobalMock();
    mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) => {
      if (identifier === 'PREFIX:root-hover') {
        return [{ name: 'alice', identifier: 'reply-a', created: 10 }];
      }
      return [];
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => ({
        hasResource: true,
        resource: {
          data: {
            text: identifier,
            location:
              identifier === 'reply-b'
                ? { name: 'alice', identifier: 'reply-a', service: 'DOCUMENT' }
                : identifier === 'reply-c'
                  ? { name: 'bob', identifier: 'reply-b', service: 'DOCUMENT' }
                  : {
                      name: 'root',
                      identifier: 'root-hover',
                      service: 'DOCUMENT',
                    },
          },
          qortalMetadata: { name: 'alice', identifier, service: 'DOCUMENT' },
        },
      })
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);

    const { result } = renderConversation('root-hover', undefined, store);

    await waitFor(() => {
      expect(result.current.branches['reply-a']?.expanded).toBe(true);
      expect(result.current.branches['reply-b']?.expanded).toBe(true);
      expect(
        result.current
          .displayPosts('reply-a')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-b']);
      expect(
        result.current
          .displayPosts('reply-b')
          .map((post) => post.qortalMetadata.identifier)
      ).toEqual(['reply-c']);
    });
  });

  it('shows every reply already stored by the hover search', async () => {
    const mock = makeGlobalMock();
    const all = Array.from({ length: 25 }, (_, index) => ({
      name: 'alice',
      identifier: `cached-${index}`,
      created: index,
    }));
    mock.lists.fetchResourcesResultsOnly = vi.fn(
      async ({ offset, limit }: { offset?: number; limit?: number }) => {
        const start = offset || 0;
        const size = limit && limit > 0 ? limit : all.length;
        return all.slice(start, start + size);
      }
    );
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    await loadCachedReplyChildren({
      identifierOperations: mock.identifierOperations,
      lists: mock.lists,
      parentId: 'root-cached',
    });
    const store = createStore();
    store.set(expandNestedRepliesAtom, true);

    const { result } = renderConversation('root-cached', undefined, store);

    await waitFor(() =>
      expect(result.current.displayPosts('root-cached')).toHaveLength(25)
    );
    expect(
      result.current
        .displayPosts('root-cached')
        .some((post) => post.qortalMetadata.identifier === 'cached-24')
    ).toBe(true);
  });

  describe('a reply the node has not fetched yet', () => {
    const slowReply = (ready: () => boolean) => {
      const mock = makeGlobalMock();
      mock.lists.fetchResourcesResultsOnly = vi.fn(async ({ identifier }) =>
        identifier === 'PREFIX:root-slow'
          ? [{ name: 'bob', identifier: 'reply-slow', created: 10 }]
          : []
      );
      fetchPublish.mockImplementation(
        async ({ identifier }: { identifier: string }) => {
          // qapp-core gives up on the raw fetch and returns no body.
          if (identifier === 'reply-slow' && !ready()) {
            return { hasResource: true, resource: null, error: null };
          }
          return {
            hasResource: true,
            resource: {
              data: {
                text: 'Finally here',
                location: {
                  name: 'alice',
                  identifier: 'root-slow',
                  service: 'DOCUMENT',
                },
              },
            },
          };
        }
      );
      vi.mocked(useGlobal).mockReturnValue(mock as any);
    };

    const firstReply = (
      result: ReturnType<typeof renderConversation>['result']
    ) => result.current.displayPosts('root-slow')[0];

    it('stays a ghost and asks again until the body arrives', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        let ready = false;
        slowReply(() => ready);
        const { result } = renderConversation('root-slow');

        await waitFor(() =>
          expect(result.current.branches['root-slow']?.bodiesLoaded).toBe(true)
        );
        expect(firstReply(result)?.qortalMetadata.identifier).toBe(
          'reply-slow'
        );
        expect(isPendingReplyBody(firstReply(result)?.data)).toBe(true);

        ready = true;
        await act(async () => {
          await vi.advanceTimersByTimeAsync(REPLY_BODY_RETRY_MS[0]);
        });

        await waitFor(() =>
          expect(firstReply(result)?.data.text).toBe('Finally here')
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('drops the ghost once the retries run out', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        slowReply(() => false);
        const { result } = renderConversation('root-slow');

        await waitFor(() =>
          expect(isPendingReplyBody(firstReply(result)?.data)).toBe(true)
        );

        for (const delay of REPLY_BODY_RETRY_MS) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(delay);
          });
        }

        await waitFor(() =>
          expect(isPendingReplyBody(firstReply(result)?.data)).toBe(false)
        );
        expect(firstReply(result)?.data).toEqual({});
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
