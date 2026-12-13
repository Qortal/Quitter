import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => JSON.stringify(value),
}));

const search = vi.hoisted(() => vi.fn());
vi.mock('../../utils/qdnResourceSearch', () => ({
  searchQdnResources: search,
  invalidateQdnSearchesForIdentifier: vi.fn(),
}));

import {
  loadSubscreenRating,
  subscreenRatingIdentifier,
  subscreenTitleHash,
  summarizeSubscreenRatings,
} from '../../utils/subscreenRating';

const ref = {
  service: 'DOCUMENT',
  name: 'Simon James',
  identifier: 'qtube_vid_bugonia-2025_yNyTSj_metadata',
};

describe('subscreen ratings', () => {
  it('hashes a title the same way Subscreen does', () => {
    expect(subscreenTitleHash(ref.service, ref.name, ref.identifier)).toBe(
      'ddb3e3e1af3bb53e'
    );
    expect(subscreenRatingIdentifier(ref)).toBe(
      'subscreen_rating_ddb3e3e1af3bb53e'
    );
  });

  it('averages one score per publisher and keeps the newest hit', () => {
    const summary = summarizeSubscreenRatings(
      [
        {
          name: 'Simon James',
          identifier: 'subscreen_rating_ddb3e3e1af3bb53e',
          metadata: {
            description:
              'title:Simon James:qtube_vid_bugonia-2025_yNyTSj_metadata score:8',
          },
        },
        {
          name: 'Simon James',
          identifier: 'subscreen_rating_ddb3e3e1af3bb53e',
          metadata: { description: 'score:4' },
        },
        {
          name: 'Ada',
          identifier: 'subscreen_rating_ddb3e3e1af3bb53e',
          title: 'Rating 10/10',
        },
        {
          name: 'Other title',
          identifier: 'subscreen_rating_somethingelse',
          metadata: { description: 'score:1' },
        },
      ],
      'subscreen_rating_ddb3e3e1af3bb53e',
      'simon james'
    );

    expect(summary.count).toBe(2);
    expect(summary.average).toBe(9);
    expect(summary.userScore).toBe(8);
  });

  it('reads the score after the title, not a "score:" inside it', () => {
    const summary = summarizeSubscreenRatings(
      [
        {
          name: 'Ada',
          identifier: 'subscreen_rating_ddb3e3e1af3bb53e',
          metadata: { description: 'title:score:2:film score:9' },
        },
      ],
      'subscreen_rating_ddb3e3e1af3bb53e'
    );
    expect(summary).toMatchObject({ count: 1, average: 9 });
  });

  it('leaves out a rating its rater withdrew', () => {
    const id = 'subscreen_rating_ddb3e3e1af3bb53e';
    const summary = summarizeSubscreenRatings(
      [
        {
          name: 'Ada',
          identifier: id,
          metadata: { description: 'title:A:b score:0' },
        },
        { name: 'Ada', identifier: id, metadata: { description: 'score:7' } },
        {
          name: 'Bo',
          identifier: id,
          metadata: { description: 'title:A:b score:6 cleared' },
        },
        {
          name: 'Cy',
          identifier: id,
          metadata: { description: 'title:A:b score:5' },
        },
      ],
      id,
      'ada'
    );
    expect(summary).toEqual({ count: 1, average: 5, userScore: undefined });
  });

  it('counts every rater, past the first page of 100', async () => {
    const id = subscreenRatingIdentifier(ref);
    const rater = (index: number) => ({
      name: `Rater ${index}`,
      identifier: id,
      metadata: { description: 'score:8' },
    });
    search.mockImplementation(async (_lists, params: { offset?: number }) =>
      params.offset
        ? [rater(100), rater(101)]
        : Array.from({ length: 100 }, (_, i) => rater(i))
    );
    const summary = await loadSubscreenRating({} as never, ref);
    expect(summary).toMatchObject({ count: 102, average: 8 });
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1][1]).toMatchObject({ offset: 100, limit: 100 });
  });
});
