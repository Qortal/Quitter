import { describe, it, expect, vi } from 'vitest';
import {
  HASHTAG_TREND_PAGE_SIZE,
  buildHashtagSearchUrl,
  countHashtagsFromResources,
  extractHashtagsFromText,
  fetchHashtagResourcesPaged,
  formatMentionCount,
  suggestHashtags,
} from '../../utils/hashtagTrends';

describe('extractHashtagsFromText', () => {
  it('reads wrapped and raw hashtags, including when they are not first', () => {
    expect(extractHashtagsFromText('~@abc~,~#Hidden~,~#torq~')).toEqual([
      '#hidden',
      '#torq',
    ]);
    expect(extractHashtagsFromText('#Qortal and #torq')).toEqual([
      '#qortal',
      '#torq',
    ]);
  });
});

describe('countHashtagsFromResources', () => {
  it('counts each hashtag once per post and sorts by mentions', () => {
    const resources = [
      { metadata: { description: '~#Qortal~,~@abc~' } },
      { metadata: { description: '~#qortal~,~#torq~' } },
      { description: '~@name~,~#torq~' },
      { metadata: { description: '~#torq~,~#torq~' } },
      { metadata: { description: '~#once~' } },
      { metadata: { description: 'no tags' } },
      { metadata: {} },
    ];

    expect(countHashtagsFromResources(resources)).toEqual([
      { topic: '#torq', posts: 3 },
      { topic: '#qortal', posts: 2 },
    ]);
    expect(countHashtagsFromResources(resources).some((trend) => trend.topic === '#once')).toBe(
      false
    );
  });

  it('returns an empty list when nothing is tagged', () => {
    expect(countHashtagsFromResources([])).toEqual([]);
    expect(countHashtagsFromResources([{ metadata: {} }])).toEqual([]);
  });
});

describe('suggestHashtags', () => {
  const trends = [
    { topic: '#news', posts: 8 },
    { topic: '#newswire', posts: 4 },
    { topic: '#qortal', posts: 20 },
    { topic: '#torq', posts: 2 },
  ];

  it('puts an exact tag ahead of a longer one, then ranks by mentions', () => {
    expect(suggestHashtags(trends, 'news').map((trend) => trend.topic)).toEqual([
      '#news',
      '#newswire',
    ]);
    expect(suggestHashtags(trends, '#Qor').map((trend) => trend.topic)).toEqual([
      '#qortal',
    ]);
  });

  it('offers the most mentioned tags when the query is only a hash', () => {
    expect(suggestHashtags(trends, '#').map((trend) => trend.topic)).toEqual([
      '#qortal',
      '#news',
      '#newswire',
      '#torq',
    ]);
  });
});

describe('formatMentionCount', () => {
  it('uses singular and plural mention copy', () => {
    expect(formatMentionCount(1)).toBe('1 mention');
    expect(formatMentionCount(12)).toBe('12 mentions');
  });
});

describe('buildHashtagSearchUrl', () => {
  it('anchors the description for posts but not for Revs', () => {
    const post = new URLSearchParams(
      buildHashtagSearchUrl('post-prefix', 0).split('?')[1]
    );
    const rev = new URLSearchParams(
      buildHashtagSearchUrl(
        { identifier: 'rev-prefix', tagsAnywhere: true },
        100
      ).split('?')[1]
    );
    expect(post.get('prefix')).toBe('true');
    expect(rev.get('prefix')).toBe('false');
    expect(rev.get('identifier')).toBe('rev-prefix');
    expect(rev.get('description')).toBe('~#');
    expect(rev.get('offset')).toBe('100');
  });

  it('counts #tags a Rev carries after its own fields', () => {
    expect(
      extractHashtagsFromText('rv1;i;6000,~@h_bob~,~#sunset~,~#beach~')
    ).toEqual(['#sunset', '#beach']);
  });
});

describe('fetchHashtagResourcesPaged', () => {
  it('pages through a prefix until a short page and reports each batch', async () => {
    const fullPage = Array.from({ length: HASHTAG_TREND_PAGE_SIZE }, (_, i) => ({
      name: 'alice',
      identifier: `POST_${i}`,
      metadata: { description: '~#qortal~' },
    }));
    const shortPage = [
      {
        name: 'bob',
        identifier: 'POST_old',
        metadata: { description: '~#torq~' },
      },
    ];
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => fullPage,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => shortPage,
      });

    const batches: number[] = [];
    const resources = await fetchHashtagResourcesPaged(
      ['post-prefix'],
      (batch) => batches.push(batch.length),
      fetcher as unknown as typeof fetch
    );

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenNthCalledWith(
      1,
      buildHashtagSearchUrl('post-prefix', 0)
    );
    expect(fetcher).toHaveBeenNthCalledWith(
      2,
      buildHashtagSearchUrl('post-prefix', HASHTAG_TREND_PAGE_SIZE)
    );
    expect(resources).toHaveLength(HASHTAG_TREND_PAGE_SIZE + 1);
    expect(batches[0]).toBe(HASHTAG_TREND_PAGE_SIZE);
    expect(batches.at(-1)).toBe(HASHTAG_TREND_PAGE_SIZE + 1);
  });
});
