import { describe, expect, it, vi } from 'vitest';
import {
  loadRevCounts,
  withShownLikes,
  type RevCountRow,
} from '../../utils/revCounts';

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60_000;
const LIKE = 'LIKEPREFIX0000';
const REPLY = 'app-revreply-';

/** Like identifiers are hash('like') + hash(Rev), both 14 characters. */
const hash = async (value: string) =>
  value === 'like' ? LIKE : `h${value}`.padEnd(14, '0');
const revReplyPrefix = async (id: string) => `${REPLY}p${id}-`;

function like(name: string, rev: string, created: number): RevCountRow {
  return { name, identifier: `${LIKE}h${rev}`.padEnd(28, '0'), created };
}

function reply(
  name: string,
  rev: string,
  id: string,
  created: number
): RevCountRow {
  return { name, identifier: `${REPLY}p${rev}-${id}-v1`, created, size: 300 };
}

/** Core's prefix search over these rows, newest first, with its paging. */
function core(rows: RevCountRow[]) {
  return vi.fn(async (params: Record<string, string>) => {
    const after = Number(params.after ?? -Infinity);
    const before = Number(params.before ?? Infinity);
    const limit = Number(params.limit) || Infinity;
    const found = rows
      .filter((row) =>
        params.prefix === 'true'
          ? row.identifier?.startsWith(params.identifier)
          : row.identifier === params.identifier
      )
      .filter(
        (row) => (row.created ?? 0) > after && (row.created ?? 0) < before
      )
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
    return found.slice(0, limit);
  });
}

describe('loadRevCounts', () => {
  const revs = [
    { identifier: 'r1', created: NOW - 5 * HOUR },
    { identifier: 'r2', created: NOW - 2 * HOUR },
  ];

  it('counts every Rev’s likes and replies in two searches', async () => {
    const search = core([
      like('ann', 'r1', NOW - 4 * HOUR),
      like('bob', 'r1', NOW - 3 * HOUR),
      // A second like by the same person is still one.
      like('bob', 'r1', NOW - HOUR),
      like('cat', 'r2', NOW - HOUR),
      // Taken back: a deleted like is a 32-byte stand-in.
      { ...like('dan', 'r2', NOW - HOUR), size: 32 },
      // A post's like, not a Rev's.
      like('eve', 'post', NOW - HOUR),
      reply('ann', 'r1', 'x1', NOW - 4 * HOUR),
      reply('bob', 'r2', 'x2', NOW - HOUR),
      reply('cat', 'r2', 'x3', NOW - HOUR),
      { ...reply('dan', 'r2', 'x4', NOW - HOUR), size: 32 },
    ]);

    const counts = await loadRevCounts(revs, {
      hash,
      replyPrefix: REPLY,
      revReplyPrefix,
      search,
      now: () => NOW,
    });

    expect(counts).toEqual({
      r1: {
        likes: 2,
        replies: 1,
        // Newest first, a person's latest like.
        likers: [
          { name: 'bob', at: NOW - HOUR },
          { name: 'ann', at: NOW - 4 * HOUR },
        ],
      },
      r2: { likes: 1, replies: 2, likers: [{ name: 'cat', at: NOW - HOUR }] },
    });
    expect(search).toHaveBeenCalledTimes(2);
    // Nothing older than the oldest Rev is asked for.
    for (const [params] of search.mock.calls) {
      expect(Number(params.after)).toBe(NOW - 5 * HOUR - 60_000);
    }
  });

  it('looks back a week when a Rev has no date yet', async () => {
    const search = core([like('ann', 'r1', NOW - 6 * 24 * HOUR)]);
    const counts = await loadRevCounts([{ identifier: 'r1', created: 0 }], {
      hash,
      replyPrefix: REPLY,
      revReplyPrefix,
      search,
      now: () => NOW,
    });
    expect(counts.r1).toMatchObject({ likes: 1, replies: 0 });
  });

  it('lets an older Rev search for its own once the pages run out', async () => {
    // More likes on other things since r1 than five pages hold, all older
    // than r2, so only r1 can have been missed.
    const busy = Array.from({ length: 1000 }, (_, index) =>
      like(`n${index}`, `other${index}`, NOW - 3 * HOUR + index)
    );
    const search = core([
      ...busy,
      like('ann', 'r1', NOW - 4 * HOUR),
      reply('bob', 'r1', 'x1', NOW - 4 * HOUR),
      like('cat', 'r2', NOW - 30 * 60_000),
    ]);
    const counts = await loadRevCounts(revs, {
      hash,
      replyPrefix: REPLY,
      revReplyPrefix,
      search,
      now: () => NOW,
    });
    expect(counts).toMatchObject({
      r1: { likes: 1, replies: 1, likers: [{ name: 'ann' }] },
      r2: { likes: 1, replies: 0, likers: [{ name: 'cat' }] },
    });
    // r1's own two searches, after the five like pages and one reply page.
    expect(
      search.mock.calls.filter(([params]) => params.limit === '0')
    ).toHaveLength(2);
  });

  it('asks nothing for no Revs', async () => {
    const search = core([]);
    await expect(
      loadRevCounts([], { hash, replyPrefix: REPLY, revReplyPrefix, search })
    ).resolves.toEqual({});
    expect(search).not.toHaveBeenCalled();
  });
});

describe('withShownLikes', () => {
  const counts = {
    r1: { likes: 1, replies: 0, likers: [{ name: 'cat', at: 1 }] },
    r2: {
      likes: 2,
      replies: 1,
      likers: [
        { name: 'me', at: 2 },
        { name: 'cat', at: 1 },
      ],
    },
  };

  it('counts your own like or unlike at once, and only once', () => {
    const shown = withShownLikes(
      counts,
      {
        r1: { userName: 'me', liked: true },
        r2: { userName: 'me', liked: false },
      },
      'me',
      9
    );
    expect(shown.r1).toEqual({
      likes: 2,
      replies: 0,
      likers: [
        { name: 'me', at: 9 },
        { name: 'cat', at: 1 },
      ],
    });
    expect(shown.r2).toEqual({
      likes: 1,
      replies: 1,
      likers: [{ name: 'cat', at: 1 }],
    });
    // Already counted by the search: nothing changes.
    expect(
      withShownLikes(counts, { r2: { userName: 'me', liked: true } }, 'me')
    ).toBe(counts);
  });

  it("leaves someone else's likes and signed-out counts alone", () => {
    expect(
      withShownLikes(counts, { r1: { userName: 'dan', liked: true } }, 'me')
    ).toBe(counts);
    expect(
      withShownLikes(counts, { r1: { userName: 'me', liked: true } }, null)
    ).toBe(counts);
  });
});
