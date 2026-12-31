import type { PollVoterRules, PollWeighting } from './polls';

/** What a poll needs to know about a voter's account. */
export interface VoterAccount {
  address: string;
  level: number;
  /** Blocks minted, less penalties: the weight Qortal's own polls use. */
  weight: number;
}

export interface JoinedGroup {
  groupId: number;
  groupName: string;
  memberCount: number;
  /** False for a private group, which people join only when let in. */
  isOpen: boolean;
  /** The owner's name, which the group avatar is published under. */
  ownerName: string;
}

const ACCOUNT_TTL_MS = 5 * 60_000;
const MEMBERS_TTL_MS = 2 * 60_000;
const GROUPS_TTL_MS = 60_000;
/**
 * A lookup Core hasn't answered by now is given up on, so the next try asks
 * again instead of waiting on the same stuck request.
 */
const LOOKUP_TIMEOUT_MS = 10_000;

type Cached<T> = { at: number; ttl: number; value: T };

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const voterCache = new Map<string, Cached<VoterAccount | null>>();
const voterInflight = new Map<string, Promise<VoterAccount | null>>();
const addressCache = new Map<string, Cached<VoterAccount>>();
const addressInflight = new Map<string, Promise<VoterAccount>>();
const membersCache = new Map<number, Cached<Set<string>>>();
const membersInflight = new Map<number, Promise<Set<string>>>();
const groupsCache = new Map<string, Cached<JoinedGroup[]>>();

function fresh<T>(entry: Cached<T> | undefined): entry is Cached<T> {
  return Boolean(entry && Date.now() - entry.at < entry.ttl);
}

/**
 * One lookup per key at a time, kept for `ttl`. A lookup that fails throws
 * and is not kept, so the next caller tries again.
 */
