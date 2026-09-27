import { describe, expect, it, beforeEach } from 'vitest';
import {
  keepLoadedFeedPosts,
  rememberFeedQuery,
  resetLoadedFeedQueries,
  shouldSkipLoadedFeedRefetch,
} from '../../utils/keepLoadedFeedPosts';

const query = '{"identifier":"posts"}';

describe('keepLoadedFeedPosts', () => {
  beforeEach(() => {
    resetLoadedFeedQueries();
  });

  it('keeps posts already loaded below the latest page', () => {
    const loaded = keepLoadedFeedPosts(
      [
        { service: 'DOCUMENT', name: 'ann', identifier: 'new', created: 30 },
        { service: 'DOCUMENT', name: 'bob', identifier: 'mid', created: 20 },
      ],
      [
        { service: 'DOCUMENT', name: 'bob', identifier: 'mid', created: 20 },
        { service: 'DOCUMENT', name: 'cara', identifier: 'old', created: 10 },
      ],
      'LIST_POSTS_FEED',
      query
    );

    expect(loaded.map((post) => post.identifier)).toEqual([
      'new',
      'mid',
      'old',
    ]);
  });

  it('drops a post from the latest page that is no longer published', () => {
    const loaded = keepLoadedFeedPosts(
      [
        { service: 'DOCUMENT', name: 'ann', identifier: 'kept', created: 30 },
        { service: 'DOCUMENT', name: 'dee', identifier: 'tail', created: 20 },
      ],
      [
        { service: 'DOCUMENT', name: 'ann', identifier: 'kept', created: 30 },
        {
          service: 'DOCUMENT',
          name: 'bob',
          identifier: 'removed',
          created: 25,
        },
        { service: 'DOCUMENT', name: 'cara', identifier: 'old', created: 10 },
      ],
      'LIST_POSTS_FEED',
      query
    );

    expect(loaded.map((post) => post.identifier)).toEqual([
      'kept',
      'tail',
      'old',
    ]);
  });

  it('keeps the current posts when a refresh comes back empty', () => {
    const previous = [
      { service: 'DOCUMENT', name: 'ann', identifier: 'post-1', created: 10 },
    ];
    keepLoadedFeedPosts(previous, [], 'LIST_POSTS_FEED', query);

    const loaded = keepLoadedFeedPosts([], previous, 'LIST_POSTS_FEED', query);

    expect(loaded).toEqual(previous);
  });

  it('replaces the list when the search changes', () => {
    keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'tag-a', created: 10 }],
      [],
      'search-hashtag',
      '{"identifier":"tag-a"}'
    );

    const loaded = keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'bob', identifier: 'tag-b', created: 12 }],
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'tag-a', created: 10 }],
      'search-hashtag',
      '{"identifier":"tag-b"}'
    );

    expect(loaded.map((post) => post.identifier)).toEqual(['tag-b']);
  });

  it('keeps a post newer than a stale page', () => {
    const loaded = keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'page', created: 20 }],
      [
        { service: 'DOCUMENT', name: 'zoe', identifier: 'fresh', created: 40 },
        { service: 'DOCUMENT', name: 'ann', identifier: 'page', created: 20 },
        { service: 'DOCUMENT', name: 'cara', identifier: 'old', created: 5 },
      ],
      'LIST_POSTS_FEED',
      query
    );

    expect(loaded.map((post) => post.identifier)).toEqual([
      'fresh',
      'page',
      'old',
    ]);
  });

  it('drops a newer post when the refresh is trusted', () => {
    const loaded = keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'page', created: 20 }],
      [
        { service: 'DOCUMENT', name: 'zoe', identifier: 'fresh', created: 40 },
        { service: 'DOCUMENT', name: 'ann', identifier: 'page', created: 20 },
      ],
      'LIST_POSTS_FEED',
      query,
      false
    );

    expect(loaded.map((post) => post.identifier)).toEqual(['page']);
  });

  it('treats the same search with a different key order as the same list', () => {
    keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'post-1', created: 30 }],
      [],
      'LIST_POSTS_FEED',
      '{"service":"DOCUMENT","identifier":"posts"}'
    );

    const loaded = keepLoadedFeedPosts(
      [{ service: 'DOCUMENT', name: 'bob', identifier: 'post-2', created: 10 }],
      [{ service: 'DOCUMENT', name: 'ann', identifier: 'post-1', created: 30 }],
      'LIST_POSTS_FEED',
      '{"identifier":"posts","service":"DOCUMENT"}'
    );

    expect(loaded.map((post) => post.identifier)).toEqual(['post-1', 'post-2']);
  });

  it('skips another fetch of the query already on screen', () => {
    expect(shouldSkipLoadedFeedRefetch('LIST_POSTS_FEED', query, 4)).toBe(
      false
    );
    rememberFeedQuery(
      'LIST_POSTS_FEED',
      '{"service":"DOCUMENT","identifier":"posts"}'
    );
    expect(
      shouldSkipLoadedFeedRefetch(
        'LIST_POSTS_FEED',
        '{"identifier":"posts","service":"DOCUMENT"}',
        4
      )
    ).toBe(true);
    expect(shouldSkipLoadedFeedRefetch('LIST_POSTS_FEED', query, 0)).toBe(
      false
    );
    expect(
      shouldSkipLoadedFeedRefetch(
        'LIST_POSTS_FEED',
        '{"identifier":"other"}',
        4
      )
    ).toBe(false);
  });
});
