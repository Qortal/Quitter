import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  feedCountsReady,
  primeFeedCounts,
  primeFeedCountsForPost,
  resetFeedCounts,
  takeTurn,
  type FeedCountRow,
} from '../../utils/feedCounts';
import { readCachedReplyChildren } from '../../utils/listReplyChildren';
import {
  loadPostSuperLikes,
  resetSuperLikeCaches,
  superLikeDescription,
} from '../../utils/superLikes';
import {
  resetQdnResourceCaches,
  searchQdnResources,
} from '../../utils/qdnResourceSearch';
import { dropHomeFeedList } from '../../utils/homeFeedRefresh';
import {
  buildDescription,
  commentIdentifier,
  foreignParentKey,
  nameKey,
  threadKey,
  tqc1Subjects,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import { resetTqc1Replies } from '../../utils/tqc1Replies';

/** A stand-in for the identifier hash: 14 characters, no dashes. */
async function hash(value: string): Promise<string> {
  let h = 7;
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return `h${h.toString(36)}`.padEnd(14, 'x').slice(0, 14);
}

const POST = 'APP-POST-ROOT-';
const REPLY = 'APP-REPLY-';
const REPOST = 'APP-REPOST-';

async function world() {
  const like = await hash('like');
  const p1 = `${POST}p1-v1`;
  const p2 = `${POST}p2-v1`;
  const r1 = `${REPLY}${await hash(p1)}-r1-v1`;
  const r2 = `${REPLY}${await hash(r1)}-r2-v1`;
  const rows: Record<string, FeedCountRow[]> = {
    [REPLY]: [
      { name: 'dave', identifier: r2, created: 1600 },
      { name: 'carol', identifier: r1, created: 1500 },
    ],
    [like]: [
      // bob liked, then took it back: the newest version is the deletion.
      {
        name: 'bob',
        identifier: `${like}${await hash(p1)}`,
        created: 1200,
        updated: 1300,
        size: 32,
      },
      {
        name: 'bob',
        identifier: `${like}${await hash(p1)}`,
        created: 1200,
        size: 90,
      },
      {
        name: 'alice',
        identifier: `${like}${await hash(p1)}`,
        created: 1100,
        size: 90,
      },
    ],
    [REPOST]: [
      // A repost has no uid: one per person, `${REPOST}${hash(post)}-v1`.
      {
        name: 'erin',
        identifier: `${REPOST}${await hash(p2)}-v1`,
        created: 2100,
      },
    ],
  };
  const search = vi.fn(async (params: Record<string, string>) => {
    const after = Number(params.after);
    const before = params.before ? Number(params.before) : Infinity;
    return (rows[params.identifier] || []).filter(
      (row) => (row.created || 0) > after && (row.created || 0) < before
    );
  });
  const deps = {
    postPrefix: POST,
    replyPrefix: REPLY,
    repostPrefix: REPOST,
    hash,
    search,
    now: () => 10_000,
  };
  const items = [
    { name: 'alice', identifier: p1, created: 1000 },
    { name: 'bob', identifier: p2, created: 2000 },
  ];
  return { like, p1, p2, r1, r2, search, deps, items };
}

const lists = { fetchResourcesResultsOnly: vi.fn(async () => []) };

describe('primeFeedCounts', () => {
  beforeEach(() => {
    resetFeedCounts();
    resetQdnResourceCaches();
    resetSuperLikeCaches();
    resetTqc1Cache();
    resetTqc1Replies();
    lists.fetchResourcesResultsOnly.mockClear();
  });

  it("adds the Torq Standard comments on the feed's posts to their replies", async () => {
    const { p1, r1, r2, search, deps, items } = await world();
    const S = await threadKey(tqc1Subjects.qdn('DOCUMENT', 'alice', p1));
    const onPost = commentIdentifier(S, '0', 'c0mment0n0p1');
    const onReply = commentIdentifier(
      S,
      await foreignParentKey('DOCUMENT', 'carol', r1),
      'answer0carol'
    );
    const comment = async (
      name: string,
      identifier: string,
      created: number,
      to: string
    ) => ({
      name,
      identifier,
      created,
      size: 64,
      metadata: {
        description: buildDescription({
          answersKey: await nameKey(to),
          text: 'Hi',
        }),
      },
    });
    const comments = [
      await comment('frank', onPost, 1550, 'alice'),
      await comment('gina', onReply, 1700, 'carol'),
      // Another app's thread: not on this feed.
      await comment(
        'hal',
        commentIdentifier('ab'.repeat(8), '0', 'elsewhere000'),
        1800,
        'x'
      ),
    ];
    const base = search.getMockImplementation()!;
    search.mockImplementation(async (params: Record<string, string>) =>
      params.identifier === 'tqc1-'
        ? comments.filter((row) => row.created > Number(params.after))
        : base(params)
    );

    await primeFeedCounts(items, deps);

    await vi.waitFor(() =>
      expect(
        readCachedReplyChildren('REPLY', p1)?.map((row) => row.identifier)
      ).toEqual([r1, onPost])
    );
    await vi.waitFor(() =>
      expect(
        readCachedReplyChildren('REPLY', r1)?.map((row) => row.identifier)
      ).toEqual([r2, onReply])
    );
    // One search for every thread on the feed, none of its own.
    expect(
      search.mock.calls.filter(([params]) => params.service === 'COMMENT')
    ).toHaveLength(1);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers every loaded post from one search per kind', async () => {
    const { like, p1, p2, r1, r2, search, deps, items } = await world();

    await primeFeedCounts(items, deps);

    // Four kinds, and Torq Standard comments.
    expect(search).toHaveBeenCalledTimes(5);
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'COMMENT',
        identifier: 'tqc1-',
        prefix: 'true',
        includemetadata: 'true',
      })
    );
    expect(
      readCachedReplyChildren('REPLY', p1)?.map((row) => row.identifier)
    ).toEqual([r1]);
    // A reply to a reply lands under its own parent, and a leaf is known empty.
    expect(
      readCachedReplyChildren('REPLY', r1)?.map((row) => row.identifier)
    ).toEqual([r2]);
    expect(readCachedReplyChildren('REPLY', r2)).toEqual([]);
    expect(readCachedReplyChildren('REPLY', p2)).toEqual([]);

    const likes = (await searchQdnResources(lists, {
      identifier: `${like}${await hash(p1)}`,
      service: 'DOCUMENT',
      limit: 0,
      mode: 'LATEST',
    })) as FeedCountRow[];
    expect(likes.map((row) => row.name)).toEqual(['alice']);

    const reposts = (await searchQdnResources(lists, {
      service: 'DOCUMENT',
      identifier: `${REPOST}${await hash(p2)}-`,
      prefix: true,
      limit: 0,
      mode: 'LATEST',
    })) as FeedCountRow[];
    expect(reposts.map((row) => row.name)).toEqual(['erin']);
    expect(lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('only fetches the older range when older posts load', async () => {
    const { p1, search, deps, items } = await world();

    await primeFeedCounts([items[1]], deps);
    search.mockClear();
    await primeFeedCounts(items, deps);

    expect(search).toHaveBeenCalledTimes(5);
    for (const [params] of search.mock.calls) {
      expect(params.after).toBe('999');
      expect(params.before).toBe('2001');
    }
    expect(readCachedReplyChildren('REPLY', p1)).toHaveLength(1);
  });

  it('answers posts that join the window from rows it already has', async () => {
    const { p1, search, deps, items } = await world();
    await primeFeedCounts(items, deps);
    search.mockClear();

    const r1 = readCachedReplyChildren('REPLY', p1)?.[0];
    await primeFeedCounts(
      [...items, { name: 'carol', identifier: r1?.identifier, created: 1500 }],
      deps
    );

    expect(search).not.toHaveBeenCalled();
    expect(readCachedReplyChildren('REPLY', r1?.identifier || '')).toHaveLength(
      1
    );
  });

  it('finds a reply Core listed only after the search it was timed before', async () => {
    const { r1, search, deps, items } = await world();
    let clock = 1_000_000;
    const timed = { ...deps, now: () => clock };
    // Signed 50 s before the first search, but not in a block until after it.
    const late = {
      name: 'Tribal',
      identifier: `${REPLY}${await hash(r1)}-late-v1`,
      created: clock - 50_000,
    };
    const base = search.getMockImplementation()!;
    let listed = false;
    search.mockImplementation(async (params: Record<string, string>) => {
      const found = await base(params);
      return listed &&
        params.identifier === REPLY &&
        late.created > Number(params.after)
        ? [late, ...found]
        : found;
    });

    await primeFeedCounts(items, timed);
    expect(readCachedReplyChildren('REPLY', r1)).toHaveLength(1);

    listed = true;
    clock += 60_000;
    await primeFeedCounts(items, timed);

    expect(
      readCachedReplyChildren('REPLY', r1)?.map((row) => row.identifier)
    ).toContain(late.identifier);
  });

  it('leaves a post newer than the last search to its own card', async () => {
    const { deps, items } = await world();
    const brandNew = {
      name: 'z',
      identifier: `${POST}new-v1`,
      created: 12_000,
    };

    await primeFeedCounts([...items, brandNew], deps);

    expect(
      readCachedReplyChildren('REPLY', brandNew.identifier)
    ).toBeUndefined();
  });

  it('leaves posts older than a capped search to their own cards', async () => {
    const { deps } = await world();
    const full = vi.fn(async (params: Record<string, string>) => {
      const top = params.before ? Number(params.before) : 10_000;
      return Array.from({ length: 200 }, (_, index) => ({
        name: `u${top - index}`,
        identifier: `${params.identifier}filler-${top - index}`,
        created: top - index - 1,
      }));
    });
    const recent = {
      name: 'z',
      identifier: `${POST}recent-v1`,
      created: 9_000,
    };
    const old = { name: 'z', identifier: `${POST}old-v1`, created: 10 };

    await primeFeedCounts([recent, old], { ...deps, search: full });

    expect(readCachedReplyChildren('REPLY', recent.identifier)).toEqual([]);
    expect(readCachedReplyChildren('REPLY', old.identifier)).toBeUndefined();
  });

  it('hands each post the SuperLikes found for it, with their metadata', async () => {
    const { p1, p2, search, deps, items } = await world();
    const prefix = await hash('superlike');
    const signature = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);
    const superLike = {
      name: 'bob',
      identifier: `${prefix}${await hash(p1)}r4nd0m00`,
      created: 1400,
      metadata: {
        title: '🔥',
        description: superLikeDescription({
          authorHash: 'x',
          signature,
          postId: p1,
          author: 'alice',
        }),
      },
    };
    search.mockImplementation(async (params: Record<string, string>) =>
      params.identifier === prefix ? [superLike] : []
    );
    const loaded = vi.fn(async () => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', loaded);

    await primeFeedCounts(items, deps);

    const superLikeSearch = search.mock.calls.find(
      ([params]) => params.identifier === prefix
    )?.[0];
    expect(superLikeSearch?.includemetadata).toBe('true');
    // The cards ask Core about the payment, but never search for themselves.
    await loadPostSuperLikes(p1, 'alice', hash);
    await loadPostSuperLikes(p2, 'bob', hash);
    expect(
      loaded.mock.calls.filter(([url]) =>
        String(url).includes('/arbitrary/resources/search')
      )
    ).toEqual([]);
    expect(
      loaded.mock.calls.some(([url]) => String(url).includes(signature))
    ).toBe(true);
    vi.unstubAllGlobals();
  });

  it('drops a repost its author took back', async () => {
    const { p2, search, deps, items } = await world();
    const repostHash = await hash(p2);
    search.mockImplementation(async (params: Record<string, string>) =>
      params.identifier === REPOST
        ? [
            // erin's newest version of her repost is the deletion.
            {
              name: 'erin',
              identifier: `${REPOST}${repostHash}-v1`,
              created: 2100,
              updated: 2300,
              size: 32,
            },
            {
              name: 'erin',
              identifier: `${REPOST}${repostHash}-v1`,
              created: 2100,
              size: 700,
            },
            {
              name: 'frank',
              identifier: `${REPOST}${repostHash}-v1`,
              created: 2200,
              size: 700,
            },
          ]
        : []
    );

    await primeFeedCounts(items, deps);

    const reposts = (await searchQdnResources(lists, {
      service: 'DOCUMENT',
      identifier: `${REPOST}${repostHash}-`,
      prefix: true,
      limit: 0,
      mode: 'LATEST',
    })) as FeedCountRow[];
    expect(reposts.map((row) => row.name)).toEqual(['frank']);
  });

  it('pages past rows that share a millisecond without losing any', async () => {
    const { deps } = await world();
    const likeHash = await hash('like');
    const post = { name: 'z', identifier: `${POST}busy-v1`, created: 100 };
    const postHash = await hash(post.identifier);
    // 201 likes; the page edge falls inside the three from millisecond 500.
    const all = Array.from({ length: 201 }, (_, index) => ({
      name: `u${index}`,
      identifier: `${likeHash}${postHash}`,
      created: index < 3 ? 500 : 5_000 - index,
    })).sort((a, b) => b.created - a.created);
    const paged = vi.fn(async (params: Record<string, string>) => {
      if (params.identifier !== likeHash) return [];
      const before = params.before ? Number(params.before) : Infinity;
      return all
        .filter(
          (row) => row.created > Number(params.after) && row.created < before
        )
        .slice(0, 200);
    });

    await primeFeedCounts([post], { ...deps, search: paged });

    const likes = (await searchQdnResources(lists, {
      identifier: `${likeHash}${postHash}`,
      service: 'DOCUMENT',
      limit: 0,
      mode: 'LATEST',
    })) as FeedCountRow[];
    expect(likes).toHaveLength(201);
    expect(lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('lets cards wait for a batch that is still running', async () => {
    const { deps, items } = await world();
    const waiting: Array<() => void> = [];
    const slow = vi.fn(
      () =>
        new Promise<FeedCountRow[]>((resolve) => {
          waiting.push(() => resolve([]));
        })
    );
    const release = () => waiting.splice(0).forEach((resolve) => resolve());

    void primeFeedCounts(items, { ...deps, search: slow });
    let ready = false;
    void feedCountsReady().then(() => {
      ready = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ready).toBe(false);

    release();
    await feedCountsReady();
    expect(ready).toBe(true);
  });

  it('stops making cards wait when a batch hangs', async () => {
    vi.useFakeTimers();
    const { deps, items } = await world();
    void primeFeedCounts(items, {
      ...deps,
      search: () => new Promise<FeedCountRow[]>(() => {}),
    });

    let ready = false;
    void feedCountsReady(1000).then(() => {
      ready = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(ready).toBe(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(ready).toBe(true);
  });

  it('lets waiting cards go a few at a time', async () => {
    vi.useFakeTimers();
    let done = 0;
    for (let index = 0; index < 10; index += 1) {
      void takeTurn().then(() => {
        done += 1;
      });
    }

    await vi.advanceTimersToNextTimerAsync();
    expect(done).toBe(4);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toBe(8);
    await vi.advanceTimersToNextTimerAsync();
    expect(done).toBe(10);
  });

  const likesOf = async (like: string, post: string) =>
    (await searchQdnResources(lists, {
      identifier: `${like}${await hash(post)}`,
      service: 'DOCUMENT',
      limit: 0,
      mode: 'LATEST',
    })) as FeedCountRow[];

  it('answers a private group post’s likes, leaving its replies to its card', async () => {
    const { like, search, deps } = await world();
    const groupPost = 'APP-GROUP-7-g1-v1';
    const base = search.getMockImplementation()!;
    search.mockImplementation(async (params: Record<string, string>) =>
      params.identifier === like
        ? [
            {
              name: 'frank',
              identifier: `${like}${await hash(groupPost)}`,
              created: 3100,
            },
          ]
        : base(params)
    );

    await primeFeedCounts(
      [{ name: 'gina', identifier: groupPost, created: 3000 }],
      {
        ...deps,
        groupPrefixes: [null, 'APP-GROUP-7-'],
      }
    );

    expect((await likesOf(like, groupPost)).map((row) => row.name)).toEqual([
      'frank',
    ]);
    expect(lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
    // Its replies are private ones, which the batch doesn't search.
    expect(readCachedReplyChildren('REPLY', groupPost)).toBeUndefined();
  });

  it('answers the original of a repost the batch covered, once its card reads it', async () => {
    const { like, p1, deps } = await world();
    // Only p2 is on the feed; p1 is newer than the oldest searched time.
    await primeFeedCounts(
      [{ name: 'bob', identifier: `${POST}p0-v1`, created: 900 }],
      deps
    );

    await primeFeedCountsForPost(p1, 1000);

    expect((await likesOf(like, p1)).map((row) => row.name)).toEqual(['alice']);
    expect(readCachedReplyChildren('REPLY', p1)).toHaveLength(1);
    expect(lists.fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('leaves an original older than the searched time to its card', async () => {
    const { like, p1, deps, items } = await world();
    await primeFeedCounts([items[1]], deps);

    await primeFeedCountsForPost(p1, 1000);

    await likesOf(like, p1);
    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
    expect(readCachedReplyChildren('REPLY', p1)).toBeUndefined();
  });

  it('stores nothing from a batch that was running when the feed was dropped', async () => {
    const { like, p1, search, deps, items } = await world();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const base = search.getMockImplementation()!;
    search.mockImplementation(async (params: Record<string, string>) => {
      await held;
      return base(params);
    });
    const running = primeFeedCounts(items, deps);
    await vi.waitFor(() => expect(search).toHaveBeenCalled());

    const deleteList = vi.fn();
    dropHomeFeedList({ deleteList });
    expect(deleteList).toHaveBeenCalledWith('LIST_POSTS_FEED');
    release();
    await running;

    expect(readCachedReplyChildren('REPLY', p1)).toBeUndefined();
    await primeFeedCountsForPost(p1, 1000);
    await likesOf(like, p1);
    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);

    // The next batch searches its posts afresh.
    search.mockImplementation(base);
    search.mockClear();
    await primeFeedCounts(items, deps);
    expect(search).toHaveBeenCalledTimes(5);
    for (const [params] of search.mock.calls) {
      expect(params.after).toBe('999');
      expect(params.before).toBeUndefined();
    }
  });
});
