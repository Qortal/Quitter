import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanSuperLikeEmoji,
  DEFAULT_SUPER_LIKE_EMOJI,
  groupSuperLikers,
  loadPostSuperLikes,
  mergeSuperLikes,
  parseSuperLikeRow,
  paymentAmount,
  primeSuperLikeRows,
  publishSuperLike,
  readSuperLikeBody,
  readSuperLikeReplyTag,
  resetSuperLikeCaches,
  superLikeMarkFor,
  superLikeMarks,
  superLikeDescription,
  superLikePostHash,
  SUPER_LIKE_WINDOW_MS,
  verifySuperLikes,
  type SuperLikeRecord,
  type SuperLikeRow,
} from '../../utils/superLikes';

const SIG_A = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);
const SIG_B = 'B'.repeat(20) + '2'.repeat(40) + 'c'.repeat(28);

async function hash(value: string): Promise<string> {
  let h = 7;
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return `h${h.toString(36)}`.padEnd(14, 'x').slice(0, 14);
}

function row(
  overrides: Partial<SuperLikeRow> & { signature?: string } = {}
): SuperLikeRow {
  const { signature = SIG_A, ...rest } = overrides;
  return {
    name: 'bob',
    identifier: 'superlike-1',
    created: 10_000,
    metadata: {
      title: '🔥',
      description: superLikeDescription({
        authorHash: 'HASHalice',
        signature,
        postId: 'POST_1',
        author: 'alice',
      }),
    },
    ...rest,
  };
}

function record(overrides: Partial<SuperLikeRecord> = {}): SuperLikeRecord {
  return {
    name: 'bob',
    identifier: 'superlike-1',
    postId: 'POST_1',
    author: 'alice',
    signature: SIG_A,
    emoji: '🔥',
    created: 10_000,
    amount: 5,
    ...overrides,
  };
}

