import { checkGroupHasSubscription } from 'qapp-core';
import { fetchGroupInfo, fetchPrimaryName } from './groupMetadata';
import { subscribersInGroups } from './subscriberCount';

const MAX_SUBSCRIPTIONS = 12;
/** A group's check, or a name's group list, serves loads for a minute. */
const LOOKUP_TTL_MS = 60 * 1000;
const STORAGE_KEY = 'torq-profile-subscriptions-v1';
const STORED_MAX = 200;
const BUTTON_STATES_KEY = 'torq-subscription-buttons-v1';
const BUTTON_STATES_MAX = 300;

export type ProfileSubscription = {
  groupId: number;
  title: string;
};

export type ProfileSubscriptionEntry = {
  subscriptions: ProfileSubscription[];
  subscriberCount: number | null;
};

export type SubscriptionButtonState =
  | 'subscribe'
  | 'subscribed'
  | 'payment'
  | 'owner';

type IdentifierOperations = NonNullable<
  Parameters<typeof checkGroupHasSubscription>[1]
>;

type Lookup<T> = { at: number; promise: Promise<T> };
type StoredEntry = ProfileSubscriptionEntry & { at: number };

const cache = new Map<string, ProfileSubscriptionEntry>();
const listeners = new Map<string, Set<() => void>>();
const tickets = new Map<string, number>();
const groupChecks = new Map<number, Lookup<ProfileSubscription | null>>();
const ownedGroups = new Map<string, Lookup<number[]>>();
let stored: Map<string, StoredEntry> | null = null;
let buttonStates: Map<string, SubscriptionButtonState> | null = null;
let nextTicket = 0;

const emptyEntry = (): ProfileSubscriptionEntry => ({
  subscriptions: [],
  subscriberCount: null,
});

function readStorage(key: string): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null') as unknown;
    return saved && typeof saved === 'object'
      ? (saved as Record<string, unknown>)
      : {};
  } catch {
    // Blocked storage: what Torq learns then lasts until it closes.
    return {};
  }
}

function writeStorage(key: string, values: Map<string, unknown>) {
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(values)));
  } catch {
    // Full or blocked storage only costs a wait on the next open.
  }
}

function toStoredEntry(value: unknown): StoredEntry | null {
  const raw = (value ?? {}) as {
    subscriptions?: unknown;
    subscriberCount?: unknown;
    at?: unknown;
  };
  if (!Array.isArray(raw.subscriptions) || typeof raw.at !== 'number') {
    return null;
  }
  const subscriptions: ProfileSubscription[] = [];
  for (const item of raw.subscriptions as unknown[]) {
    const { groupId, title } = (item ?? {}) as {
      groupId?: unknown;
      title?: unknown;
    };
    if (
      typeof groupId === 'number' &&
      groupId > 0 &&
      typeof title === 'string'
    ) {
      subscriptions.push({ groupId, title });
    }
  }
  if (subscriptions.length === 0) return null;
  return {
    subscriptions,
    subscriberCount:
      typeof raw.subscriberCount === 'number' ? raw.subscriberCount : null,
    at: raw.at,
  };
}

function storedEntries(): Map<string, StoredEntry> {
  if (stored) return stored;
  stored = new Map();
  for (const [userName, value] of Object.entries(readStorage(STORAGE_KEY))) {
    const entry = toStoredEntry(value);
    if (entry) stored.set(userName, entry);
  }
  return stored;
}

/** Keeps a profile's subscriptions on this device, for the next open. */
function remember(userName: string, entry: ProfileSubscriptionEntry) {
  const entries = storedEntries();
  if (entry.subscriptions.length === 0) {
    if (!entries.delete(userName)) return;
  } else {
    entries.set(userName, { ...entry, at: Date.now() });
    if (entries.size > STORED_MAX) {
      const newest = [...entries].sort((a, b) => b[1].at - a[1].at);
      stored = new Map(newest.slice(0, STORED_MAX));
    }
  }
  writeStorage(STORAGE_KEY, storedEntries());
}

export function peekProfileSubscriptions(
  userName: string
): ProfileSubscriptionEntry | null {
  const shown = cache.get(userName);
  if (shown) return shown;
  // After a reopen, the last result kept on this device shows at once.
  const saved = storedEntries().get(userName);
  if (!saved) return null;
  const entry = {
    subscriptions: saved.subscriptions,
    subscriberCount: saved.subscriberCount,
  };
  cache.set(userName, entry);
  return entry;
}

export function resetProfileSubscriptionCache(): void {
  cache.clear();
  listeners.clear();
  tickets.clear();
  groupChecks.clear();
  ownedGroups.clear();
  stored = null;
  buttonStates = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(BUTTON_STATES_KEY);
  } catch {
    // Nothing was kept.
  }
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

function sameEntry(
  a: ProfileSubscriptionEntry | undefined,
  b: ProfileSubscriptionEntry
): boolean {
  return (
    a != null &&
    a.subscriberCount === b.subscriberCount &&
    a.subscriptions.length === b.subscriptions.length &&
    a.subscriptions.every(
      (item, index) =>
        item.groupId === b.subscriptions[index].groupId &&
        item.title === b.subscriptions[index].title
    )
  );
}

function publish(userName: string, entry: ProfileSubscriptionEntry) {
  const unchanged = sameEntry(cache.get(userName), entry);
  cache.set(userName, entry);
  if (!unchanged) listeners.get(userName)?.forEach((listener) => listener());
}

