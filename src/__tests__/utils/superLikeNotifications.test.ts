import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadSuperLikeNotifications,
  parseSuperLikeLinkPath,
  superLikeTargetPath,
} from '../../utils/superLikeNotifications';
import { resolveNotificationTarget } from '../../utils/notifications';
import {
  resetSuperLikeCaches,
  superLikeDescription,
} from '../../utils/superLikes';

const SIG_A = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);
const SIG_B = 'B'.repeat(20) + '2'.repeat(40) + 'c'.repeat(28);
const SIG_C = 'C'.repeat(20) + '3'.repeat(40) + 'd'.repeat(28);

const hash = async (value: string) => `H${value}`;

function row(
  identifier: string,
  name: string,
  signature: string,
  postId: string,
  author = 'alice'
) {
  return {
    name,
    identifier,
    created: 10_000,
    metadata: {
      title: '🚀',
      description: superLikeDescription({
        authorHash: `H${author}`,
        signature,
        postId,
        author,
      }),
    },
  };
}

let searches: URLSearchParams[] = [];

beforeEach(() => {
  resetSuperLikeCaches();
  searches = [];
  const owners: Record<string, string> = {
    alice: 'Qalice',
    bob: 'Qbob',
    carol: 'Qcarol',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search?')) {
        searches.push(new URLSearchParams(url.split('?')[1]));
        return new Response(
          JSON.stringify([
            row('Hsuperlike-1', 'bob', SIG_A, 'REPLY-abc'),
            row('Hsuperlike-2', 'carol', SIG_B, 'POST-xyz'),
            // A name that only looks like yours in a case-blind search.
            row('Hsuperlike-3', 'carol', SIG_B, 'POST-xyz', 'alicex'),
            // Paid, but its identifier only contains the SuperLike prefix.
            row('x-Hsuperlike-4', 'bob', SIG_C, 'POST-xyz'),
          ])
        );
      }
      const name = url.match(/^\/names\/(.+)$/)?.[1];
      if (name) {
        return new Response(
          JSON.stringify({ owner: owners[decodeURIComponent(name)] })
        );
      }
      const signature = url.match(/^\/transactions\/signature\/(.+)$/)?.[1];
      const payments: Record<string, unknown> = {
        [SIG_A]: {
          type: 'PAYMENT',
          creatorAddress: 'Qbob',
          recipient: 'Qalice',
          amount: '5.00000000',
          timestamp: 9_500,
        },
        [SIG_C]: {
          type: 'PAYMENT',
          creatorAddress: 'Qbob',
          recipient: 'Qalice',
          amount: '5.00000000',
          timestamp: 9_500,
        },
        // Paid someone else: not a SuperLike for alice.
        [SIG_B]: {
          type: 'PAYMENT',
          creatorAddress: 'Qcarol',
          recipient: 'Qbob',
          amount: '3.00000000',
          timestamp: 9_500,
        },
      };
      if (signature && payments[signature]) {
        return new Response(JSON.stringify(payments[signature]));
      }
      return new Response('', { status: 404 });
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('loadSuperLikeNotifications', () => {
  it('finds SuperLikes on your posts by their marker and keeps the paid ones', async () => {
    const notifications = await loadSuperLikeNotifications({
      userName: 'alice',
      replyPrefix: 'REPLY-',
      hash,
    });

    expect(searches[0].get('identifier')).toBe('Hsuperlike');
    // Off, or Core would match the description from its start too.
    expect(searches[0].get('prefix')).toBe('false');
    expect(searches[0].get('description')).toBe('~slHalice~');
    expect(notifications).toEqual([
      {
        id: 'superlike-Hsuperlike-1',
        type: 'superlike',
        userName: 'bob',
        message: 'SuperLiked your reply 🚀 · 5 QORT',
        timestamp: 10_000,
        unread: true,
        postId: 'REPLY-abc',
        postName: 'alice',
        emoji: '🚀',
        amount: 5,
        superLikeIdentifier: 'Hsuperlike-1',
      },
    ]);
  });
});

describe('SuperLikes on Revs', () => {
  it('says "your Rev" and opens the Rev', async () => {
    const [notification] = await loadSuperLikeNotifications({
      userName: 'alice',
      replyPrefix: 'POST-',
      revPrefix: 'REPLY-',
      hash,
    });

    expect(notification).toMatchObject({
      message: 'SuperLiked your Rev 🚀 · 5 QORT',
      postId: 'REPLY-abc',
      revName: 'alice',
      revIdentifier: 'REPLY-abc',
    });
    expect(resolveNotificationTarget(notification)).toEqual({
      type: 'rev',
      name: 'alice',
      identifier: 'REPLY-abc',
    });
  });

  it('sends a SuperLike link to its Rev or its post', () => {
    expect(
      superLikeTargetPath({ postId: 'REV-1', author: 'Ann B' }, 'REV-')
    ).toBe('/rev/Ann%20B/REV-1');
    expect(
      superLikeTargetPath({ postId: 'POST-1', author: 'Ann B' }, 'REV-')
    ).toBe('/post/Ann%20B/POST-1');
    expect(superLikeTargetPath({ postId: 'REV-1', author: 'ann' })).toBe(
      '/post/ann/REV-1'
    );
  });
});

describe('parseSuperLikeLinkPath', () => {
  it('reads the SuperLike out of an alert link', () => {
    expect(parseSuperLikeLinkPath('/superlike/Bob%20B/abc123')).toEqual({
      name: 'Bob B',
      identifier: 'abc123',
    });
    expect(parseSuperLikeLinkPath('/post/bob/abc')).toBeNull();
    expect(parseSuperLikeLinkPath('/superlike/bob')).toBeNull();
  });
});
