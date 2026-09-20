import { describe, expect, it } from 'vitest';
import {
  buildHubRatingPollName,
  computeHubRating,
  findHubRatingOptionIndex,
  hubRatingPollOptions,
} from '../../utils/hubAppRating';

describe('hubAppRating', () => {
  it('uses the Hub poll name and option list', () => {
    expect(buildHubRatingPollName('APP', 'Q-Tube')).toBe(
      'app-library-APP-rating-Q-Tube'
    );
    expect(hubRatingPollOptions(4)).toEqual(['1, 2, 3, 4, 5, initialValue-4']);
    expect(
      findHubRatingOptionIndex(
        [{ optionName: '1' }, { optionName: '2' }, { optionName: '3' }],
        3
      )
    ).toBe(2);
  });

  it('averages Hub votes the same way Hub does', () => {
    expect(
      computeHubRating({
        totalVotes: 2,
        voteCounts: [
          { optionName: '5', voteCount: 1 },
          { optionName: '3', voteCount: 1 },
          { optionName: 'initialValue-4', voteCount: 1 },
        ],
      })
    ).toEqual({ average: 4, count: 2 });
  });

  it('counts the initial Hub rating when six options exist', () => {
    expect(
      computeHubRating({
        totalVotes: 1,
        voteCounts: [
          { optionName: '1', voteCount: 0 },
          { optionName: '2', voteCount: 0 },
          { optionName: '3', voteCount: 0 },
          { optionName: '4', voteCount: 0 },
          { optionName: '5', voteCount: 0 },
          { optionName: 'initialValue-5', voteCount: 1 },
        ],
      })
    ).toEqual({ average: 5, count: 2 });
  });
});
