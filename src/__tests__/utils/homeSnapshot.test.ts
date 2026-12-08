import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { LIST_POSTS_FEED } from '../../constants/qdn';
import {
  HOME_SNAPSHOT_MAX_AGE_MS,
  HOME_SNAPSHOT_SAVE_DELAY_MS,
  HOME_SNAPSHOT_WAIT_MS,
  checkSnapshotBodies,
  feedPageIn,
  homeSnapshotReady,
  loadHomeSnapshot,
  rememberHomeFilter,
  resetHomeSnapshot,
  saveHomeSnapshot,
  type HomeSnapshot,
  type QappStores,
  type SnapshotRow,
} from '../../utils/homeSnapshot';
import {
  HOME_STORE,
  readFrom,
  resetDeviceCache,
  writeTo,
} from '../../utils/deviceCache';
import {
  keepLoadedFeedPostsAfterSnapshot,
  resetLoadedFeedQueries,
} from '../../utils/keepLoadedFeedPosts';

type CacheEntry = { data: unknown; expiry: number };
type CacheState = {
  resourceCache: Record<string, CacheEntry | undefined>;
  resourceCacheExpiryDuration: number;
  setResourceCache(id: string, data: unknown, customExpiry?: number): void;
};
type ListState = {
  lists: Record<string, { items: SnapshotRow[] } | undefined>;
  addList(name: string, items: SnapshotRow[]): void;
};

