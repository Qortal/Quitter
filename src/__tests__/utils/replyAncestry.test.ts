import { describe, expect, it, beforeEach, vi } from 'vitest';
import { prefetchNotificationPosts } from '../../utils/notificationPosts';
import {
  expandParentIdsFromChain,
  peekReplyAncestry,
  pinnedPostsForParent,
  readReplyLocation,
  resetReplyAncestryCache,
  walkReplyAncestry,
} from '../../utils/replyAncestry';

describe('replyAncestry', () => {
  beforeEach(() => {
    resetReplyAncestryCache();
  });

  it('reads an immediate-parent location', () => {
    expect(
      readReplyLocation({
        location: { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
      })
    ).toEqual({
      name: 'alice',
      identifier: 'POST_1',
      service: 'DOCUMENT',
    });
    expect(readReplyLocation({ text: 'root' })).toBeNull();
  });

  it('expands every parent on the path except the focused reply', () => {
    expect(expandParentIdsFromChain(['POST_1'])).toEqual(['POST_1']);
    expect(expandParentIdsFromChain(['POST_1', 'REPLY_A', 'REPLY_B'])).toEqual([
      'POST_1',
      'REPLY_A',
    ]);
  });

  it('walks location to the root and keeps the reply as the focus', async () => {
    const docs: Record<string, { name: string; data: Record<string, unknown> }> = {
      REPLY_B: {
        name: 'carol',
        data: {
          text: 'Nested',
          location: { name: 'bob', identifier: 'REPLY_A', service: 'DOCUMENT' },
        },
      },
      REPLY_A: {
        name: 'bob',
        data: {
          text: 'First reply',
          location: { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
        },
      },
      POST_1: {
        name: 'alice',
        data: { text: 'Root post' },
      },
    };

    const fetchPublish = async ({ identifier }: { identifier: string }) => {
      const doc = docs[identifier];
      if (!doc) return { hasResource: false, resource: null };
      return {
        hasResource: true,
        resource: {
          data: doc.data,
          qortalMetadata: { name: doc.name, identifier, service: 'DOCUMENT' },
        },
      };
    };

    const walked = await walkReplyAncestry(
      { name: 'carol', identifier: 'REPLY_B' },
      fetchPublish
    );

    expect(walked?.root.identifier).toBe('POST_1');
    expect(walked?.focusId).toBe('REPLY_B');
    expect(walked?.chain.map((node) => node.identifier)).toEqual([
      'POST_1',
      'REPLY_A',
      'REPLY_B',
    ]);
    expect(walked?.expandParentIds).toEqual(['POST_1', 'REPLY_A']);
    expect(peekReplyAncestry('carol', 'REPLY_B')?.focusId).toBe('REPLY_B');
    expect(
      pinnedPostsForParent('POST_1').map((pin) => pin.post.qortalMetadata.identifier)
    ).toEqual(['REPLY_A']);
    expect(
      pinnedPostsForParent('REPLY_A').map((pin) => pin.post.qortalMetadata.identifier)
    ).toEqual(['REPLY_B']);
    expect(pinnedPostsForParent('REPLY_A')[0]?.post.data.text).toBe('Nested');
  });

  it('reports the opened reply before a slow ancestor returns', async () => {
    let releaseRoot: () => void = () => {};
    const rootGate = new Promise<void>((resolve) => {
      releaseRoot = resolve;
    });
    const seen: string[][] = [];
    const fetchPublish = async ({ identifier }: { identifier: string }) => {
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
    };

    const pending = walkReplyAncestry(
      { name: 'carol', identifier: 'REPLY_A' },
      fetchPublish,
      {
        onProgress: (ancestry) => {
          seen.push(ancestry.chain.map((node) => node.identifier));
        },
      }
    );
    await vi.waitFor(() => expect(seen).toEqual([['REPLY_A']]));
    releaseRoot();
    const walked = await pending;
    expect(walked?.root.identifier).toBe('POST_1');
    expect(walked?.focusId).toBe('REPLY_A');
    expect(seen.at(-1)).toEqual(['POST_1', 'REPLY_A']);
  });

  it('treats a document without location as the conversation root', async () => {
    const walked = await walkReplyAncestry(
      {
        name: 'alice',
        identifier: 'POST_1',
        data: { text: 'Root post' },
        resource: {
          data: { text: 'Root post' },
          qortalMetadata: { name: 'alice', identifier: 'POST_1' },
        },
      },
      async () => {
        throw new Error('should not fetch when the start node is seeded');
      }
    );

    expect(walked?.root.identifier).toBe('POST_1');
    expect(walked?.focusId).toBeNull();
    expect(walked?.expandParentIds).toEqual(['POST_1']);
  });

  it('prefetches a reply notification so the reply is ready before it is opened', async () => {
    const fetchPublish = async ({ identifier }: { identifier: string }) => {
      if (identifier === 'REPLY_A') {
        return {
          hasResource: true,
          resource: {
            data: {
              text: 'Ready reply',
              location: { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
            },
            qortalMetadata: { name: 'bob', identifier: 'REPLY_A', service: 'DOCUMENT' },
          },
        };
      }
      return {
        hasResource: true,
        resource: {
          data: { text: 'Root post' },
          qortalMetadata: { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
        },
      };
    };

    await prefetchNotificationPosts(
      [
        {
          type: 'reply',
          postId: 'REPLY_A',
          postName: 'bob',
        },
        { type: 'follower', userName: 'carol' },
      ],
      fetchPublish
    );

    expect(peekReplyAncestry('bob', 'REPLY_A')?.root.identifier).toBe('POST_1');
    expect(pinnedPostsForParent('POST_1')[0]?.post.data.text).toBe('Ready reply');
  });
});
