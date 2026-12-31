import { describe, expect, it } from 'vitest';
import {
  buildHomeFeedSecondarySources,
  chunkFollowedNames,
  HOME_FEED_NAME_CHUNK,
} from '../../utils/homeFeedSources';
import { replyNotificationSearch } from '../../utils/notificationQueries';

const base = {
  postPrefix: 'post-prefix',
  replyPrefix: 'reply-prefix',
  repostPrefix: 'repost-prefix',
  followingNames: ['alice', 'bob'],
};

describe('home feed sources', () => {
  it('asks Following for posts from people you follow', () => {
    const sources = buildHomeFeedSecondarySources({
      ...base,
      feed: 'following',
    });
    const posts = sources.filter(
      (source) => source.params.identifier === 'post-prefix'
    );
    expect(posts).toHaveLength(1);
    expect(posts[0]?.params).toMatchObject({
      names: ['alice', 'bob'],
      exactMatchNames: true,
      prefix: true,
      mode: 'ALL',
    });
  });

  it('leaves Everything posts on the primary list', () => {
    const sources = buildHomeFeedSecondarySources({
      ...base,
      feed: 'all',
    });
    expect(
      sources.some((source) => source.params.identifier === 'post-prefix')
    ).toBe(false);
    expect(
      sources.filter((source) => source.params.identifier === 'reply-prefix')
    ).toHaveLength(1);
  });

  it('includes replies to you from anyone, the same search as notifications', () => {
    const sources = buildHomeFeedSecondarySources({
      ...base,
      feed: 'all',
      repliesToNameHash: 'HASH',
    });
    const replyToYou = sources.find((source) => source.params.description);
    expect(replyToYou?.params).toEqual(
      replyNotificationSearch('reply-prefix', 'HASH')
    );
    expect(replyToYou?.params).not.toHaveProperty('names');
  });

  it('splits a long follow list so the search URL is not rejected', () => {
    const names = Array.from({ length: HOME_FEED_NAME_CHUNK + 1 }, (_, i) => {
      return `name-${i}`;
    });
    const sources = buildHomeFeedSecondarySources({
      ...base,
      feed: 'following',
      followingNames: names,
    });
    const posts = sources.filter(
      (source) => source.params.identifier === 'post-prefix'
    );
    expect(posts.map((source) => source.params.names?.length)).toEqual([
      HOME_FEED_NAME_CHUNK,
      1,
    ]);
    expect(new Set(sources.map((source) => source.priority)).size).toBe(
      sources.length
    );
  });

  it('drops blank and repeated names before chunking', () => {
    expect(chunkFollowedNames([' alice ', '', 'alice', 'bob'], 2)).toEqual([
      ['alice', 'bob'],
    ]);
  });

  it('reads every member\'s posts in a private group, and only the owner\'s in a subscription', () => {
    const sources = buildHomeFeedSecondarySources({
      ...base,
      feed: 'all',
      groupSources: [
        { prefix: 'group-1-' },
        { prefix: 'group-2-', names: ['Alice'] },
      ],
    });
    const open = sources.find((source) => source.params.identifier === 'group-1-');
    const owned = sources.find((source) => source.params.identifier === 'group-2-');
    expect(open?.params).toMatchObject({ prefix: true, reverse: true });
    expect(open?.params).not.toHaveProperty('names');
    expect(owned?.params).toMatchObject({
      names: ['Alice'],
      exactMatchNames: true,
      prefix: true,
    });
  });
});
