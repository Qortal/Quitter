import { EnumCollisionStrength } from 'qapp-core';
import { GROUP_PRIVATE } from '../constants/qdn';
import { fetchPrimaryName } from './groupMetadata';

/**
 * Private groups: the closed Qortal groups the viewer is in. Any member can
 * post to one, encrypted so only its members read the post, its replies and
 * its poll votes. A creator's subscription group is the exception: there
 * only the owner starts posts.
 */
export type PrivateGroup = {
  groupId: number;
  groupName: string;
  description: string;
  /** The owner's address. */
  owner: string;
  /** The owner's primary name, '' when it has none. */
  ownerName: string;
  memberCount: number;
};

export type PrivateGroupsSnapshot = {
  groups: PrivateGroup[];
  /** Groups a creator offers as a subscription. */
  subscriptionIds: number[];
  /** Groups with Torq posts, and when the newest went out. */
  postTimes: Record<number, number>;
};

export type GroupIdentifierOps = {
  buildSearchPrefix: (
    entityType: string | null,
    parentId: string | null,
    preEntity?: string
  ) => Promise<string>;
  hashString: (
    value: string,
    strength: EnumCollisionStrength,
    customPublicSalt?: string
  ) => Promise<string>;
};

/** The Subscriptions app's salt, as qapp-core's checkGroupHasSubscription uses. */
const SUBSCRIPTION_SALT = 'gnRp+Pao85XZlExcqynLS0+GaKCL3ia9E1sEm9XPaOA=';
/** Group posts read, newest first, to find which groups have any. */
const POST_TIMES_LIMIT = 500;
const CACHE_KEY = 'torq-private-groups-v1';
const CACHE_ADDRESSES = 5;

type SearchRow = {
  name?: unknown;
  identifier?: unknown;
  created?: unknown;
  updated?: unknown;
};

function readGroup(raw: unknown): PrivateGroup | null {
  const row = (raw ?? {}) as Record<string, unknown>;
  // Open groups are not private: anyone can join and read along.
  if (row.isOpen !== false) return null;
  const groupId = Number(row.groupId);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return null;
  const groupName = typeof row.groupName === 'string' ? row.groupName : '';
  if (!groupName.trim()) return null;
  return {
    groupId,
    groupName,
    description: typeof row.description === 'string' ? row.description : '',
    owner: typeof row.owner === 'string' ? row.owner : '',
    ownerName:
      typeof row.ownerPrimaryName === 'string' ? row.ownerPrimaryName : '',
    memberCount: Number.isFinite(Number(row.memberCount))
      ? Number(row.memberCount)
      : 0,
  };
}

export function readPrivateGroups(payload: unknown): PrivateGroup[] {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { groups?: unknown })?.groups)
      ? (payload as { groups: unknown[] }).groups
      : [];
  const seen = new Set<number>();
  const groups: PrivateGroup[] = [];
  for (const raw of rows) {
    const group = readGroup(raw);
    if (!group || seen.has(group.groupId)) continue;
    seen.add(group.groupId);
    groups.push(group);
  }
  return groups.sort((a, b) =>
    a.groupName.localeCompare(b.groupName, undefined, { sensitivity: 'base' })
  );
}

/** The closed groups this address is in, with each owner's primary name. */
export async function fetchPrivateGroups(
  address: string
): Promise<PrivateGroup[]> {
  const response = await fetch(`/groups/member/${address}`);
  if (!response.ok) throw new Error('Failed to fetch groups');
  const groups = readPrivateGroups(await response.json());
  // Older Cores leave the owner's name out of the list.
  const missing = [
    ...new Set(
      groups.filter((g) => !g.ownerName && g.owner).map((g) => g.owner)
    ),
  ];
  if (missing.length === 0) return groups;
  const names = new Map(
    await Promise.all(
      missing.map(
        async (owner) => [owner, await fetchPrimaryName(owner)] as const
      )
    )
  );
  return groups.map((group) =>
    group.ownerName
      ? group
      : { ...group, ownerName: names.get(group.owner) || '' }
  );
}

export function groupPostPrefix(
  groupId: number,
  ops: Pick<GroupIdentifierOps, 'buildSearchPrefix'>
): Promise<string> {
  return ops.buildSearchPrefix(String(groupId), '', GROUP_PRIVATE);
}

async function searchRows(
  path: 'search' | 'searchsimple',
  params: Record<string, string>
): Promise<SearchRow[]> {
  const response = await fetch(
    `/arbitrary/resources/${path}?${new URLSearchParams(params).toString()}`
  );
  if (!response.ok)
    throw new Error(`Resource search failed: ${response.status}`);
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as SearchRow[]) : [];
}

const sameName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;

/**
 * Which of these groups their owner offers as a subscription. One search
 * reads every subscription there is; each counts only under its group
 * owner's primary name, as the Subscriptions app publishes it.
 */
