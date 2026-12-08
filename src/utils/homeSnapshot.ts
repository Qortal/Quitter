/**
 * The last Home page, kept on this device so the next open shows it at once
 * while the fresh search runs (the node lets the browser keep nothing).
 *
 * - Read early in the open and put into qapp-core's list and body cache
 *   before Home's list mounts; Home waits up to 300 ms for it.
 * - The fresh page replaces it whole when it lands: no row from here stays,
 *   so later pages follow on from the fresh one.
 * - A body is only kept on when the fresh row shows the same post (same
 *   change time and size). An edited or deleted post is fetched again.
 * - Saved a few seconds after Home's list changes and when Torq is hidden:
 *   its first 20 rows and the bodies already loaded, up to 8 MB.
 * - Only the All feed: Following depends on the account, which is known
 *   later. After an open that ended on Following, nothing is shown from here.
 */
import { LIST_POSTS_FEED } from '../constants/qdn';
import { HOME_STORE, readFrom, writeTo } from './deviceCache';
import { opensOnHome } from './startupSettled';

export type SnapshotRow = {
  service?: string;
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
  size?: number;
  [field: string]: unknown;
};

type SnapshotBody = { data: unknown; qortalMetadata: SnapshotRow };

export type HomeSnapshot = {
  key: string;
  savedAt: number;
  rows: SnapshotRow[];
  bodies: Record<string, SnapshotBody>;
};

type CacheEntry = { data: unknown; expiry: number } | undefined;

/** qapp-core's stores, as its patched bundle hands them out. */
export type QappStores = {
  useCacheStore: {
    getState(): {
      resourceCache: Record<string, CacheEntry>;
      resourceCacheExpiryDuration?: number;
      setResourceCache(id: string, data: unknown, customExpiry?: number): void;
    };
    setState(
      update: (state: { resourceCache: Record<string, CacheEntry> }) => {
        resourceCache: Record<string, CacheEntry>;
      }
    ): void;
  };
  useListStore: {
    getState(): {
      lists: Record<string, { items?: SnapshotRow[] } | undefined>;
      addList(name: string, items: SnapshotRow[]): void;
    };
    subscribe(
      listener: (
        state: { lists: Record<string, unknown> },
        previous: { lists: Record<string, unknown> }
      ) => void
    ): () => void;
  };
};

declare global {
  // Set by the patched qapp-core.
  var __torqQappStores: QappStores | undefined;
}

export const HOME_SNAPSHOT_ROWS = 20;
export const HOME_SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024;
export const HOME_SNAPSHOT_WAIT_MS = 300;
export const HOME_SNAPSHOT_MAX_AGE_MS = 2 * 24 * 60 * 60_000;
export const HOME_SNAPSHOT_SAVE_DELAY_MS = 4000;
const MAX_BODY_BYTES = 1024 * 1024;
// Until the fresh page says they are current, bodies from here last only a
// short while: a post opened elsewhere meanwhile is fetched again.
const SHOWN_BODY_EXPIRY_MS = 2 * 60_000;
const BODY_EXPIRY_MS = 30 * 60_000;
const FILTER_KEY = 'torq-home-filter';
const SNAPSHOT_KEY = LIST_POSTS_FEED;

const listeners = new Set<() => void>();
/** Rows put on the list from here, dropped when the fresh page lands. */
const shownRows = new WeakSet<object>();
/** Bodies put in the cache from here, by resource key, until confirmed. */
const shownBodies = new Map<string, SnapshotRow>();
let ready = true;
let reading: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let stopWatching: (() => void) | null = null;

function emit() {
  listeners.forEach((listener) => listener());
}

function stores(): QappStores | null {
  return globalThis.__torqQappStores ?? null;
}

export function resourceKey(row: SnapshotRow): string {
  return `${row.service}-${row.name}-${row.identifier}`;
}

/** Home's last feed on this device, so an open that ends on Following shows none. */
export function rememberHomeFilter(filter: 'all' | 'following'): void {
  try {
    localStorage.setItem(FILTER_KEY, filter);
  } catch {
    // Without storage the All feed is assumed.
  }
}

function lastHomeFilter(): string | null {
  try {
    return localStorage.getItem(FILTER_KEY);
  } catch {
    return null;
  }
}

/** False for a moment at the start of an open, while the snapshot is read. */
export function homeSnapshotReady(): boolean {
  return ready;
}

export function subscribeHomeSnapshot(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Opened on Home itself, not on a post or profile. */
function seed(snapshot: HomeSnapshot): void {
  const qapp = stores();
  if (!qapp) return;
  const lists = qapp.useListStore.getState();
  if (lists.lists[LIST_POSTS_FEED]?.items?.length) return;
  const cache = qapp.useCacheStore.getState();
  for (const [key, body] of Object.entries(snapshot.bodies)) {
    if (!body || typeof body !== 'object' || !body.qortalMetadata) continue;
    if (cache.resourceCache[key]) continue;
    cache.setResourceCache(key, body, SHOWN_BODY_EXPIRY_MS);
    shownBodies.set(key, body.qortalMetadata);
  }
  const rows = snapshot.rows.map((row) => ({ ...row }));
  rows.forEach((row) => shownRows.add(row));
  lists.addList(LIST_POSTS_FEED, rows);
}

/**
 * Reads the last Home page and puts it on the list. Call once, early in the
 * open; Home's list waits for it, at most 300 ms.
 */
export function loadHomeSnapshot(): Promise<void> {
  if (reading) return reading;
  watchHomeList();
  if (lastHomeFilter() === 'following' || !opensOnHome()) {
    reading = Promise.resolve();
    return reading;
  }
  ready = false;
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    ready = true;
    emit();
  }, HOME_SNAPSHOT_WAIT_MS);
  reading = readFrom<HomeSnapshot>(HOME_STORE, SNAPSHOT_KEY)
    .then((snapshot) => {
      // Home already started without it: a list arriving now would only
      // get in the way of the search under way.
      if (late || !snapshot || !Array.isArray(snapshot.rows)) return;
      if (!snapshot.rows.length) return;
      if (Date.now() - snapshot.savedAt > HOME_SNAPSHOT_MAX_AGE_MS) return;
      seed(snapshot);
    })
    .catch(() => undefined)
    .finally(() => {
      clearTimeout(timer);
      if (ready) return;
      ready = true;
      emit();
    });
  return reading;
}

