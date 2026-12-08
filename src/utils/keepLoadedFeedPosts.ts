import { withoutSnapshotRows } from './homeSnapshot';

export type LoadedFeedPost = {
  service?: string;
  name?: string;
  identifier?: string;
  created?: number;
};

const lastQueryByList = new Map<string, string>();
const shownFeedQueryByList = new Map<string, string>();

function postKey(item: LoadedFeedPost): string {
  return `${item?.service}-${item?.name}-${item?.identifier}`;
}

function oldestCreated(items: LoadedFeedPost[]): number | undefined {
  let oldest: number | undefined;
  for (const item of items) {
    if (typeof item?.created !== 'number') continue;
    if (oldest === undefined || item.created < oldest) oldest = item.created;
  }
  return oldest;
}

function newestCreated(items: LoadedFeedPost[]): number | undefined {
  let newest: number | undefined;
  for (const item of items) {
    if (typeof item?.created !== 'number') continue;
    if (newest === undefined || item.created > newest) newest = item.created;
  }
  return newest;
}

/** Key order and page cursors are not a different search. */
export function canonicalFeedQueryKey(queryKey: string): string {
  try {
    const parsed = JSON.parse(queryKey) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return queryKey;
    }
    const record = parsed as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (key === 'after' || key === 'before' || key === 'offset') continue;
      sorted[key] = record[key];
    }
    return JSON.stringify(sorted);
  } catch {
    return queryKey;
  }
}

/**
 * A feed refresh replaces the list with the latest page. Posts already loaded
 * further down stay underneath that page. Posts newer than that page stay on
 * top when the page is a stale or partial result. A different search replaces
 * the list. An empty refresh keeps what is already on screen.
 * An explicit refresh can drop posts the network no longer returns.
 */
export function keepLoadedFeedPosts<T extends LoadedFeedPost>(
  incoming: T[] | null | undefined,
  previous: T[] | null | undefined,
  listName: string,
  queryKey: string,
  keepNewer = true
): T[] {
  const next = Array.isArray(incoming) ? incoming : [];
  const loaded = Array.isArray(previous) ? previous : [];
  const canonical = canonicalFeedQueryKey(queryKey);
  const priorQuery = lastQueryByList.get(listName);
  const sameQuery = priorQuery === undefined || priorQuery === canonical;
  lastQueryByList.set(listName, canonical);
  if (!sameQuery) return next;
  if (next.length === 0) return loaded;

  const seen = new Set(next.map(postKey));
  const oldest = oldestCreated(next);
  const newest = newestCreated(next);
  const newer: T[] = [];
  if (keepNewer) {
    for (const item of loaded) {
      const key = postKey(item);
      if (seen.has(key)) continue;
      if (typeof item?.created !== 'number' || typeof newest !== 'number') {
        continue;
      }
      if (item.created <= newest) continue;
      seen.add(key);
      newer.push(item);
    }
    newer.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  }

  const older = loaded.filter((item) => {
    const key = postKey(item);
    if (seen.has(key)) return false;
    if (typeof oldest !== 'number' || typeof item?.created !== 'number') {
      return false;
    }
    if (item.created >= oldest) return false;
    seen.add(key);
    return true;
  });
  if (!newer.length && !older.length) return next;
  return newer.concat(next, older);
}

/**
 * The home list effect runs again whenever its fetch callback changes.
 * A phone re-renders that callback often enough to restart the search
 * before the last one finishes. Skip that restart when this query is
 * already on screen.
 */
export function rememberFeedQuery(listName: string, queryKey: string): void {
  if (!listName || !queryKey) return;
  shownFeedQueryByList.set(listName, canonicalFeedQueryKey(queryKey));
}

export function shouldSkipLoadedFeedRefetch(
  listName: string,
  queryKey: string,
  loadedCount: number
): boolean {
  if (!listName || !queryKey || loadedCount <= 0) return false;
  return shownFeedQueryByList.get(listName) === canonicalFeedQueryKey(queryKey);
}

export function resetLoadedFeedQueries(): void {
  lastQueryByList.clear();
  shownFeedQueryByList.clear();
}

/**
 * Rows shown from the last Home page aren't kept under a fresh page: later
 * pages follow on from the fresh one, and there could be a gap between the
 * two. When the fresh page is empty they stay, as anything shown does.
 */
export function keepLoadedFeedPostsAfterSnapshot<T extends LoadedFeedPost>(
  incoming: T[] | null | undefined,
  previous: T[] | null | undefined,
  listName: string,
  queryKey: string,
  keepNewer = true
): T[] {
  const loaded =
    incoming?.length && previous ? withoutSnapshotRows(previous) : previous;
  return keepLoadedFeedPosts(incoming, loaded, listName, queryKey, keepNewer);
}

export function installKeepLoadedFeedPosts(): void {
  const target = globalThis as {
    __torqKeepLoadedFeedPosts?: typeof keepLoadedFeedPosts;
    __torqRememberFeedQuery?: typeof rememberFeedQuery;
    __torqShouldSkipFeedRefetch?: typeof shouldSkipLoadedFeedRefetch;
  };
  target.__torqKeepLoadedFeedPosts = keepLoadedFeedPostsAfterSnapshot;
  target.__torqRememberFeedQuery = rememberFeedQuery;
  target.__torqShouldSkipFeedRefetch = shouldSkipLoadedFeedRefetch;
}
