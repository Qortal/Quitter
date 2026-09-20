/**
 * Qortal SEARCH_QDN_RESOURCES is a Hub/GO MessageChannel hop plus a Core
 * HTTP search. On mobile that round-trip is the bottleneck, so Torq:
 * - never sends limit 0 (qapp-core treats that as "unlimited")
 * - coalesces identical in-flight searches
 * - reuses results for a short session TTL
 */
export const QDN_SEARCH_PAGE = 20;
export const QDN_SEARCH_TTL_MS = 90_000;

export type QdnSearchParams = {
  service: string;
  identifier: string;
  name?: string;
  limit?: number;
  prefix?: boolean;
  includemetadata?: boolean;
};

type Lists = {
  fetchResourcesResultsOnly: (
    params: Record<string, unknown>
  ) => Promise<unknown[]>;
};

const inflight = new Map<string, Promise<unknown[]>>();
const cache = new Map<string, { data: unknown[]; expires: number }>();
const hashCache = new Map<string, Promise<string | null | undefined>>();
const prefixCache = new Map<string, Promise<string | null | undefined>>();

export function qdnSearchKey(params: QdnSearchParams): string {
  return JSON.stringify({
    s: params.service,
    i: params.identifier,
    n: params.name || '',
    l: params.limit ?? QDN_SEARCH_PAGE,
    p: Boolean(params.prefix),
    m: Boolean(params.includemetadata),
  });
}

export function normalizeQdnSearchParams(
  params: QdnSearchParams
): QdnSearchParams {
  const limit =
    typeof params.limit === 'number' && params.limit > 0
      ? params.limit
      : QDN_SEARCH_PAGE;
  return { ...params, limit };
}

export function resetQdnResourceCaches() {
  inflight.clear();
  cache.clear();
  hashCache.clear();
  prefixCache.clear();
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
  drop(inflight);
}

export function cachedHashString(
  identifierOperations: {
    hashString: (
      value: string,
      strength: unknown
    ) => Promise<string | null | undefined>;
  },
  value: string,
  strength: unknown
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

export async function searchQdnResources(
  lists: Lists,
  params: QdnSearchParams
): Promise<unknown[]> {
  const normalized = normalizeQdnSearchParams(params);
  const key = qdnSearchKey(normalized);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    return hit.data;
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = lists
    .fetchResourcesResultsOnly(normalized)
    .then((data) => {
      const list = Array.isArray(data) ? data : [];
      cache.set(key, { data: list, expires: Date.now() + QDN_SEARCH_TTL_MS });
      inflight.delete(key);
      return list;
    })
    .catch((error) => {
      inflight.delete(key);
      throw error;
    });

  inflight.set(key, request);
  return request;
}

export function replyFetchConcurrency(): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 2;
  }
  return window.matchMedia('(pointer: coarse)').matches ? 2 : 3;
}
