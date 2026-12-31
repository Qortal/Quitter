/**
 * Qortal SEARCH_QDN_RESOURCES is a Hub/GO MessageChannel hop plus a Core
 * HTTP search. Torq:
 * - never sends limit 0 (qapp-core treats that as "unlimited")
 * - coalesces identical in-flight searches
 * - reuses results for a session TTL (longer on mobile GO, larger on Hub)
 */
import {
  qdnMemoryLimit,
  qdnSearchTtlMs,
  resetQdnMemoryCache,
} from './qdnMemoryCache';
import type {
  EnumCollisionStrength,
  QortalMetadata,
  QortalSearchParams,
} from 'qapp-core';
import type { QdnSearchLists } from './qappTypes';

export const QDN_SEARCH_PAGE = 20;
export const QDN_SEARCH_TTL_MS = 180_000;

export type QdnSearchParams = {
  service: string;
  identifier: string;
  name?: string;
  names?: string[];
  limit?: number;
  offset?: number;
  prefix?: boolean;
  reverse?: boolean;
  exactMatchNames?: boolean;
  description?: string;
  includemetadata?: boolean;
  /** qapp-core and Hub read this camelCase flag and forward it as includemetadata. */
  includeMetadata?: boolean;
  /** Core defaults to LATEST. qapp-core sends ALL unless this overrides it. */
  mode?: 'ALL' | 'LATEST';
  /** Only resources created after this time (ms). */
  after?: number;
  /** Only resources created before this time (ms). qapp-core pages back from here. */
  before?: number;
};

const inflight = new Map<string, Promise<QortalMetadata[]>>();
const cache = new Map<string, { data: QortalMetadata[]; expires: number }>();
/**
 * Rows a wider search primed, kept apart from the searches above: the feed's
 * batch primes two searches for every post and reply it covers, and among
 * the searches the first of those were the first to be dropped.
 */
const primed = new Map<string, { data: QortalMetadata[]; expires: number }>();
const PRIMED_LIMIT = 6000;
const httpSearches = new Map<
  string,
  { answer: Promise<unknown>; expires: number }
>();
const hashCache = new Map<string, Promise<string | null | undefined>>();
const prefixCache = new Map<string, Promise<string | null | undefined>>();
const resetListeners = new Set<() => void>();
let activeSearches = 0;
const searchWaiters: Array<() => void> = [];

export function onQdnCacheReset(listener: () => void): () => void {
  resetListeners.add(listener);
  return () => {
    resetListeners.delete(listener);
  };
}

function rememberSearch(
  key: string,
  entry: { data: QortalMetadata[]; expires: number }
) {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > qdnMemoryLimit()) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/**
 * Store rows a wider search already returned under the key this exact search
 * would use, so the caller gets them without a request. The search's own
 * answer, or the search in flight, is left alone; a newer prime replaces an
 * older one.
 */
export function primeQdnSearch(
  params: QdnSearchParams,
  rows: readonly unknown[]
) {
  const key = qdnSearchKey(normalizeQdnSearchParams(params));
  if (inflight.has(key)) return;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return;
  const earlier = primed.get(key);
  if (earlier && earlier.expires > now && earlier.data.length === rows.length) {
    return;
  }
  primed.delete(key);
  // Rows from the same Core search, run wider by the feed's batch.
  const data = rows as QortalMetadata[];
  primed.set(key, { data, expires: now + qdnSearchTtlMs() });
  while (primed.size > PRIMED_LIMIT) {
    const oldest = primed.keys().next().value;
    if (oldest === undefined) break;
    primed.delete(oldest);
  }
}

export function qdnSearchKey(params: QdnSearchParams): string {
  return JSON.stringify({
    s: params.service,
    i: params.identifier,
    n: params.name || '',
    ns: params.names?.slice().sort().join('\n') || '',
    l: params.limit ?? QDN_SEARCH_PAGE,
    o: params.offset || 0,
    p: Boolean(params.prefix),
    r: Boolean(params.reverse),
    e: Boolean(params.exactMatchNames),
    d: params.description || '',
    m: Boolean(params.includemetadata),
    im: Boolean(params.includeMetadata),
    md: params.mode || '',
    // Only time-bounded searches carry these, so other keys stay as they were.
    ...(params.after ? { a: params.after } : {}),
    ...(params.before ? { b: params.before } : {}),
  });
}

export function normalizeQdnSearchParams(
  params: QdnSearchParams
): QdnSearchParams {
  const limit =
    params.limit === 0
      ? 0
      : typeof params.limit === 'number' && params.limit > 0
        ? params.limit
        : QDN_SEARCH_PAGE;
  return { ...params, limit };
}

export function resetQdnResourceCaches() {
  inflight.clear();
  cache.clear();
  primed.clear();
  httpSearches.clear();
  hashCache.clear();
  prefixCache.clear();
  activeSearches = 0;
  activePrioritySearches = 0;
  searchWaiters.length = 0;
  prioritySearchWaiters.length = 0;
  resetQdnMemoryCache();
  for (const listener of resetListeners) listener();
}

/** How many SEARCH hops may run at once. GO's WebView stalls when these pile up. */
export function qdnSearchConcurrency(): number {
  return replyFetchConcurrency();
}

const PRIORITY_SEARCH_CAP = 8;
let activePrioritySearches = 0;

const prioritySearchWaiters: Array<() => void> = [];

/**
 * Every search shares qapp-core's queue of 6. While the open thread is still
 * listing replies, count searches for the cards around it go one at a time,
 * or the nested reply lists wait behind a screen of like and repost counts.
 */
