import type { QortalPublishedService } from './qortalAppLinks';

declare const qortalRequest: (params: {
  action: string;
  pollName?: string;
  pollDescription?: string;
  pollOptions?: string[];
  pollOwnerAddress?: string;
  optionIndex?: number;
}) => Promise<unknown>;

export interface HubRatingVoteCount {
  optionName: string;
  voteCount: number;
}

export interface HubPollVotes {
  voteCounts?: HubRatingVoteCount[];
  totalVotes?: number;
}

export interface HubPollInfo {
  pollName?: string;
  pollOptions?: Array<{ optionName?: string } | string>;
}

export interface HubAppRating {
  average: number;
  count: number;
  pollExists: boolean;
  poll: HubPollInfo | null;
}

const ratingCache = new Map<string, { at: number; rating: HubAppRating }>();
const ratingInflight = new Map<string, Promise<HubAppRating>>();
const PREVIEW_TTL_MS = 60 * 1000;

export function buildHubRatingPollName(
  service: QortalPublishedService,
  name: string
): string {
  return `app-library-${service}-rating-${name}`;
}

export function hubRatingPollOptions(initialValue: number): string[] {
  return [`1, 2, 3, 4, 5, initialValue-${initialValue}`];
}

export function findHubRatingOptionIndex(
  pollOptions: Array<{ optionName?: string } | string> | undefined,
  rating: number
): number {
  if (!pollOptions) return -1;
  return pollOptions.findIndex((option) => {
    const optionName = typeof option === 'string' ? option : option.optionName;
    return Number(optionName) === rating;
  });
}

export function computeHubRating(votes: HubPollVotes | null | undefined): {
  average: number;
  count: number;
} {
  const voteCount = votes?.voteCounts || [];
  const ratingVotes = voteCount.filter(
    (vote) => !String(vote.optionName || '').startsWith('initialValue-')
  );
  const initialValueVote = voteCount.find((vote) =>
    String(vote.optionName || '').startsWith('initialValue-')
  );
  if (initialValueVote) {
    const initialRating = parseInt(
      String(initialValueVote.optionName).split('-')[1],
      10
    );
    if (!Number.isNaN(initialRating)) {
      ratingVotes.push({
        optionName: String(initialRating),
        voteCount: 1,
      });
    }
  }

  let totalScore = 0;
  let weightedVotes = 0;
  for (const vote of ratingVotes) {
    const rating = parseInt(String(vote.optionName), 10);
    if (Number.isNaN(rating)) continue;
    totalScore += rating * (vote.voteCount || 0);
    weightedVotes += vote.voteCount || 0;
  }

  return {
    average: weightedVotes > 0 ? totalScore / weightedVotes : 0,
    count: (votes?.totalVotes ?? 0) + (voteCount.length === 6 ? 1 : 0),
  };
}

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return response.json();
}

function emptyRating(): HubAppRating {
  return { average: 0, count: 0, pollExists: false, poll: null };
}

export async function fetchHubAppRating(
  service: QortalPublishedService,
  name: string,
  force = false
): Promise<HubAppRating> {
  const cacheKey = `${service}:${name}`.toLowerCase();
  const cached = ratingCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < PREVIEW_TTL_MS) {
    return cached.rating;
  }
  if (!force && ratingInflight.has(cacheKey)) {
    return ratingInflight.get(cacheKey) || emptyRating();
  }

  const request = (async () => {
    try {
      const pollName = buildHubRatingPollName(service, name);
      const encoded = encodeURIComponent(pollName);
      const poll = (await readJson(`/polls/${encoded}`)) as HubPollInfo & {
        message?: string;
      };
      if (poll?.message?.includes('POLL_NO_EXISTS') || !poll?.pollName) {
        const rating = emptyRating();
        ratingCache.set(cacheKey, { at: Date.now(), rating });
        return rating;
      }
      const votes = (await readJson(`/polls/votes/${encoded}`)) as HubPollVotes;
      const computed = computeHubRating(votes);
      const rating: HubAppRating = {
        ...computed,
        pollExists: true,
        poll,
      };
      ratingCache.set(cacheKey, { at: Date.now(), rating });
      return rating;
    } catch {
      const rating = cached?.rating || emptyRating();
      return rating;
    } finally {
      ratingInflight.delete(cacheKey);
    }
  })();

  ratingInflight.set(cacheKey, request);
  return request;
}

export function rememberOptimisticHubRating(
  service: QortalPublishedService,
  name: string,
  rating: HubAppRating
) {
  ratingCache.set(`${service}:${name}`.toLowerCase(), {
    at: Date.now(),
    rating,
  });
}

export async function rateHubAppOrWebsite({
  service,
  name,
  rating,
  ownerAddress,
  poll,
  pollExists,
}: {
  service: QortalPublishedService;
  name: string;
  rating: number;
  ownerAddress: string;
  poll: HubPollInfo | null;
  pollExists: boolean;
}): Promise<void> {
  const pollName = buildHubRatingPollName(service, name);
  if (!pollExists) {
    await qortalRequest({
      action: 'CREATE_POLL',
      pollName,
      pollDescription: `Rating for ${service} ${name}`,
      pollOptions: hubRatingPollOptions(rating),
      pollOwnerAddress: ownerAddress,
    });
    return;
  }

  const optionIndex = findHubRatingOptionIndex(poll?.pollOptions, rating);
  if (optionIndex < 0) {
    throw new Error('Cannot find rating option');
  }
  await qortalRequest({
    action: 'VOTE_ON_POLL',
    pollName,
    optionIndex,
  });
}

export function resetHubAppRatingCache() {
  ratingCache.clear();
  ratingInflight.clear();
}