export async function findSubscriptionGroupIds(
  groups: PrivateGroup[],
  ops: Pick<GroupIdentifierOps, 'hashString'>
): Promise<number[]> {
  const candidates = groups.filter((group) => group.ownerName);
  if (candidates.length === 0) return [];
  const typeHash = await ops.hashString(
    'subscription_index',
    EnumCollisionStrength.HIGH,
    SUBSCRIPTION_SALT
  );
  const rows = await searchRows('searchsimple', {
    mode: 'ALL',
    service: 'DOCUMENT',
    identifier: typeHash,
    prefix: 'true',
    limit: '0',
  });
  const ids: number[] = [];
  for (const group of candidates) {
    const idHash = await ops.hashString(
      `subscription-${group.groupId}`,
      EnumCollisionStrength.HIGH,
      SUBSCRIPTION_SALT
    );
    const base = typeHash + idHash;
    const found = rows.some(
      (row) =>
        typeof row.identifier === 'string' &&
        row.identifier.startsWith(base) &&
        typeof row.name === 'string' &&
        sameName(row.name, group.ownerName)
    );
    if (found) ids.push(group.groupId);
  }
  return ids;
}

/**
 * When each of these groups last had a Torq post. One search over every
 * group's posts, so Home only asks again for groups that have some.
 */
export async function findGroupPostTimes(
  groups: PrivateGroup[],
  ops: Pick<GroupIdentifierOps, 'buildSearchPrefix'>
): Promise<Record<number, number>> {
  if (groups.length === 0) return {};
  const [allPrefix, prefixes] = await Promise.all([
    ops.buildSearchPrefix(null, '', GROUP_PRIVATE),
    Promise.all(
      groups.map(
        async (group) =>
          [group.groupId, await groupPostPrefix(group.groupId, ops)] as const
      )
    ),
  ]);
  const rows = await searchRows('search', {
    service: 'DOCUMENT',
    identifier: allPrefix,
    prefix: 'true',
    limit: String(POST_TIMES_LIMIT),
    reverse: 'true',
  });
  const times: Record<number, number> = {};
  for (const row of rows) {
    if (typeof row.identifier !== 'string') continue;
    const match = prefixes.find(([, prefix]) =>
      (row.identifier as string).startsWith(prefix)
    );
    if (!match) continue;
    const at = Number(row.updated || row.created) || 0;
    times[match[0]] = Math.max(times[match[0]] ?? 0, at);
  }
  return times;
}

/** Owners post anywhere; in a subscription group nobody else starts posts. */
export function canPostToGroup(
  group: PrivateGroup,
  viewerAddress: string | null | undefined,
  subscriptionIds: readonly number[]
): boolean {
  if (viewerAddress && group.owner === viewerAddress) return true;
  return !subscriptionIds.includes(group.groupId);
}

/** Groups with posts first, newest first; then the rest by name. */
export function sortGroupsByActivity(
  groups: PrivateGroup[],
  postTimes: Record<number, number> | null
): PrivateGroup[] {
  const times = postTimes || {};
  return [...groups].sort((a, b) => {
    const diff = (times[b.groupId] ?? 0) - (times[a.groupId] ?? 0);
    if (diff !== 0) return diff;
    return a.groupName.localeCompare(b.groupName, undefined, {
      sensitivity: 'base',
    });
  });
}

type CachedSnapshot = PrivateGroupsSnapshot & { at: number };

function readCache(): Record<string, CachedSnapshot> {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

/** The last groups found for this address, so Home need not wait for them. */
export function readCachedPrivateGroups(
  address: string
): PrivateGroupsSnapshot | null {
  const entry = readCache()[address];
  if (!entry || !Array.isArray(entry.groups)) return null;
  const groups = readPrivateGroups(
    entry.groups.map((group) => ({
      ...group,
      isOpen: false,
      ownerPrimaryName: group.ownerName,
    }))
  );
  const subscriptionIds = Array.isArray(entry.subscriptionIds)
    ? entry.subscriptionIds.filter((id) => Number.isSafeInteger(id))
    : [];
  const postTimes: Record<number, number> = {};
  for (const [id, at] of Object.entries(entry.postTimes || {})) {
    if (Number.isSafeInteger(Number(id)) && Number.isFinite(at)) {
      postTimes[Number(id)] = at;
    }
  }
  return { groups, subscriptionIds, postTimes };
}

export function cachePrivateGroups(
  address: string,
  snapshot: PrivateGroupsSnapshot
): void {
  try {
    const entries = Object.entries(readCache())
      .filter(([key]) => key !== address)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, CACHE_ADDRESSES - 1);
    entries.unshift([address, { ...snapshot, at: Date.now() }]);
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // Full or blocked storage: the next open waits for the groups instead.
  }
}

/** Ids with posts, in a stable order, for comparing feed sources. */
export function postingGroupIds(
  postTimes: Record<number, number> | null
): number[] {
  return Object.keys(postTimes || {})
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .sort((a, b) => a - b);
}
