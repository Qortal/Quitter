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

export interface HubPollVote {
  voterPublicKey?: string | string[] | number[];
  voterAddress?: string;
}

export interface HubPollVotes {
  voteCounts?: HubRatingVoteCount[];
  totalVotes?: number;
  votes?: HubPollVote[];
}

export interface HubPollInfo {
  pollName?: string;
  pollOptions?: Array<{ optionName?: string } | string>;
  owner?: string;
  ownerAddress?: string;
  creatorAddress?: string;
}

export interface HubAppRating {
  average: number;
  count: number;
  pollExists: boolean;
  poll: HubPollInfo | null;
  votes?: HubPollVote[];
}

const ratingCache = new Map<string, { at: number; rating: HubAppRating }>();
const ratingInflight = new Map<string, Promise<HubAppRating>>();
const registeredNameCache = new Map<string, string | null>();
const PREVIEW_TTL_MS = 60 * 1000;

export function buildHubRatingPollName(
  service: QortalPublishedService,
  name: string
): string {
  return `app-library-${service}-rating-${name}`;
}

export function chooseHubRatingName(
  linkName: string,
  registeredName: string | null,
  registeredPollExists: boolean,
  linkPollExists: boolean
): string {
  const link = linkName.trim();
  const registered = registeredName?.trim() || link;
  if (registeredPollExists || registered === link) return registered;
  if (linkPollExists) return link;
  return registered;
}

async function lookupRegisteredName(name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const key = trimmed.toLowerCase();
  if (registeredNameCache.has(key)) {
    return registeredNameCache.get(key) ?? null;
  }
  try {
    const response = await fetch(`/names/${encodeURIComponent(trimmed)}`);
    if (!response.ok) {
      if (response.status === 404) registeredNameCache.set(key, null);
      return null;
    }
    const data = (await response.json()) as { name?: unknown };
    const registered = typeof data?.name === 'string' ? data.name.trim() : '';
    const value = registered || null;
    registeredNameCache.set(key, value);
    return value;
  } catch {
    return null;
  }
}

async function readPoll(
  pollName: string
): Promise<(HubPollInfo & { message?: string }) | null> {
  const poll = (await readJson(
    `/polls/${encodeURIComponent(pollName)}`
  )) as HubPollInfo & { message?: string };
  if (poll?.message?.includes('POLL_NO_EXISTS') || !poll?.pollName) return null;
  return poll;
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

function identityText(value: unknown): string {
  if (typeof value === 'string') return value.trim().toLowerCase();
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0].trim().toLowerCase();
  }
  return '';
}

/** True when this account's public key or address is already in the poll votes. */
export function viewerHasHubRating(
  votes: HubPollVote[] | undefined,
  publicKey?: string | null,
  address?: string | null
): boolean {
  const key = publicKey?.trim().toLowerCase() || '';
  const addr = address?.trim().toLowerCase() || '';
  if ((!key && !addr) || !votes?.length) return false;
  return votes.some((vote) => {
    const voteKey = identityText(vote.voterPublicKey);
    const voteAddress = identityText(vote.voterAddress);
    return (Boolean(key) && voteKey === key) || (Boolean(addr) && voteAddress === addr);
  });
}

/** The account that created the rating poll supplied its first rating. */
export function viewerOwnsHubRatingPoll(
  poll: HubPollInfo | null | undefined,
  address?: string | null
): boolean {
  const addr = address?.trim().toLowerCase() || '';
  if (!poll || !addr) return false;
  return [poll.owner, poll.ownerAddress, poll.creatorAddress].some(
    (owner) => identityText(owner) === addr
  );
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
      const linkName = name.trim();
      const registered = await lookupRegisteredName(linkName);
      const registeredName = registered || linkName;
      const registeredPollName = buildHubRatingPollName(service, registeredName);
      let poll = await readPoll(registeredPollName);
      let pollName = registeredPollName;
      const linkPollName = buildHubRatingPollName(service, linkName);
      if (!poll && linkPollName !== registeredPollName) {
        const linkPoll = await readPoll(linkPollName);
        if (linkPoll) {
          poll = linkPoll;
          pollName = linkPollName;
        }
      }
      if (!poll) {
        const rating = emptyRating();
        ratingCache.set(cacheKey, { at: Date.now(), rating });
        return rating;
      }
      const votes = (await readJson(
        `/polls/votes/${encodeURIComponent(pollName)}`
      )) as HubPollVotes;
      const computed = computeHubRating(votes);
      const rating: HubAppRating = {
        ...computed,
        pollExists: true,
        poll,
        votes: Array.isArray(votes?.votes) ? votes.votes : [],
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
  const linkName = name.trim();
  const registered = await lookupRegisteredName(linkName);
  const ratingName = chooseHubRatingName(linkName, registered, false, false);
  const pollName =
    pollExists && poll?.pollName
      ? poll.pollName
      : buildHubRatingPollName(service, ratingName);
  if (!pollExists) {
    await qortalRequest({
      action: 'CREATE_POLL',
      pollName,
      pollDescription: `Rating for ${service} ${ratingName}`,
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
  registeredNameCache.clear();
}
