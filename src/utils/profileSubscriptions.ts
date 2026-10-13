import { checkGroupHasSubscription } from 'qapp-core';
import { fetchGroupInfo, fetchPrimaryName } from './groupMetadata';
import { subscribersInGroups } from './subscriberCount';

const MAX_SUBSCRIPTIONS = 12;

export type ProfileSubscription = {
  groupId: number;
  title: string;
};

export type ProfileSubscriptionEntry = {
  subscriptions: ProfileSubscription[];
  subscriberCount: number | null;
};

type IdentifierOperations = NonNullable<
  Parameters<typeof checkGroupHasSubscription>[1]
>;

const cache = new Map<string, ProfileSubscriptionEntry>();
const listeners = new Map<string, Set<() => void>>();
const tickets = new Map<string, number>();
let nextTicket = 0;

const emptyEntry = (): ProfileSubscriptionEntry => ({
  subscriptions: [],
  subscriberCount: null,
});

export function peekProfileSubscriptions(
  userName: string
): ProfileSubscriptionEntry | null {
  return cache.get(userName) ?? null;
}

export function resetProfileSubscriptionCache(): void {
  cache.clear();
  listeners.clear();
  tickets.clear();
}

export function subscribeProfileSubscriptions(
  userName: string,
  listener: () => void
): () => void {
  const set = listeners.get(userName) ?? new Set();
  set.add(listener);
  listeners.set(userName, set);
  return () => {
    set.delete(listener);
  };
}

function publish(userName: string, entry: ProfileSubscriptionEntry) {
  cache.set(userName, entry);
  listeners.get(userName)?.forEach((listener) => listener());
}

function groupIdsFrom(values: number[] | undefined): number[] {
  return [...new Set((values || []).filter((id) => Number.isFinite(id) && id > 0))];
}

async function closedGroupIds(userName: string): Promise<number[]> {
  const nameResponse = await fetch(`/names/${encodeURIComponent(userName)}`);
  if (!nameResponse.ok) return [];
  const nameData = (await nameResponse.json()) as { owner?: unknown };
  const owner = typeof nameData?.owner === 'string' ? nameData.owner : '';
  if (!owner) return [];
  const [primaryName, groupsResponse] = await Promise.all([
    fetchPrimaryName(owner),
    fetch(`/groups/owner/${owner}`),
  ]);
  // Subscriptions are published under the owner's primary name, so the
  // account's other names do not share its subscriptions or subscribers.
  if (primaryName.toLowerCase() !== userName.toLowerCase()) return [];
  if (!groupsResponse.ok) return [];
  const payload = (await groupsResponse.json()) as
    | Array<{ groupId?: unknown; isOpen?: unknown }>
    | { groups?: Array<{ groupId?: unknown; isOpen?: unknown }> };
  const groups = Array.isArray(payload) ? payload : payload?.groups || [];
  const ids: number[] = [];
  for (const group of groups) {
    const groupId = Number(group?.groupId);
    if (group?.isOpen === false && Number.isFinite(groupId) && groupId > 0) {
      ids.push(groupId);
    }
  }
  return ids;
}

async function activeSubscriptions(
  ids: number[],
  identifierOperations: IdentifierOperations
): Promise<ProfileSubscription[]> {
  const checks = await Promise.all(
    ids.slice(0, MAX_SUBSCRIPTIONS).map(async (groupId) => {
      try {
        const result = await checkGroupHasSubscription(
          groupId,
          identifierOperations
        );
        return result.exists
          ? { groupId: result.groupId, title: result.title }
          : null;
      } catch (error) {
        console.error('Error checking group subscription:', error);
        return null;
      }
    })
  );
  return checks.filter((item): item is ProfileSubscription => item != null);
}

/**
 * Find a profile's subscriptions and show them as soon as the checks finish.
 * A later visit uses the last result immediately while a refresh runs.
 */
export async function loadProfileSubscriptions(
  userName: string,
  extraGroupIds: number[] | undefined,
  identifierOperations: IdentifierOperations | null | undefined
): Promise<ProfileSubscriptionEntry> {
  if (!userName || !identifierOperations) return emptyEntry();
  const mine = ++nextTicket;
  tickets.set(userName, mine);
  const stillCurrent = () => tickets.get(userName) === mine;

  try {
    const known = groupIdsFrom(extraGroupIds);
    const [knownActive, owned] = await Promise.all([
      activeSubscriptions(known, identifierOperations),
      closedGroupIds(userName).catch((error) => {
        console.error('Error looking up subscriber groups:', error);
        return [] as number[];
      }),
    ]);
    if (!stillCurrent()) return cache.get(userName) ?? emptyEntry();

    const seen = new Set(known);
    const more = owned.filter((id) => !seen.has(id));
    const moreActive = await activeSubscriptions(more, identifierOperations);
    if (!stillCurrent()) return cache.get(userName) ?? emptyEntry();

    const subscriptions = [...knownActive, ...moreActive];
    const previous = cache.get(userName);
    publish(userName, {
      subscriptions,
      subscriberCount:
        subscriptions.length > 0 ? previous?.subscriberCount ?? null : null,
    });
    if (subscriptions.length === 0) return emptyEntry();

    const infos = await Promise.all(
      subscriptions.map((subscription) => fetchGroupInfo(subscription.groupId))
    );
    if (!stillCurrent()) return cache.get(userName) ?? emptyEntry();
    const entry = {
      subscriptions,
      subscriberCount: subscribersInGroups(
        infos.map((info) => info?.memberCount ?? 0)
      ),
    };
    publish(userName, entry);
    return entry;
  } catch (error) {
    console.error('Error loading profile subscriptions:', error);
    return cache.get(userName) ?? emptyEntry();
  }
}