function backgroundSearchLimit(): number {
  const priorityPending =
    activePrioritySearches > 0 || prioritySearchWaiters.length > 0;
  return priorityPending ? 1 : qdnSearchConcurrency();
}

function takeSearchSlot(priority = false): boolean {
  if (priority) {
    if (activePrioritySearches >= PRIORITY_SEARCH_CAP) return false;
    activePrioritySearches += 1;
    return true;
  }
  if (activeSearches >= backgroundSearchLimit()) return false;
  activeSearches += 1;
  return true;
}

function wakeBackgroundSearches() {
  while (searchWaiters.length > 0 && activeSearches < backgroundSearchLimit()) {
    searchWaiters.shift()?.();
  }
}

function waitForSearchSlot(priority = false): Promise<void> {
  return new Promise((resolve) => {
    const wake = () => {
      if (priority) activePrioritySearches += 1;
      else activeSearches += 1;
      resolve();
    };
    if (priority) prioritySearchWaiters.push(wake);
    else searchWaiters.push(wake);
  });
}

function releaseSearchSlot(priority = false) {
  if (priority) {
    activePrioritySearches = Math.max(0, activePrioritySearches - 1);
    const next = prioritySearchWaiters.shift();
    if (next) next();
    else wakeBackgroundSearches();
    return;
  }
  activeSearches = Math.max(0, activeSearches - 1);
  wakeBackgroundSearches();
}

export function invalidateQdnSearchesForIdentifier(identifier: string) {
  if (!identifier) return;
  const drop = (store: Map<string, unknown>) => {
    for (const key of [...store.keys()]) {
      try {
        const parsed = JSON.parse(key) as { i?: string };
        if (parsed.i === identifier) store.delete(key);
      } catch {
        store.delete(key);
      }
    }
  };
  drop(cache);
  drop(primed);
  drop(inflight);
}

export function cachedHashString(
  identifierOperations: {
    hashString: (
      value: string,
      strength: EnumCollisionStrength
    ) => Promise<string | null | undefined>;
  },
  value: string,
  strength: EnumCollisionStrength
): Promise<string | null | undefined> {
  const key = `${String(strength)}:${value}`;
  const existing = hashCache.get(key);
  if (existing) return existing;
  const next = identifierOperations.hashString(value, strength);
  hashCache.set(key, next);
  return next;
}

export function cachedSearchPrefix(
  identifierOperations: {
    buildSearchPrefix: (
      entityType: string,
      parentId: string
    ) => Promise<string | null | undefined>;
  },
  entityType: string,
  parentId: string
): Promise<string | null | undefined> {
  const key = `${entityType}:${parentId}`;
  const existing = prefixCache.get(key);
  if (existing) return existing;
  const next = identifierOperations.buildSearchPrefix(entityType, parentId);
  prefixCache.set(key, next);
  return next;
}

/**
 * A search Torq sends to Core over HTTP, because SEARCH_QDN_RESOURCES can't
 * ask for it (deleted rows, blocked names left out), kept as long as the
 * searches above. `fresh` asks again. A failed search isn't kept.
 */
export function rememberedHttpSearch<T>(
  key: string,
  search: () => Promise<T>,
  fresh = false
): Promise<T> {
  const hit = httpSearches.get(key);
  if (!fresh && hit && hit.expires > Date.now()) {
    return hit.answer as Promise<T>;
  }
  const answer = search();
  const entry = { answer, expires: Date.now() + qdnSearchTtlMs() };
  httpSearches.set(key, entry);
  answer.catch(() => {
    if (httpSearches.get(key) === entry) httpSearches.delete(key);
  });
  while (httpSearches.size > qdnMemoryLimit()) {
    const oldest = httpSearches.keys().next().value;
    if (oldest === undefined) break;
    httpSearches.delete(oldest);
  }
  return answer;
}

export async function searchQdnResources(
  lists: QdnSearchLists,
  params: QdnSearchParams,
  options?: { fresh?: boolean; priority?: boolean }
): Promise<QortalMetadata[]> {
  const normalized = normalizeQdnSearchParams(params);
  const key = qdnSearchKey(normalized);
  if (!options?.fresh) {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) {
      rememberSearch(key, hit);
      return hit.data;
    }
    const prime = primed.get(key);
    if (prime && prime.expires > Date.now()) return prime.data;
    const pending = inflight.get(key);
    if (pending) return pending;
  } else {
    cache.delete(key);
    primed.delete(key);
  }

  const request = (async () => {
    const priority = Boolean(options?.priority);
    if (!takeSearchSlot(priority)) await waitForSearchSlot(priority);
    try {
      // Core takes any service name; qapp-core's type lists the usual ones.
      const data = await lists.fetchResourcesResultsOnly(
        normalized as QortalSearchParams
      );
      // Core's resource rows: name, service, identifier, size and times.
      const list = (Array.isArray(data) ? data : []) as QortalMetadata[];
      rememberSearch(key, {
        data: list,
        expires: Date.now() + qdnSearchTtlMs(),
      });
      return list;
    } finally {
      releaseSearchSlot(priority);
    }
  })();

  inflight.set(key, request);
  // The caller handles a failure. This cleanup must not leave a second,
  // unhandled rejection behind.
  const forget = () => {
    if (inflight.get(key) === request) inflight.delete(key);
  };
  request.then(forget, forget);
  return request;
}

export function replyFetchConcurrency(): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 2;
  }
  // Phone GO stays at 2. Desktop matches qapp-core's results-only queue of 6
  // so a screen of like, comment, and repost counts is not stuck behind itself.
  return window.matchMedia('(pointer: coarse)').matches ? 2 : 6;
}
