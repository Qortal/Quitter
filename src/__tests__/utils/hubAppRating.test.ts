import { describe, expect, it, vi } from 'vitest';
import {
  buildHubRatingPollName,
  chooseHubRatingName,
  computeHubRating,
  fetchHubAppRating,
  findHubRatingOptionIndex,
  hubRatingPollOptions,
  rateHubAppOrWebsite,
  resetHubAppRatingCache,
  viewerHasHubRating,
  viewerOwnsHubRatingPoll,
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

  it('uses the registered spelling so Torq and torq share one poll', () => {
    expect(chooseHubRatingName('torq', 'Torq', true, true)).toBe('Torq');
    expect(chooseHubRatingName('torq', 'Torq', false, true)).toBe('torq');
    expect(chooseHubRatingName('torq', 'Torq', false, false)).toBe('Torq');
    expect(chooseHubRatingName('Q-Tube', null, false, false)).toBe('Q-Tube');
  });

  it('recognizes a vote from this account by public key or address', () => {
    const votes = [
      { voterPublicKey: 'pk-alice' },
      { voterAddress: 'Qbob' },
    ];
    expect(viewerHasHubRating(votes, 'PK-Alice', null)).toBe(true);
    expect(viewerHasHubRating(votes, null, 'qbob')).toBe(true);
    expect(viewerHasHubRating(votes, 'pk-cara', 'Qcara')).toBe(false);
    expect(
      viewerOwnsHubRatingPoll({ owner: 'Qalice' }, 'qalice')
    ).toBe(true);
    expect(viewerOwnsHubRatingPoll({ owner: 'Qbob' }, 'Qalice')).toBe(false);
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

  it('loads the registered-name poll when the link uses different capitals', async () => {
    resetHubAppRatingCache();
    const qortalRequest = vi.fn();
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequest }
    ).qortalRequest = qortalRequest;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url === '/names/torq') {
          return { ok: true, status: 200, json: async () => ({ name: 'Torq' }) };
        }
        if (url === '/polls/app-library-APP-rating-Torq') {
          return {
            ok: true,
            json: async () => ({
              pollName: 'app-library-APP-rating-Torq',
              pollOptions: [{ optionName: '5' }],
            }),
          };
        }
        if (url === '/polls/votes/app-library-APP-rating-Torq') {
          return {
            ok: true,
            json: async () => ({
              totalVotes: 1,
              voteCounts: [{ optionName: '5', voteCount: 1 }],
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({ message: 'POLL_NO_EXISTS' }) };
      })
    );

    const rating = await fetchHubAppRating('APP', 'torq', true);
    expect(rating).toMatchObject({ average: 5, count: 1, pollExists: true });
    expect(rating.poll?.pollName).toBe('app-library-APP-rating-Torq');

    await rateHubAppOrWebsite({
      service: 'APP',
      name: 'torq',
      rating: 5,
      ownerAddress: 'Qalice',
      poll: rating.poll,
      pollExists: true,
    });
    expect(qortalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VOTE_ON_POLL',
        pollName: 'app-library-APP-rating-Torq',
      })
    );
  });
});