/** Rows from the snapshot don't stay under the fresh page. */
export function withoutSnapshotRows<T>(rows: T[]): T[] {
  return rows.filter((row) => !shownRows.has(row as object));
}

/**
 * A feed list has its first fresh page in, or found nothing. Rows shown from
 * the last open don't count: their fresh search is still on its way.
 */
export function feedPageIn(
  rows: unknown[] | undefined,
  loading: boolean | undefined
): boolean {
  if (loading) return false;
  return !rows?.length || withoutSnapshotRows(rows).length > 0;
}

function changeOf(row: SnapshotRow | undefined): string {
  if (!row) return '';
  return `${row.updated ?? row.created ?? ''}:${row.size ?? ''}`;
}

/**
 * Home's fresh page is in: a body from the snapshot stays only where the
 * fresh row shows the same post, and then for as long as any other; the rest
 * are dropped, to be fetched again.
 */
export function checkSnapshotBodies(
  listName: unknown,
  page: readonly SnapshotRow[] | undefined
): void {
  if (listName !== LIST_POSTS_FEED || !shownBodies.size || !page) return;
  const qapp = stores();
  if (!qapp) return;
  const fresh = new Map(page.map((row) => [resourceKey(row), row]));
  const kept = [...shownBodies];
  shownBodies.clear();
  const lasts =
    qapp.useCacheStore.getState().resourceCacheExpiryDuration ?? BODY_EXPIRY_MS;
  qapp.useCacheStore.setState((state) => {
    const resourceCache = { ...state.resourceCache };
    for (const [key, shown] of kept) {
      const entry = resourceCache[key];
      if (!entry) continue;
      if (changeOf(fresh.get(key)) === changeOf(shown)) {
        resourceCache[key] = { ...entry, expiry: Date.now() + lasts };
      } else {
        delete resourceCache[key];
      }
    }
    return { resourceCache };
  });
}

function bodyBytes(body: SnapshotBody): number {
  try {
    return JSON.stringify(body).length;
  } catch {
    return Infinity;
  }
}

/** The first rows of Home and the bodies loaded for them; null when empty. */
export function takeHomeSnapshot(): HomeSnapshot | null {
  const qapp = stores();
  if (!qapp) return null;
  const items = qapp.useListStore.getState().lists[LIST_POSTS_FEED]?.items;
  if (!Array.isArray(items)) return null;
  const rows = withoutSnapshotRows(items).slice(0, HOME_SNAPSHOT_ROWS);
  if (!rows.length) return null;
  const cache = qapp.useCacheStore.getState().resourceCache;
  const bodies: Record<string, SnapshotBody> = {};
  let bytes = 0;
  for (const row of rows) {
    const key = resourceKey(row);
    const body = cache[key]?.data as SnapshotBody | null | false | undefined;
    if (!body || typeof body !== 'object' || !body.data) continue;
    const size = bodyBytes(body);
    if (size > MAX_BODY_BYTES || bytes + size > HOME_SNAPSHOT_MAX_BYTES)
      continue;
    bytes += size;
    bodies[key] = body;
  }
  return {
    key: SNAPSHOT_KEY,
    savedAt: Date.now(),
    rows: rows.map((row) => ({ ...row })),
    bodies,
  };
}

export async function saveHomeSnapshot(): Promise<boolean> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const snapshot = takeHomeSnapshot();
  if (!snapshot) return false;
  return writeTo(HOME_STORE, [snapshot]);
}

function whenIdle(task: () => void) {
  const idle = (
    globalThis as {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number }
      ) => number;
    }
  ).requestIdleCallback;
  if (typeof idle === 'function') idle(task, { timeout: 2000 });
  else task();
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    whenIdle(() => void saveHomeSnapshot());
  }, HOME_SNAPSHOT_SAVE_DELAY_MS);
}

/** Saves a few seconds after Home's list changes, and when Torq is hidden. */
function watchHomeList() {
  if (stopWatching) return;
  const qapp = stores();
  if (!qapp) return;
  const stopList = qapp.useListStore.subscribe((state, previous) => {
    if (state.lists[LIST_POSTS_FEED] !== previous.lists[LIST_POSTS_FEED]) {
      scheduleSave();
    }
  });
  const onHidden = () => {
    if (document.visibilityState === 'hidden') void saveHomeSnapshot();
  };
  const onLeave = () => void saveHomeSnapshot();
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', onLeave);
  stopWatching = () => {
    stopList();
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', onLeave);
  };
}

/** Tests: forget everything held in memory. */
export function resetHomeSnapshot(): void {
  stopWatching?.();
  stopWatching = null;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  shownBodies.clear();
  reading = null;
  ready = true;
  emit();
}
