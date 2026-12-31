import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  usePublish: vi.fn(),
}));

import { usePublish } from 'qapp-core';
import { useConversationRoot } from '../../hooks/useConversationRoot';
import {
  resetReplyAncestryCache,
  walkReplyAncestry,
} from '../../utils/replyAncestry';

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

describe('useConversationRoot', () => {
  const fetchPublish = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    resetReplyAncestryCache();
    vi.mocked(usePublish).mockReturnValue({ fetchPublish } as any);
  });

  it('resolves a reply URL to the root post and keeps the reply as focus', async () => {
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'REPLY_A') {
          return {
            hasResource: true,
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
          };
        }
        return {
          hasResource: true,
          resource: {
            data: { text: 'Root post' },
            qortalMetadata: {
              name: 'alice',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
        };
      }
    );

    const { result } = renderHook(() => useConversationRoot('bob', 'REPLY_A'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.rootId).toBe('POST_1');
    expect(result.current.rootName).toBe('alice');
    expect(result.current.focusId).toBe('REPLY_A');
    expect(result.current.root?.data.text).toBe('Root post');
    expect(result.current.opened?.qortalMetadata.identifier).toBe('REPLY_A');
    expect(result.current.opened?.data.text).toBe('A reply');
    expect(result.current.expandParentIds).toEqual(['POST_1']);
    // What the reply answers, for the page to show above it.
    expect(
      result.current.ancestors.map((post) => post.qortalMetadata.identifier)
    ).toEqual(['POST_1']);
  });

  it('shows a reply that was already loaded for a notification without fetching again', async () => {
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'REPLY_A') {
          return {
            hasResource: true,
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
          };
        }
        return {
          hasResource: true,
          resource: {
            data: { text: 'Root post' },
            qortalMetadata: {
              name: 'alice',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
        };
      }
    );

    await walkReplyAncestry(
      { name: 'bob', identifier: 'REPLY_A' },
      fetchPublish
    );
    fetchPublish.mockClear();

    const { result } = renderHook(() => useConversationRoot('bob', 'REPLY_A'));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.rootId).toBe('POST_1');
    expect(result.current.focusId).toBe('REPLY_A');
    expect(result.current.root?.data.text).toBe('Root post');
    expect(result.current.opened?.data.text).toBe('A reply');
    expect(fetchPublish).not.toHaveBeenCalled();
  });

  it('shows the opened reply while a hidden ancestor is still loading', async () => {
    let releaseRoot: () => void = () => {};
    const rootGate = new Promise<void>((resolve) => {
      releaseRoot = resolve;
    });
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'REPLY_A') {
          return {
            hasResource: true,
            resource: {
              data: {
                text: 'From someone I follow',
                location: {
                  name: 'hidden',
                  identifier: 'POST_1',
                  service: 'DOCUMENT',
                },
              },
              qortalMetadata: {
                name: 'carol',
                identifier: 'REPLY_A',
                service: 'DOCUMENT',
              },
            },
          };
        }
        await rootGate;
        return {
          hasResource: true,
          resource: {
            data: { text: 'Hidden user post' },
            qortalMetadata: {
              name: 'hidden',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
        };
      }
    );

    const { result } = renderHook(() =>
      useConversationRoot('carol', 'REPLY_A')
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.root?.data.text).toBe('From someone I follow');

    releaseRoot();
    await waitFor(() =>
      expect(result.current.root?.data.text).toBe('Hidden user post')
    );
    expect(result.current.opened?.data.text).toBe('From someone I follow');
    expect(result.current.focusId).toBe('REPLY_A');
    expect(result.current.rootName).toBe('hidden');
  });

  it('keeps the open post when another reply on it is opened', async () => {
    fetchPublish.mockImplementation(
      async ({ identifier }: { identifier: string }) => {
        if (identifier === 'REPLY_A' || identifier === 'REPLY_B') {
          return {
            hasResource: true,
            resource: {
              data: {
                text: identifier,
                location: {
                  name: 'alice',
                  identifier: 'POST_1',
                  service: 'DOCUMENT',
                },
              },
              qortalMetadata: { name: 'bob', identifier, service: 'DOCUMENT' },
            },
          };
        }
        return {
          hasResource: true,
          resource: {
            data: { text: 'Root post' },
            qortalMetadata: {
              name: 'alice',
              identifier: 'POST_1',
              service: 'DOCUMENT',
            },
          },
        };
      }
    );

    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useConversationRoot('bob', id),
      { initialProps: { id: 'REPLY_A' } }
    );

    await waitFor(() => expect(result.current.focusId).toBe('REPLY_A'));
    expect(result.current.rootId).toBe('POST_1');
    const fetchesBefore = fetchPublish.mock.calls.length;

    rerender({ id: 'REPLY_B' });

    expect(result.current.root?.data.text).toBe('Root post');
    await waitFor(() => expect(result.current.focusId).toBe('REPLY_B'));
    expect(result.current.opened?.qortalMetadata.identifier).toBe('REPLY_B');
    expect(result.current.opened?.data.text).toBe('REPLY_B');
    expect(result.current.rootId).toBe('POST_1');
    expect(result.current.isLoading).toBe(false);
    expect(fetchPublish.mock.calls.length).toBeGreaterThan(fetchesBefore);
    expect(
      fetchPublish.mock.calls.some(
        (call) => (call[0] as { identifier: string }).identifier === 'POST_1'
      )
    ).toBe(true);
  });

  it('loads the post again when asked after a failed fetch', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchPublish.mockRejectedValueOnce(new Error('node busy'));
    fetchPublish.mockResolvedValue({
      hasResource: true,
      resource: {
        data: { text: 'Back again' },
        qortalMetadata: {
          name: 'alice',
          identifier: 'RETRY_1',
          service: 'DOCUMENT',
        },
      },
    });

    const { result } = renderHook(() =>
      useConversationRoot('alice', 'RETRY_1')
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasResource).toBeNull();
    expect(result.current.opened).toBeNull();

    act(() => result.current.retry());
    expect(result.current.isLoading).toBe(true);

    await waitFor(() =>
      expect(result.current.opened?.data.text).toBe('Back again')
    );
    expect(result.current.hasResource).toBe(true);
    expect(result.current.isLoading).toBe(false);
    quiet.mockRestore();
  });
});