/** Core's answers: names to addresses, signatures to payments. */
function mockCore(payments: Record<string, unknown>) {
  const owners: Record<string, string> = {
    alice: 'Qalice',
    bob: 'Qbob',
    carol: 'Qcarol',
  };
  const fetchMock = vi.fn(async (url: string) => {
    const name = url.match(/^\/names\/(.+)$/)?.[1];
    if (name) {
      const owner = owners[decodeURIComponent(name)];
      return owner
        ? new Response(JSON.stringify({ owner }))
        : new Response('', { status: 404 });
    }
    const signature = url.match(/^\/transactions\/signature\/(.+)$/)?.[1];
    if (signature) {
      const tx = payments[signature];
      return tx
        ? new Response(JSON.stringify(tx))
        : new Response('', { status: 404 });
    }
    return new Response('[]');
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const payment = (amount: number, overrides: Record<string, unknown> = {}) => ({
  type: 'PAYMENT',
  creatorAddress: 'Qbob',
  recipient: 'Qalice',
  amount: amount.toFixed(8),
  timestamp: 9_000,
  ...overrides,
});

beforeEach(() => resetSuperLikeCaches());
afterEach(() => vi.unstubAllGlobals());

describe('SuperLike documents', () => {
  it('reads back what a SuperLike document says about itself', () => {
    expect(parseSuperLikeRow(row())).toEqual({
      name: 'bob',
      identifier: 'superlike-1',
      postId: 'POST_1',
      author: 'alice',
      signature: SIG_A,
      emoji: '🔥',
      created: 10_000,
    });
  });

  it('skips rows that are not whole SuperLikes', () => {
    expect(parseSuperLikeRow(row({ metadata: null }))).toBeNull();
    expect(parseSuperLikeRow(row({ size: 32 }))).toBeNull();
    expect(
      parseSuperLikeRow(
        row({ metadata: { description: '~pPOST_1~,~toalice~' } })
      )
    ).toBeNull();
    // Paying yourself is not a SuperLike.
    expect(parseSuperLikeRow(row({ name: 'Alice' }))).toBeNull();
  });

  it('falls back to the heart for a missing or odd emoji', () => {
    expect(cleanSuperLikeEmoji(undefined)).toBe(DEFAULT_SUPER_LIKE_EMOJI);
    expect(cleanSuperLikeEmoji('<b>')).toBe(DEFAULT_SUPER_LIKE_EMOJI);
    expect(cleanSuperLikeEmoji('hello')).toBe(DEFAULT_SUPER_LIKE_EMOJI);
    expect(cleanSuperLikeEmoji(' 🚀 ')).toBe('🚀');
    expect(cleanSuperLikeEmoji('1️⃣')).toBe('1️⃣');
  });

  it('finds the post hash inside a SuperLike identifier', () => {
    expect(
      superLikePostHash('PREFIX' + 'p'.repeat(14) + 'r'.repeat(8), 'PREFIX')
    ).toBe('p'.repeat(14));
    expect(superLikePostHash('PREFIX' + 'p'.repeat(14), 'PREFIX')).toBeNull();
    expect(superLikePostHash('OTHER' + 'p'.repeat(22), 'PREFIX')).toBeNull();
  });

  it('reads the message from a body, as JSON or as the base64 published', () => {
    const body = {
      message: ' Great thread ',
      postId: 'POST_1',
      author: 'alice',
    };
    expect(readSuperLikeBody(JSON.stringify(body))).toEqual({
      message: 'Great thread',
      postId: 'POST_1',
      author: 'alice',
    });
    expect(readSuperLikeBody(btoa(JSON.stringify(body))).message).toBe(
      'Great thread'
    );
    expect(readSuperLikeBody('not json').message).toBe('');
  });
});

describe('checking payments', () => {
  it('counts a payment from the sender to the author, in time and big enough', () => {
    const tx = payment(5);
    expect(paymentAmount(tx, record(), 'Qbob', 'Qalice')).toBe(5);
    expect(paymentAmount(tx, record(), 'Qbob', 'Qcarol')).toBeNull();
    expect(paymentAmount(tx, record(), 'Qcarol', 'Qalice')).toBeNull();
    expect(paymentAmount(payment(0.5), record(), 'Qbob', 'Qalice')).toBeNull();
    expect(
      paymentAmount({ ...tx, type: 'ARBITRARY' }, record(), 'Qbob', 'Qalice')
    ).toBeNull();
    expect(
      paymentAmount(
        { ...tx, timestamp: 10_000 + SUPER_LIKE_WINDOW_MS + 1 },
        record(),
        'Qbob',
        'Qalice'
      )
    ).toBeNull();
  });

  it('counts one payment once, for its earliest document', async () => {
    mockCore({ [SIG_A]: payment(5) });
    const verified = await verifySuperLikes([
      record({ identifier: 'later', created: 11_000 }),
      record({ identifier: 'first', created: 10_000 }),
    ]);
    expect(verified.map((item) => item.identifier)).toEqual(['first']);
    expect(verified[0].amount).toBe(5);
  });

  it('drops SuperLikes whose payment is missing or went elsewhere', async () => {
    mockCore({ [SIG_A]: payment(5, { recipient: 'Qcarol' }) });
    const verified = await verifySuperLikes([
      record(),
      record({ identifier: 'two', signature: SIG_B }),
    ]);
    expect(verified).toEqual([]);
  });
});

describe('grouping', () => {
  it('gives each person one entry with their newest emoji and their total', () => {
    const likers = groupSuperLikers([
      record({ identifier: 'b1', created: 1, emoji: '❤️', amount: 5 }),
      record({
        identifier: 'c1',
        name: 'carol',
        created: 2,
        emoji: '🚀',
        amount: 1,
      }),
      record({ identifier: 'b2', created: 3, emoji: '🔥', amount: 10 }),
    ]);
    expect(likers.map((liker) => liker.name)).toEqual(['bob', 'carol']);
    expect(likers[0]).toMatchObject({
      emoji: '🔥',
      total: 15,
      count: 2,
      latest: 3,
    });
    expect(likers[0].superLikes.map((item) => item.identifier)).toEqual([
      'b2',
      'b1',
    ]);
  });

  it('keeps your own SuperLike until the post search finds its payment', () => {
    const own = record({ identifier: 'pending-x', pending: true });
    expect(mergeSuperLikes([], [own])).toEqual([own]);
    const found = record({ identifier: 'superlike-1' });
    expect(mergeSuperLikes([found], [own])).toEqual([found]);
  });
});

describe('loading a post', () => {
  it('uses the feed batch rows instead of searching', async () => {
    const fetchMock = mockCore({ [SIG_A]: payment(5) });
    primeSuperLikeRows('POST_1', [row()], Date.now() + 60_000);

    const records = await loadPostSuperLikes('POST_1', 'alice', hash);

    expect(records.map((item) => [item.name, item.amount])).toEqual([
      ['bob', 5],
    ]);
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes('/arbitrary/resources/search')
      )
    ).toBe(false);
  });

  it('ignores SuperLikes that name another post or author', async () => {
    mockCore({ [SIG_A]: payment(5) });
    primeSuperLikeRows(
      'POST_1',
      [
        row({
          metadata: {
            title: '🔥',
            description: superLikeDescription({
              authorHash: 'x',
              signature: SIG_A,
              postId: 'POST_2',
              author: 'alice',
            }),
          },
        }),
      ],
      Date.now() + 60_000
    );
    expect(await loadPostSuperLikes('POST_1', 'alice', hash)).toEqual([]);
  });
});

describe('publishing', () => {
  it('publishes a document the post and its author can be found by', async () => {
    const qortalRequest = vi.fn<
      (request: Record<string, string>) => Promise<boolean>
    >(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);

    const published = await publishSuperLike({
      viewer: 'bob',
      postId: 'POST_1',
      author: 'alice',
      signature: SIG_A,
      amount: 5,
      emoji: '🔥',
      message: '  Lovely  ',
      hash,
    });

    const request = qortalRequest.mock.calls[0][0];
    const prefix = (await hash('superlike')) + (await hash('POST_1'));
    expect(request).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      name: 'bob',
      service: 'DOCUMENT',
      title: '🔥',
    });
    expect(request.identifier.startsWith(prefix)).toBe(true);
    expect(superLikePostHash(request.identifier, await hash('superlike'))).toBe(
      await hash('POST_1')
    );
    expect(request.description).toBe(
      superLikeDescription({
        authorHash: await hash('alice'),
        signature: SIG_A,
        postId: 'POST_1',
        author: 'alice',
      })
    );
    const body = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(request.data64), (char) => char.charCodeAt(0))
      )
    );
    expect(body).toMatchObject({
      postId: 'POST_1',
      author: 'alice',
      signature: SIG_A,
      amount: 5,
      emoji: '🔥',
      message: 'Lovely',
    });
    expect(published).toMatchObject({
      name: 'bob',
      amount: 5,
      message: 'Lovely',
    });
  });
});

describe('SuperLike replies', () => {
  it('reads the tag a SuperLike reply carries', () => {
    expect(
      readSuperLikeReplyTag({
        text: 'Loved it',
        superLike: {
          signature: SIG_A,
          emoji: '🔥',
          amount: 10,
          identifier: 'x',
        },
      })
    ).toEqual({ signature: SIG_A, emoji: '🔥', amount: 10, identifier: 'x' });
    expect(readSuperLikeReplyTag({ text: 'Plain reply' })).toBeNull();
    expect(
      readSuperLikeReplyTag({ superLike: { signature: 'not a signature' } })
    ).toBeNull();
  });

  it('marks a reply only for a checked payment its own author sent', () => {
    const marks = superLikeMarks([record({ signature: SIG_A, amount: 10 })]);
    expect(superLikeMarkFor(marks, SIG_A, 'Bob')).toMatchObject({
      emoji: '🔥',
      amount: 10,
    });
    expect(superLikeMarkFor(marks, SIG_A, 'eve')).toBeNull();
    expect(superLikeMarkFor(marks, SIG_B, 'bob')).toBeNull();
    expect(superLikeMarkFor(marks, undefined, 'bob')).toBeNull();
  });
});