function shared<K, T>(
  lookups: Map<K, Lookup<T>>,
  key: K,
  load: () => Promise<T>
): Promise<T> {
  const hit = lookups.get(key);
  if (hit && Date.now() - hit.at < LOOKUP_TTL_MS) return hit.promise;
  const promise = load();
  lookups.set(key, { at: Date.now(), promise });
  return promise;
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

function ownedClosedGroups(userName: string): Promise<number[]> {
  return shared(ownedGroups, userName, () =>
    closedGroupIds(userName).catch((error) => {
      console.error('Error looking up subscriber groups:', error);
      return [] as number[];
    })
  );
}

function checkGroup(
  groupId: number,
  identifierOperations: IdentifierOperations
): Promise<ProfileSubscription | null> {
  return shared(groupChecks, groupId, async () => {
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
  });
}

/** The subscription a creator offers with this group, if any. */
export function findGroupSubscription(
  groupId: number,
  identifierOperations: IdentifierOperations | null | undefined
): Promise<ProfileSubscription | null> {
  if (!identifierOperations) return Promise.resolve(null);
  return checkGroup(groupId, identifierOperations);
}

async function activeSubscriptions(
  ids: number[],
  identifierOperations: IdentifierOperations,
  onFound: (subscription: ProfileSubscription) => void
): Promise<ProfileSubscription[]> {
  const checks = await Promise.all(
    ids.slice(0, MAX_SUBSCRIPTIONS).map(async (groupId) => {
      const found = await checkGroup(groupId, identifierOperations);
      if (found) onFound(found);
      return found;
    })
  );
  return checks.filter((item): item is ProfileSubscription => item != null);
}

/** Shows these subscriptions, then their subscriber total once it loads. */
async function show(
  userName: string,
  subscriptions: ProfileSubscription[],
  stillCurrent: () => boolean
): Promise<ProfileSubscriptionEntry | null> {
  const previous = cache.get(userName);
  const shown = {
    subscriptions,
    subscriberCount:
      subscriptions.length > 0 ? (previous?.subscriberCount ?? null) : null,
  };
  publish(userName, shown);
  if (subscriptions.length === 0) return shown;
  const infos = await Promise.all(
    subscriptions.map((subscription) => fetchGroupInfo(subscription.groupId))
  );
  // Something newer is on screen by now.
  if (!stillCurrent() || cache.get(userName) !== shown) return null;
  const entry = {
    subscriptions,
    subscriberCount: subscribersInGroups(
      infos.map((info) => info?.memberCount ?? 0)
    ),
  };
  publish(userName, entry);
  return entry;
}

/**
 * Find a profile's subscriptions, showing each one as soon as its check
 * finds it. A later visit, even after a reopen, shows the last result at
 * once while a refresh runs.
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
  const latest = () => peekProfileSubscriptions(userName) ?? emptyEntry();

  // Subscriptions already on screen stay until every check is done, so a
  // refresh never hides the button.
  const reveal = (subscription: ProfileSubscription) => {
    const shown = latest().subscriptions;
    if (!stillCurrent()) return;
    if (shown.some((item) => item.groupId === subscription.groupId)) return;
    void show(userName, [...shown, subscription], stillCurrent);
  };

  try {
    const known = groupIdsFrom(extraGroupIds);
    const owned = ownedClosedGroups(userName);
    // The groups on the profile come first: they are the likely ones.
    const knownActive = await activeSubscriptions(
      known,
      identifierOperations,
      reveal
    );
    const seen = new Set(known);
    const more = (await owned).filter((id) => !seen.has(id));
    // A newer load, say with the profile's groups in, does the rest.
    if (!stillCurrent()) return latest();
    const moreActive = await activeSubscriptions(
      more,
      identifierOperations,
      reveal
    );
    if (!stillCurrent()) return latest();
    const entry = await show(
      userName,
      [...knownActive, ...moreActive],
      stillCurrent
    );
    if (!entry) return latest();
    remember(userName, entry);
    return entry;
  } catch (error) {
    console.error('Error loading profile subscriptions:', error);
    return latest();
  }
}

function storedButtonStates(): Map<string, SubscriptionButtonState> {
  if (buttonStates) return buttonStates;
  buttonStates = new Map();
  for (const [key, value] of Object.entries(readStorage(BUTTON_STATES_KEY))) {
    if (value === 'subscribed' || value === 'payment' || value === 'owner') {
      buttonStates.set(key, value);
    }
  }
  return buttonStates;
}

/**
 * What the button for this group said to this viewer last time, kept on the
 * device so a reopen shows it before the check ends. Null means Subscribe.
 */
export function lastSubscriptionButtonState(
  viewer: string | null,
  groupId: number
): SubscriptionButtonState | null {
  if (!viewer) return null;
  return storedButtonStates().get(`${viewer}:${groupId}`) ?? null;
}

export function rememberSubscriptionButtonState(
  viewer: string | null,
  groupId: number,
  state: SubscriptionButtonState
): void {
  if (!viewer) return;
  const key = `${viewer}:${groupId}`;
  const states = storedButtonStates();
  if ((states.get(key) ?? 'subscribe') === state) return;
  states.delete(key);
  if (state !== 'subscribe') states.set(key, state);
  while (states.size > BUTTON_STATES_MAX) {
    const oldest = states.keys().next().value;
    if (oldest === undefined) break;
    states.delete(oldest);
  }
  writeStorage(BUTTON_STATES_KEY, states);
}
