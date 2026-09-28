import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => JSON.stringify(value),
}));

import {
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
});
