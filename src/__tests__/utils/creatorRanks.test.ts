import { describe, expect, it, vi } from 'vitest';
import {
  aggregateCreatorRanks,
  buildCreatorSearchUrl,
  buildFollowerSearchUrl,
  collectFollowerCounts,
  countFollowerResources,
  creatorStatLabel,
  followerCountsForNames,
  parentSegment,
  rankCreators,
  sortCreators,
} from '../../utils/creatorRanks';

const LIKE = 'LIKEHASH123456';
const FOLLOW = 'FOLLOWHASH1234';
const POST_A = 'PARENTAAAAAAA1';
const POST_B = 'PARENTBBBBBBB2';

describe('creatorRanks', () => {
  it('asks Core for every current resource under a prefix', () => {
    const url = buildCreatorSearchUrl('abc');
    expect(url).toContain('identifier=abc');
    expect(url).toContain('limit=0');
    expect(url).toContain('prefix=true');
    expect(url).toContain('mode=ALL');
    expect(url).toContain('excludeblocked=true');
    expect(buildCreatorSearchUrl('abc', 100)).toContain('offset=100');
  });

  it('reads the parent hash from a Quitter identifier', () => {
    expect(parentSegment(`app-reply-${POST_A}-uid-v1`)).toBe(POST_A);
    expect(parentSegment('not-an-id')).toBeNull();
  });

  it('counts posts, likes, follows, replies received, and reposts', () => {
    const creators = aggregateCreatorRanks({
      posts: [
        { name: 'alice', identifier: 'post-a' },
        { name: 'alice', identifier: 'post-a2' },
        { name: 'bob', identifier: 'post-b' },
      ],
      replies: [
        { name: 'carol', identifier: `app-reply-${POST_A}-uid-v1` },
        { name: 'dave', identifier: `app-reply-${POST_A}-uid2-v1` },
      ],
      reposts: [{ name: 'erin', identifier: `app-repost-${POST_B}-v1` }],
      likes: [
        { name: 'frank', identifier: `${LIKE}${POST_A}` },
        { name: 'gina', identifier: `${LIKE}${POST_A}` },
        { name: 'hank', identifier: `${LIKE}${POST_B}` },
      ],
      follows: [
        { name: 'ivy', identifier: `${FOLLOW}NAMEALICE12345` },
        { name: 'june', identifier: `${FOLLOW}NAMEBOB1234567` },
        { name: 'june', identifier: `${FOLLOW}NAMEBOB1234567` },
      ],
      postHashes: new Map([
        ['post-a', POST_A],
        ['post-a2', 'PARENTAAAAAAA3'],
        ['post-b', POST_B],
      ]),
      nameHashes: new Map([
        ['alice', 'NAMEALICE12345'],
        ['bob', 'NAMEBOB1234567'],
      ]),
      likePrefix: LIKE,
      followPrefix: FOLLOW,
    });

    const alice = creators.find((creator) => creator.name === 'alice');
    const bob = creators.find((creator) => creator.name === 'bob');
    expect(alice).toMatchObject({
      posts: 2,
      likes: 2,
      follows: 1,
      replies: 2,
      reposts: 0,
    });
    expect(bob).toMatchObject({
      posts: 1,
      likes: 1,
      follows: 2,
      replies: 0,
      reposts: 1,
    });
  });

  it('sorts each ranking and describes the row', () => {
    const creators = [
      {
        name: 'alice',
        posts: 4,
        likes: 1,
        follows: 1,
        replies: 0,
        reposts: 0,
      },
      {
        name: 'bob',
        posts: 1,
        likes: 9,
        follows: 8,
        replies: 3,
        reposts: 2,
      },
    ];

    expect(sortCreators(creators, 'posts').map((creator) => creator.name)).toEqual([
      'alice',
      'bob',
    ]);
    expect(sortCreators(creators, 'likes')[0].name).toBe('bob');
    expect(sortCreators(creators, 'follows')[0].name).toBe('bob');
    expect(sortCreators(creators, 'replies').map((creator) => creator.name)).toEqual([
      'bob',
    ]);
    expect(rankCreators(creators).map((creator) => creator.name)).toEqual([
      'bob',
      'alice',
    ]);
    expect(creatorStatLabel(creators[1])).toBe(
      '8 followers · 1 post · 9 likes · 3 replies · 2 reposts'
    );
  });

  it('counts a republished post once', () => {
    const creators = aggregateCreatorRanks({
      posts: [
        { name: 'alice', identifier: 'post-a' },
        { name: 'alice', identifier: 'post-a' },
      ],
      replies: [],
      reposts: [],
      likes: [],
      follows: [],
      postHashes: new Map(),
      nameHashes: new Map(),
      likePrefix: LIKE,
      followPrefix: FOLLOW,
    });
    expect(creators.find((creator) => creator.name === 'alice')?.posts).toBe(1);
  });

  it('counts a reply to a reply as discussion on the original post', () => {
    const replyId = `app-reply-${POST_A}-uid-v1`;
    const creators = aggregateCreatorRanks({
      posts: [{ name: 'alice', identifier: 'post-a' }],
      replies: [
        { name: 'carol', identifier: replyId },
        { name: 'dave', identifier: 'app-reply-REPLYHASH111111-uid2-v1' },
      ],
      reposts: [],
      likes: [],
      follows: [],
      postHashes: new Map([['post-a', POST_A]]),
      replyHashes: new Map([[replyId, 'REPLYHASH111111']]),
      nameHashes: new Map(),
      likePrefix: LIKE,
      followPrefix: FOLLOW,
    });
    expect(creators.find((creator) => creator.name === 'alice')?.replies).toBe(2);
  });

  it('counts followers from one prefix search of every follow', () => {
    const counts = followerCountsForNames(
      FOLLOW,
      new Map([['alice', 'NAMEALICE12345']]),
      [
        { name: 'ivy', identifier: `${FOLLOW}NAMEALICE12345` },
        { name: 'ivy', identifier: `${FOLLOW}NAMEALICE12345` },
        { name: 'june', identifier: `${FOLLOW}NAMEALICE12345`, size: 80 },
        { name: 'gone', identifier: `${FOLLOW}NAMEALICE12345`, size: 32 },
        { name: 'other', identifier: `${FOLLOW}NAMEBOB1234567` },
      ]
    );
    expect(counts.get('alice')).toBe(2);
  });

  it('counts every follower of a name, including ones outside a recent sample', () => {
    expect(countFollowerResources([
      { name: 'ivy', size: 80 },
      { name: 'ivy', size: 80 },
      { name: 'june', size: 80 },
      { name: 'empty', size: 32 },
    ])).toBe(2);

    const creators = aggregateCreatorRanks({
      posts: [{ name: 'alice', identifier: 'post-a' }],
      replies: [],
      reposts: [],
      likes: [],
      follows: [{ name: 'only-recent', identifier: `${FOLLOW}NAMEALICE12345` }],
      followerCounts: new Map([['alice', 46]]),
      postHashes: new Map([['post-a', POST_A]]),
      nameHashes: new Map([['alice', 'NAMEALICE12345']]),
      likePrefix: LIKE,
      followPrefix: FOLLOW,
    });
    expect(creators.find((creator) => creator.name === 'alice')?.follows).toBe(46);
  });

  it('asks Core for the full follower list of each creator', async () => {
    const searchFollowers = vi.fn(async () => [
      { name: 'one' },
      { name: 'two' },
      { name: 'two' },
    ]);
    const counts = await collectFollowerCounts(
      FOLLOW,
      new Map([['alice', 'NAMEALICE12345']]),
      searchFollowers,
      2
    );
    expect(searchFollowers).toHaveBeenCalledWith(`${FOLLOW}NAMEALICE12345`);
    expect(counts.get('alice')).toBe(2);
    expect(buildFollowerSearchUrl(`${FOLLOW}NAMEALICE12345`)).toContain(
      'limit=0'
    );
    expect(buildFollowerSearchUrl(`${FOLLOW}NAMEALICE12345`)).toContain(
      'prefix=false'
    );
  });
});