/** A small stand-in for qapp-core's zustand stores. */
function makeStore<S extends object>(
  init: (set: (part: Partial<S>) => void) => S
) {
  const listeners = new Set<(state: S, previous: S) => void>();
  let state: S;
  const set = (part: Partial<S>) => {
    const previous = state;
    state = { ...state, ...part };
    listeners.forEach((listener) => listener(state, previous));
  };
  state = init(set);
  return {
    getState: () => state,
    setState: (update: (current: S) => Partial<S>) => set(update(state)),
    subscribe: (listener: (state: S, previous: S) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function freshStores() {
  const useCacheStore = makeStore<CacheState>((set) => ({
    resourceCache: {},
    resourceCacheExpiryDuration: 30 * 60_000,
    setResourceCache: (id, data, customExpiry) =>
      set({
        resourceCache: {
          ...useCacheStore.getState().resourceCache,
          [id]: { data, expiry: Date.now() + (customExpiry || 30 * 60_000) },
        },
      }),
  }));
  const useListStore = makeStore<ListState>((set) => ({
    lists: {},
    addList: (name, items) =>
      set({
        lists: { ...useListStore.getState().lists, [name]: { items } },
      }),
  }));
  globalThis.__torqQappStores = {
    useCacheStore,
    useListStore,
  } as unknown as QappStores;
  return { useCacheStore, useListStore };
}

function row(id: string, created: number, extra: Partial<SnapshotRow> = {}) {
  return {
    service: 'DOCUMENT',
    name: 'Ann',
    identifier: id,
    created,
    size: 500,
    ...extra,
  };
}

const keyOf = (item: SnapshotRow) =>
  `${item.service}-${item.name}-${item.identifier}`;

function body(item: SnapshotRow, text = `post ${item.identifier}`) {
  return { data: { text }, qortalMetadata: item };
}

/** Last open: Home showed these rows, with bodies for some. */
async function lastOpenShowed(rows: SnapshotRow[], withBodies: SnapshotRow[]) {
  const stores = freshStores();
  for (const item of withBodies) {
    stores.useCacheStore.getState().setResourceCache(keyOf(item), body(item));
  }
  stores.useListStore.getState().addList(LIST_POSTS_FEED, rows);
  expect(await saveHomeSnapshot()).toBe(true);
}

async function nextOpen() {
  resetHomeSnapshot();
  resetDeviceCache();
  const stores = freshStores();
  await loadHomeSnapshot();
  return stores;
}

describe('the last Home page kept on this device', () => {
  beforeEach(() => {
    resetHomeSnapshot();
    resetDeviceCache();
    resetLoadedFeedQueries();
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetHomeSnapshot();
    resetDeviceCache();
    delete globalThis.__torqQappStores;
    window.history.replaceState({}, '', '/');
  });

  it('shows it at once on the next open, before the search', async () => {
    const rows = [row('p2', 200), row('p1', 100)];
    await lastOpenShowed(rows, [rows[0]]);

    const stores = await nextOpen();

    expect(homeSnapshotReady()).toBe(true);
    const shown = stores.useListStore.getState().lists[LIST_POSTS_FEED]?.items;
    expect(shown?.map((item) => item.identifier)).toEqual(['p2', 'p1']);
    const cached = stores.useCacheStore.getState().resourceCache;
    expect(cached[keyOf(rows[0])]?.data).toEqual(body(rows[0]));
    // Only for a short while, until the fresh page vouches for it.
    expect(cached[keyOf(rows[0])]!.expiry).toBeLessThanOrEqual(
      Date.now() + 2 * 60_000
    );
    expect(cached[keyOf(rows[1])]).toBeUndefined();
  });

  it('tells a fresh first page from the rows kept from the last open', async () => {
    await lastOpenShowed([row('p2', 200), row('p1', 100)], []);
    const stores = await nextOpen();
    const shown = stores.useListStore.getState().lists[LIST_POSTS_FEED]!.items;

    expect(feedPageIn(shown, false)).toBe(false);
    expect(feedPageIn([row('p9', 900)], true)).toBe(false);
    expect(feedPageIn([row('p9', 900), ...shown], false)).toBe(true);
    // A search that found nothing is in too.
    expect(feedPageIn([], false)).toBe(true);
    expect(feedPageIn(undefined, false)).toBe(true);
  });

  it('lets the fresh page replace it whole, so later pages follow on', async () => {
    await lastOpenShowed([row('p2', 200), row('p1', 100)], []);
    const stores = await nextOpen();
    const shown = stores.useListStore.getState().lists[LIST_POSTS_FEED]!.items;

    // Many posts since: the fresh page ends after the snapshot's newest.
    const fresh = [row('p9', 900), row('p8', 800)];
    expect(
      keepLoadedFeedPostsAfterSnapshot(fresh, shown, LIST_POSTS_FEED, '{}')
    ).toEqual(fresh);
    // A search that found nothing leaves what is shown.
    expect(
      keepLoadedFeedPostsAfterSnapshot([], shown, LIST_POSTS_FEED, '{}')
    ).toEqual(shown);
  });

  it('keeps a body only where the fresh row shows the same post', async () => {
    const same = row('same', 300, { updated: 310 });
    const edited = row('edited', 200, { updated: 210 });
    const deleted = row('deleted', 100);
    await lastOpenShowed([same, edited, deleted], [same, edited, deleted]);
    const stores = await nextOpen();

    checkSnapshotBodies(LIST_POSTS_FEED, [
      { ...same },
      { ...edited, updated: 290, size: 640 },
      { ...deleted, updated: 400, size: 32 },
    ]);

    const cached = stores.useCacheStore.getState().resourceCache;
    expect(cached[keyOf(same)]?.data).toEqual(body(same));
    expect(cached[keyOf(same)]!.expiry).toBeGreaterThan(
      Date.now() + 20 * 60_000
    );
    expect(cached[keyOf(edited)]).toBeUndefined();
    expect(cached[keyOf(deleted)]).toBeUndefined();
  });

  it('drops a body the fresh page leaves out', async () => {
    const gone = row('gone', 100);
    await lastOpenShowed([gone], [gone]);
    const stores = await nextOpen();

    checkSnapshotBodies(LIST_POSTS_FEED, [row('other', 500)]);

    expect(
      stores.useCacheStore.getState().resourceCache[keyOf(gone)]
    ).toBeUndefined();
  });

  it('shows nothing after an open that ended on Following', async () => {
    await lastOpenShowed([row('p1', 100)], []);
    rememberHomeFilter('following');

    const stores = await nextOpen();

    expect(
      stores.useListStore.getState().lists[LIST_POSTS_FEED]
    ).toBeUndefined();
  });

  it('shows nothing when Torq opens on a post or profile', async () => {
    await lastOpenShowed([row('p1', 100)], []);
    window.history.replaceState({}, '', '/user/Ann');

    const stores = await nextOpen();

    expect(
      stores.useListStore.getState().lists[LIST_POSTS_FEED]
    ).toBeUndefined();
  });

  it('shows nothing from a snapshot more than two days old', async () => {
    const old: HomeSnapshot = {
      key: LIST_POSTS_FEED,
      savedAt: Date.now() - HOME_SNAPSHOT_MAX_AGE_MS - 1000,
      rows: [row('p1', 100)],
      bodies: {},
    };
    await writeTo(HOME_STORE, [old]);

    const stores = await nextOpen();

    expect(
      stores.useListStore.getState().lists[LIST_POSTS_FEED]
    ).toBeUndefined();
  });

  it('waits at most 300 ms for it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    freshStores();
    // A database that never answers.
    globalThis.indexedDB = { open: () => ({}) } as unknown as IDBFactory;

    void loadHomeSnapshot();
    expect(homeSnapshotReady()).toBe(false);
    vi.advanceTimersByTime(HOME_SNAPSHOT_WAIT_MS);
    expect(homeSnapshotReady()).toBe(true);
  });

  it('saves the first 20 rows and the bodies already loaded', async () => {
    const rows = Array.from({ length: 25 }, (_, index) =>
      row(`p${index}`, 1000 - index)
    );
    const huge = { ...rows[1] };
    const stores = freshStores();
    const cache = stores.useCacheStore.getState();
    cache.setResourceCache(keyOf(rows[0]), body(rows[0]));
    cache.setResourceCache(keyOf(huge), body(huge, 'x'.repeat(1_100_000)));
    cache.setResourceCache(keyOf(rows[2]), false);
    cache.setResourceCache(keyOf(rows[22]), body(rows[22]));
    stores.useListStore.getState().addList(LIST_POSTS_FEED, rows);

    await saveHomeSnapshot();

    const saved = await readFrom<HomeSnapshot>(HOME_STORE, LIST_POSTS_FEED);
    expect(saved?.rows).toHaveLength(20);
    expect(Object.keys(saved?.bodies ?? {})).toEqual([keyOf(rows[0])]);
  });

  it('saves a few seconds after Home’s list changes', async () => {
    const stores = freshStores();
    await loadHomeSnapshot();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    stores.useListStore.getState().addList(LIST_POSTS_FEED, [row('p1', 100)]);
    await vi.advanceTimersByTimeAsync(HOME_SNAPSHOT_SAVE_DELAY_MS);
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 20));

    const saved = await readFrom<HomeSnapshot>(HOME_STORE, LIST_POSTS_FEED);
    expect(saved?.rows.map((item) => item.identifier)).toEqual(['p1']);
  });
});