function shared<K, T>(
  cache: Map<K, Cached<T>>,
  inflight: Map<K, Promise<T>>,
  key: K,
  ttl: number,
  load: () => Promise<T>
): Promise<T> {
  const cached = cache.get(key);
  if (fresh(cached)) return Promise.resolve(cached.value);
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = load()
    .then((value) => {
      cache.set(key, { at: Date.now(), ttl, value });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

/** The weight Qortal Core gives a vote on its own polls. */
export function minterWeight(data: {
  blocksMinted?: unknown;
  blocksMintedPenalty?: unknown;
}): number {
  const minted = Number(data.blocksMinted) || 0;
  const penalty = Number(data.blocksMintedPenalty) || 0;
  return Math.max(0, minted + penalty);
}

function readAccount(address: string, data: unknown): VoterAccount {
  const record = (data && typeof data === 'object' ? data : {}) as {
    level?: unknown;
    blocksMinted?: unknown;
    blocksMintedPenalty?: unknown;
  };
  const level = Number(record.level);
  return {
    address,
    level: Number.isFinite(level) && level > 0 ? Math.floor(level) : 0,
    weight: minterWeight(record),
  };
}

export function fetchAccountByAddress(address: string): Promise<VoterAccount> {
  const key = address.trim();
  return shared(
    addressCache,
    addressInflight,
    key,
    ACCOUNT_TTL_MS,
    async () => {
      const response = await fetchWithTimeout(
        `/addresses/${encodeURIComponent(key)}`
      );
      if (response.ok) return readAccount(key, await response.json());
      // An address that has never been used has no account yet: level 0.
      if (response.status < 500) return readAccount(key, null);
      throw new Error('Could not load the account');
    }
  );
}

/** The account behind a Qortal name, or null when nobody owns the name. */
export function fetchVoterAccount(name: string): Promise<VoterAccount | null> {
  const trimmed = name.trim();
  return shared(
    voterCache,
    voterInflight,
    trimmed.toLowerCase(),
    ACCOUNT_TTL_MS,
    async () => {
      const response = await fetchWithTimeout(
        `/names/${encodeURIComponent(trimmed)}`
      );
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('Could not look up the name');
      const data = (await response.json()) as { owner?: unknown };
      const owner = typeof data?.owner === 'string' ? data.owner.trim() : '';
      return owner ? fetchAccountByAddress(owner) : null;
    }
  );
}

/** Voter accounts already looked up, so a poll can draw at once. */
export function peekVoterAccounts(
  names: string[]
): Record<string, VoterAccount | null> {
  const known: Record<string, VoterAccount | null> = {};
  for (const name of names) {
    const cached = voterCache.get(name.trim().toLowerCase());
    if (fresh(cached)) known[name] = cached.value;
  }
  return known;
}

/** Every member address of a group. */
export function fetchGroupMemberAddresses(
  groupId: number
): Promise<Set<string>> {
  return shared(
    membersCache,
    membersInflight,
    groupId,
    MEMBERS_TTL_MS,
    async () => {
      const response = await fetchWithTimeout(
        `/groups/members/${groupId}?limit=0`
      );
      if (!response.ok) throw new Error('Could not load the group members');
      const data = (await response.json()) as {
        members?: Array<{ member?: unknown }>;
      };
      const members = new Set<string>();
      for (const entry of Array.isArray(data?.members) ? data.members : []) {
        if (typeof entry?.member === 'string') members.add(entry.member);
      }
      return members;
    }
  );
}

export function peekGroupMemberAddresses(groupId: number): Set<string> | null {
  const cached = membersCache.get(groupId);
  return fresh(cached) ? cached.value : null;
}

function isOpenGroup(group: { isOpen?: unknown; open?: unknown }) {
  return group.isOpen === true || group.open === true;
}

/**
 * The groups an address belongs to, public and private, by name. Membership
 * of a private group is on chain too, so a poll can check its voters alike.
 */
export async function fetchJoinedGroups(
  address: string
): Promise<JoinedGroup[]> {
  const key = address.trim();
  if (!key) return [];
  const cached = groupsCache.get(key);
  if (fresh(cached)) return cached.value;
  const response = await fetch(`/groups/member/${encodeURIComponent(key)}`);
  if (!response.ok) throw new Error('Could not load your groups');
  const data = (await response.json()) as Array<{
    groupId?: unknown;
    groupName?: unknown;
    memberCount?: unknown;
    ownerPrimaryName?: unknown;
    isOpen?: unknown;
    open?: unknown;
  }>;
  const groups: JoinedGroup[] = [];
  for (const group of Array.isArray(data) ? data : []) {
    const groupId = Number(group?.groupId);
    const groupName =
      typeof group?.groupName === 'string' ? group.groupName.trim() : '';
    if (!Number.isSafeInteger(groupId) || groupId <= 0 || !groupName) continue;
    groups.push({
      groupId,
      groupName,
      memberCount: Number(group.memberCount) || 0,
      isOpen: isOpenGroup(group),
      ownerName:
        typeof group.ownerPrimaryName === 'string'
          ? group.ownerPrimaryName
          : '',
    });
  }
  groups.sort((left, right) =>
    left.groupName.localeCompare(right.groupName, undefined, {
      sensitivity: 'base',
    })
  );
  groupsCache.set(key, { at: Date.now(), ttl: GROUPS_TTL_MS, value: groups });
  return groups;
}

export type VoterCheck = 'pending' | 'eligible' | 'ineligible';

/**
 * Whether an account may vote under the rules. 'pending' while the account
 * or the group's members are still being looked up, or couldn't be read.
 */
export function checkVoter(
  account: VoterAccount | null | undefined,
  rules: PollVoterRules | null,
  members: Set<string> | null | undefined
): VoterCheck {
  if (!rules) return 'eligible';
  if (account === undefined) return 'pending';
  if (account === null) return 'ineligible';
  if (rules.minLevel && account.level < rules.minLevel) return 'ineligible';
  if (rules.groupId) {
    // Without the member list nobody can be told apart yet.
    if (!members) return 'pending';
    if (!members.has(account.address)) return 'ineligible';
  }
  return 'eligible';
}

export interface TalliedVote {
  userName: string;
  optionId: string;
  timestamp: number;
}

export interface PollTally<V extends TalliedVote = TalliedVote> {
  /** Votes that count. */
  votes: V[];
  /** Votes per choice. */
  counts: Record<string, number>;
  /** What each choice's share is worked out from: votes, or blocks minted. */
  shares: Record<string, number>;
  totalShare: number;
  votersByOption: Record<string, V[]>;
  /** Votes left out because the voter doesn't meet the rules. */
  excluded: number;
  /** Votes still being checked. */
  pending: number;
}

/** Count a poll under its voter rules and weighting. */
export function tallyPollVotes<V extends TalliedVote>(
  votes: V[],
  settings: {
    rules: PollVoterRules | null;
    weighting: PollWeighting;
    accounts: Record<string, VoterAccount | null | undefined>;
    members?: Set<string> | null;
  }
): PollTally<V> {
  const { rules, weighting, accounts, members } = settings;
  const tally: PollTally<V> = {
    votes: [],
    counts: {},
    shares: {},
    totalShare: 0,
    votersByOption: {},
    excluded: 0,
    pending: 0,
  };
  for (const vote of votes) {
    const account = accounts[vote.userName];
    const check = checkVoter(account, rules, members);
    if (check === 'ineligible') {
      tally.excluded += 1;
      continue;
    }
    // Weighing needs the account even when anyone may vote.
    if (
      check === 'pending' ||
      (weighting === 'minting' && account === undefined)
    ) {
      tally.pending += 1;
      continue;
    }
    const share = weighting === 'minting' ? (account?.weight ?? 0) : 1;
    tally.votes.push(vote);
    tally.counts[vote.optionId] = (tally.counts[vote.optionId] || 0) + 1;
    tally.shares[vote.optionId] = (tally.shares[vote.optionId] || 0) + share;
    tally.totalShare += share;
    (tally.votersByOption[vote.optionId] ||= []).push(vote);
  }
  for (const list of Object.values(tally.votersByOption)) {
    list.sort((left, right) => right.timestamp - left.timestamp);
  }
  return tally;
}

export function resetPollEligibilityCache() {
  voterCache.clear();
  voterInflight.clear();
  addressCache.clear();
  addressInflight.clear();
  membersCache.clear();
  membersInflight.clear();
  groupsCache.clear();
}
