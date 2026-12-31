import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTITY_POST, ENTITY_REPLY } from '../../constants/qdn';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import {
  applyOptimisticLikedPosts,
  buildUserLikeSearchUrl,
  likeHashSuffix,
  loadLikedPostRefs,
  matchLikedPosts,
  resetLikedPostCatalog,
} from '../../utils/likedPosts';

const LIKE = 'likehashlikeha';
const POST_HASH = 'posthashpostha';
const REPLY_HASH = 'replyhashrepl1';

function json(data: unknown) {
  return { ok: true, json: async () => data };
}

function operations() {
  return {
    hashString: vi.fn(async (value: string) => {
      if (value === 'like') return LIKE;
      if (value === 'post-1') return POST_HASH;
      if (value === 'reply-1') return REPLY_HASH;
      if (value === 'post-2') return 'posthashposth2';
      return `hash-${value}`;
    }),
    buildSearchPrefix: vi.fn(async (entityType: string) => {
      if (entityType === ENTITY_POST) return 'post-prefix';
      if (entityType === ENTITY_REPLY) return 'reply-prefix';
      return '';
    }),
  };
}

describe('likedPosts', () => {
  beforeEach(() => {
    resetLikedPostCatalog();
    resetQdnResourceCaches();
  });

  it('builds a full like search for one name', () => {
    const url = buildUserLikeSearchUrl(LIKE, 'alice');
    expect(url).toContain(`identifier=${LIKE}`);
    expect(url).toContain('name=alice');
    expect(url).toContain('exactmatchnames=true');
    expect(url).toContain('prefix=true');
    expect(url).toContain('limit=0');
    expect(url).toContain('mode=ALL');
    expect(url).toContain('reverse=true');
  });

  it('keeps a suffix only when it is the same length as the like hash', () => {
    expect(likeHashSuffix(`${LIKE}${POST_HASH}`, LIKE)).toBe(POST_HASH);
    expect(likeHashSuffix(`${LIKE}short`, LIKE)).toBeNull();
    expect(likeHashSuffix(`other${POST_HASH}`, LIKE)).toBeNull();
  });

  it('matches liked posts and replies, newest first', () => {
    const catalog = new Map([
      [POST_HASH, { name: 'bob', identifier: 'post-1' }],
      [REPLY_HASH, { name: 'cara', identifier: 'reply-1' }],
    ]);
    const posts = matchLikedPosts(
      [
        {
          name: 'alice',
          identifier: `${LIKE}${POST_HASH}`,
          created: 10,
        },
        {
          name: 'alice',
          identifier: `${LIKE}${REPLY_HASH}`,
          updated: 30,
        },
        {
          name: 'alice',
          identifier: `${LIKE}${'posthashposth2'}`,
          created: 99,
        },
        {
          name: 'someone',
          identifier: `${LIKE}${POST_HASH}`,
          created: 100,
        },
      ],
      LIKE,
      catalog,
      'alice'
    );

    expect(posts).toEqual([
      { name: 'cara', identifier: 'reply-1', likedAt: 30 },
      { name: 'bob', identifier: 'post-1', likedAt: 10 },
    ]);
  });

  it('drops a post when a newer unlike removed the like', () => {
    const catalog = new Map([[POST_HASH, { name: 'bob', identifier: 'post-1' }]]);
    const posts = matchLikedPosts(
      [
        { name: 'alice', identifier: `${LIKE}${POST_HASH}`, created: 10 },
        {
          name: 'alice',
          identifier: `${LIKE}${POST_HASH}`,
          updated: 40,
          size: 32,
        },
      ],
      LIKE,
      catalog,
      'alice'
    );
    expect(posts).toEqual([]);
  });

  it('keeps the newer like when the same post was published twice', () => {
    const catalog = new Map([[POST_HASH, { name: 'bob', identifier: 'post-1' }]]);
    const posts = matchLikedPosts(
      [
        { name: 'alice', identifier: `${LIKE}${POST_HASH}`, created: 10 },
        { name: 'alice', identifier: `${LIKE}${POST_HASH}`, updated: 40 },
      ],
      LIKE,
      catalog,
      'alice'
    );
    expect(posts).toEqual([
      { name: 'bob', identifier: 'post-1', likedAt: 40 },
    ]);
  });

  it('adds and removes optimistic likes for that profile', () => {
    const catalog = new Map([
      ['post-1', { name: 'bob', identifier: 'post-1' }],
      ['post-2', { name: 'cara', identifier: 'post-2' }],
    ]);
    const posts = applyOptimisticLikedPosts(
      [{ name: 'bob', identifier: 'post-1', likedAt: 10 }],
      'alice',
      [
        { postId: 'post-1', userName: 'alice', liked: false },
        { postId: 'post-2', userName: 'alice', liked: true },
        { postId: 'post-2', userName: 'bob', liked: true },
      ],
      catalog
    );
    expect(posts.map((post) => post.identifier)).toEqual(['post-2']);
  });

  it('resolves a profile likes search without scanning when there are no likes', async () => {
    const fetcher = vi.fn(async () => json([]));
    const posts = await loadLikedPostRefs({
      userName: 'alice',
      identifierOperations: operations(),
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(posts).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain('name=alice');
    expect(String(fetcher.mock.calls[0][0])).not.toContain('post-prefix');
  });

  it('loads liked posts from the hash catalog and reuses it', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('name=alice')) {
        return json([
          {
            name: 'alice',
            identifier: `${LIKE}${REPLY_HASH}`,
            created: 12,
          },
          {
            name: 'alice',
            identifier: `${LIKE}${POST_HASH}`,
            created: 4,
          },
        ]);
      }
      if (url.includes('identifier=post-prefix')) {
        return json([{ name: 'bob', identifier: 'post-1' }]);
      }
      if (url.includes('identifier=reply-prefix')) {
        return json([{ name: 'cara', identifier: 'reply-1' }]);
      }
      return json([]);
    });
    const ops = operations();
    const first = await loadLikedPostRefs({
      userName: 'alice',
      identifierOperations: ops,
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(first.map((post) => post.identifier)).toEqual(['reply-1', 'post-1']);

    fetcher.mockClear();
    const second = await loadLikedPostRefs({
      userName: 'alice',
      identifierOperations: ops,
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(second.map((post) => post.identifier)).toEqual(['reply-1', 'post-1']);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain('name=alice');
  });
});
