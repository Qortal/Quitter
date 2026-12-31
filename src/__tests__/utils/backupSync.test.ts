import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createStore } from 'jotai';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  showSuccess: vi.fn(),
}));

vi.mock('../../utils/backupQdn', () => ({
  BACKUP_VERSION: 1,
  findBackupTime: vi.fn(),
  fetchBackup: vi.fn(),
  fetchOldBackups: vi.fn(),
  publishBackup: vi.fn(),
}));

vi.mock('../../utils/bookmarkStorageDB', () => ({
  saveBookmarkStore: vi.fn(),
}));

vi.mock('../../utils/errorLog', () => ({
  recordError: vi.fn(),
}));

import { showSuccess } from 'qapp-core';
import {
  fetchBackup,
  fetchOldBackups,
  findBackupTime,
  publishBackup,
  type TorqBackup,
} from '../../utils/backupQdn';
import {
  BACKUP_RETRY_DELAY,
  createBackupSync,
  type BackupSync,
} from '../../utils/backupSync';
import {
  backupOfferAtom,
  backupStatusAtom,
  type BackupOffer,
} from '../../state/global/backup';
import {
  bookmarksLoadedForAtom,
  bookmarksStoreAtom,
} from '../../state/global/bookmarks';
import {
  notificationPrefsLoadedForAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../../state/global/notifications';
import {
  colorModeAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  trendingEnabledAtom,
} from '../../state/global/settings';
import {
  addBookmark,
  emptyBookmarkStore,
  type BookmarkStore,
} from '../../utils/bookmarkHelpers';
import { saveBookmarkStore } from '../../utils/bookmarkStorageDB';
import { recordError } from '../../utils/errorLog';
import {
  collectSettingsSnapshot,
  defaultSettingsValues,
  type SettingsValues,
} from '../../utils/settingsQdn';
import {
  readSettingsChangedAt,
  SETTINGS_CHANGED_AT_KEY,
} from '../../utils/settingsAtoms';

const NAME = 'alice';
const START = 1_000_000;
const ops = { hashString: vi.fn(async (value: string) => `${value}_HASH`) };

type Store = ReturnType<typeof createStore>;

/** A device signed in as alice, with its bookmarks and alerts read. */
function makeStore(bookmarks: BookmarkStore = emptyBookmarkStore()): Store {
  const store = createStore();
  store.set(bookmarksStoreAtom, bookmarks);
  store.set(bookmarksLoadedForAtom, NAME);
  store.set(notificationPrefsLoadedForAtom, NAME);
  return store;
}

const syncs: BackupSync[] = [];

function start(
  store: Store,
  {
    auto = true,
    whenReady = (task: () => void) => {
      task();
      return () => undefined;
    },
  }: {
    auto?: boolean;
    whenReady?: (task: () => void) => () => void;
  } = {}
): BackupSync {
  const sync = createBackupSync({
    store,
    name: NAME,
    identifierOperations: ops,
    auto,
    whenReady,
  });
  syncs.push(sync);
  return sync;
}

/** Lets the backup's reads and saves run their course. */
async function settled() {
  for (let i = 0; i < 10; i += 1) await vi.advanceTimersByTimeAsync(0);
}

const statusOf = (store: Store) => store.get(backupStatusAtom);
const offerOf = (store: Store) => store.get(backupOfferAtom);
const offer = (
  settings: boolean,
  bookmarks: boolean,
  first = false
): BackupOffer => ({ settings, bookmarks, first });

// Long enough for anything that would save by itself to have done so.
const LATER = 10 * 60_000;

const snapshot = (values: Partial<SettingsValues>, updatedAt: number) =>
  collectSettingsSnapshot({ ...defaultSettingsValues(), ...values }, updatedAt);

const backupOf = (
  settings: TorqBackup['settings'],
  bookmarks: TorqBackup['bookmarks'],
  savedAt = 300
): TorqBackup => ({ version: 1, savedAt, settings, bookmarks });

function hasBackup(backup: TorqBackup | null) {
  vi.mocked(findBackupTime).mockResolvedValue(backup ? backup.savedAt : null);
  vi.mocked(fetchBackup).mockResolvedValue(backup);
}

const published = () =>
  vi.mocked(publishBackup).mock.calls.map(([, backup]) => backup);

const bookmarked = (store: Store, id: string) =>
  store.set(
    bookmarksStoreAtom,
    addBookmark(store.get(bookmarksStoreAtom), 'bob', id, Date.now())
  );

describe('createBackupSync', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(START);
    localStorage.clear();
    vi.mocked(publishBackup).mockResolvedValue(undefined);
    vi.mocked(saveBookmarkStore).mockResolvedValue(undefined);
    vi.mocked(fetchOldBackups).mockResolvedValue(null);
    hasBackup(null);
  });

  afterEach(() => {
    syncs.splice(0).forEach((sync) => sync.stop());
    vi.useRealTimers();
    localStorage.clear();
  });

  it('brings in newer settings from the backup as Torq opens, and offers nothing', async () => {
    localStorage.setItem(SETTINGS_CHANGED_AT_KEY, '100');
    const store = makeStore();
    hasBackup(backupOf(snapshot({ hiddenWords: ['spam'] }, 200), null));

    start(store);
    await settled();

    expect(store.get(hiddenWordsAtom)).toEqual(['spam']);
    expect(readSettingsChangedAt()).toBe(200);
    expect(showSuccess).toHaveBeenCalledWith(
      'Settings restored from your backup'
    );
    expect(statusOf(store)).toEqual({ state: 'saved', at: 300 });
    expect(offerOf(store)).toBeNull();

    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();
  });

  it('keeps newer settings here, and offers to save them', async () => {
    localStorage.setItem(SETTINGS_CHANGED_AT_KEY, '500');
    const store = makeStore();
    store.set(hiddenWordsAtom, ['mine']);
    hasBackup(backupOf(snapshot({ hiddenWords: ['old'] }, 200), null));

    const sync = start(store);
    await settled();

    expect(store.get(hiddenWordsAtom)).toEqual(['mine']);
    expect(showSuccess).not.toHaveBeenCalled();
    expect(statusOf(store)).toEqual({ state: 'pending', at: 300 });
    expect(offerOf(store)).toEqual(offer(true, false));

    // Saving is a publish Hub asks about, so it waits to be asked for.
    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();

    await expect(sync.saveNow()).resolves.toBe(true);
    await settled();

    expect(publishBackup).toHaveBeenCalledWith(
      NAME,
      expect.objectContaining({
        version: 1,
        savedAt: START + LATER,
        settings: expect.objectContaining({
          hiddenWords: ['mine'],
          updatedAt: 500,
        }),
        bookmarks: emptyBookmarkStore(),
      }),
      ops
    );
    expect(statusOf(store)).toEqual({ state: 'saved', at: START + LATER });
    expect(offerOf(store)).toBeNull();
  });

  it('offers changes the moment they happen, and saves them all in one go', async () => {
    const store = makeStore();
    hasBackup(backupOf(snapshot({}, 1), emptyBookmarkStore()));
    const sync = start(store);
    await settled();
    expect(statusOf(store)).toEqual({ state: 'saved', at: 300 });
    expect(offerOf(store)).toBeNull();

    store.set(trendingEnabledAtom, true);
    expect(statusOf(store)).toEqual({ state: 'pending', at: 300 });
    expect(offerOf(store)).toEqual(offer(true, false));

    bookmarked(store, 'POST_1');
    expect(offerOf(store)).toEqual(offer(true, true));
    store.set(hiddenUsersAtom, ['carol']);
    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();

    await expect(sync.saveNow()).resolves.toBe(true);
    await settled();

    expect(published()).toHaveLength(1);
    expect(published()[0]).toMatchObject({
      settings: {
        trendingEnabled: true,
        hiddenUsers: ['carol'],
        updatedAt: START,
      },
      bookmarks: {
        bookmarks: [expect.objectContaining({ id: 'bob::POST_1' })],
      },
    });
    expect(statusOf(store)).toEqual({ state: 'saved', at: START + LATER });
    expect(offerOf(store)).toBeNull();
  });

  it('offers a new bookmark at once on a device with nothing backed up', async () => {
    const store = makeStore();

    start(store);
    await settled();

    expect(fetchOldBackups).toHaveBeenCalledWith(NAME, ops);
    expect(statusOf(store)).toEqual({ state: 'none' });
    expect(offerOf(store)).toBeNull();

    bookmarked(store, 'POST_1');
    expect(statusOf(store)).toEqual({ state: 'pending', at: null });
    expect(offerOf(store)).toEqual(offer(false, true, true));

    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();
  });

  it('brings the old public backups over, and offers them for the first sealed one', async () => {
    const store = makeStore();
    const oldBookmarks = {
      ...addBookmark(emptyBookmarkStore(), 'dan', 'POST_9', 60),
      updatedAt: 60,
    };
    vi.mocked(fetchOldBackups).mockResolvedValue(
      backupOf(snapshot({ hiddenWords: ['old-word'] }, 50), oldBookmarks, 0)
    );

    const sync = start(store);
    await settled();

    expect(store.get(hiddenWordsAtom)).toEqual(['old-word']);
    expect(store.get(bookmarksStoreAtom)).toEqual(oldBookmarks);
    expect(saveBookmarkStore).toHaveBeenCalledWith(NAME, oldBookmarks);
    expect(statusOf(store)).toEqual({ state: 'pending', at: null });
    expect(offerOf(store)).toEqual(offer(true, true, true));

    await sync.saveNow();
    expect(published()).toEqual([
      expect.objectContaining({
        settings: expect.objectContaining({
          hiddenWords: ['old-word'],
          updatedAt: 50,
        }),
        bookmarks: oldBookmarks,
      }),
    ]);
  });

  it('keeps bookmarks made while the backup was read', async () => {
    const store = makeStore({
      ...addBookmark(emptyBookmarkStore(), 'bob', 'HERE', 1),
      updatedAt: 10,
    });
    let answer: (time: number | null) => void = () => undefined;
    vi.mocked(findBackupTime).mockReturnValue(
      new Promise((resolve) => (answer = resolve))
    );
    vi.mocked(fetchBackup).mockResolvedValue(
      backupOf(snapshot({}, 1), {
        ...addBookmark(emptyBookmarkStore(), 'bob', 'THERE', 2),
        updatedAt: 20,
      })
    );

    start(store);
    await settled();
    bookmarked(store, 'NEW');
    answer(300);
    await settled();

    expect(
      store
        .get(bookmarksStoreAtom)
        .bookmarks.map((bookmark) => bookmark.postIdentifier)
        .sort()
    ).toEqual(['HERE', 'NEW', 'THERE']);
  });

  it('offers nothing while the backup cannot be read, and looks again later', async () => {
    const store = makeStore();
    store.set(hiddenWordsAtom, ['mine']);
    vi.mocked(findBackupTime).mockRejectedValueOnce(new Error('timeout'));

    start(store);
    await settled();

    expect(statusOf(store)).toEqual({ state: 'failed', at: null });
    expect(recordError).toHaveBeenCalledTimes(1);
    // A change can't be saved over a backup that wasn't read.
    store.set(trendingEnabledAtom, true);
    expect(statusOf(store)).toEqual({ state: 'failed', at: null });
    expect(offerOf(store)).toBeNull();
    await vi.advanceTimersByTimeAsync(BACKUP_RETRY_DELAY - 1);
    expect(findBackupTime).toHaveBeenCalledTimes(1);

    hasBackup(backupOf(snapshot({ hiddenWords: ['theirs'] }, 200), null));
    await vi.advanceTimersByTimeAsync(1);
    await settled();

    expect(findBackupTime).toHaveBeenCalledTimes(2);
    // Settings from before changes were timed count as this device's latest.
    expect(store.get(hiddenWordsAtom)).toEqual(['mine']);
    expect(statusOf(store)).toEqual({ state: 'pending', at: 300 });
    expect(offerOf(store)).toEqual(offer(true, false));
    expect(publishBackup).not.toHaveBeenCalled();
  });

  it('hides the offer after a decline in Hub, until the next change', async () => {
    const store = makeStore();
    hasBackup(backupOf(snapshot({}, 1), emptyBookmarkStore()));
    vi.mocked(publishBackup).mockRejectedValueOnce(
      new Error('User declined request')
    );
    const sync = start(store);
    await settled();

    store.set(trendingEnabledAtom, true);
    await expect(sync.saveNow()).resolves.toBe(false);

    expect(statusOf(store)).toEqual({ state: 'declined', at: 300 });
    expect(offerOf(store)).toBeNull();
    expect(recordError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).toHaveBeenCalledTimes(1);

    store.set(hiddenWordsAtom, ['spam']);
    expect(statusOf(store)).toEqual({ state: 'pending', at: 300 });
    expect(offerOf(store)).toEqual(offer(true, false));

    await expect(sync.saveNow()).resolves.toBe(true);
    expect(publishBackup).toHaveBeenCalledTimes(2);
    expect(statusOf(store).state).toBe('saved');
  });

  it('keeps the offer up after a failed save, and tries again only when asked', async () => {
    const store = makeStore();
    hasBackup(backupOf(snapshot({}, 1), emptyBookmarkStore()));
    vi.mocked(publishBackup).mockRejectedValueOnce(new Error('node offline'));
    const sync = start(store);
    await settled();

    store.set(trendingEnabledAtom, true);
    await expect(sync.saveNow()).resolves.toBe(false);

    expect(statusOf(store)).toEqual({ state: 'failed', at: 300 });
    expect(offerOf(store)).toEqual(offer(true, false));
    expect(recordError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3 * BACKUP_RETRY_DELAY);
    expect(publishBackup).toHaveBeenCalledTimes(1);

    await expect(sync.saveNow()).resolves.toBe(true);
    expect(statusOf(store).state).toBe('saved');
    expect(offerOf(store)).toBeNull();
  });

  it('hides a dismissed offer until something else changes', async () => {
    const store = makeStore();
    hasBackup(backupOf(snapshot({}, 1), emptyBookmarkStore()));
    const sync = start(store);
    await settled();

    store.set(trendingEnabledAtom, true);
    sync.dismissOffer();

    expect(offerOf(store)).toBeNull();
    // Still not backed up, which Settings and Bookmarks go on saying.
    expect(statusOf(store)).toEqual({ state: 'pending', at: 300 });
    await vi.advanceTimersByTimeAsync(LATER);
    expect(offerOf(store)).toBeNull();
    expect(publishBackup).not.toHaveBeenCalled();

    bookmarked(store, 'POST_1');
    expect(offerOf(store)).toEqual(offer(true, true));

    // Back to what was dismissed: hidden again.
    store.set(bookmarksStoreAtom, emptyBookmarkStore());
    expect(offerOf(store)).toBeNull();

    // Back as the backup has it, then the same change again: offered.
    store.set(trendingEnabledAtom, false);
    expect(statusOf(store)).toEqual({ state: 'saved', at: 300 });
    store.set(trendingEnabledAtom, true);
    expect(offerOf(store)).toEqual(offer(true, false));
  });

  it('reads and offers nothing by itself while turned off, yet backs up when asked', async () => {
    const store = makeStore();
    const sync = start(store, { auto: false });
    await settled();

    expect(statusOf(store)).toEqual({ state: 'off', at: null });
    expect(findBackupTime).not.toHaveBeenCalled();
    expect(fetchOldBackups).not.toHaveBeenCalled();

    store.set(trendingEnabledAtom, true);
    bookmarked(store, 'POST_1');
    expect(offerOf(store)).toBeNull();
    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();
    expect(statusOf(store)).toEqual({ state: 'off', at: null });

    await expect(sync.saveNow()).resolves.toBe(true);
    await settled();
    expect(published()[0].settings).toMatchObject({ trendingEnabled: true });
    expect(statusOf(store)).toEqual({ state: 'off', at: START + LATER });
    expect(offerOf(store)).toBeNull();
  });

  it('puts the backup in place on Restore, leaving light or dark as it is', async () => {
    localStorage.setItem(SETTINGS_CHANGED_AT_KEY, String(START));
    const theirs = {
      ...addBookmark(emptyBookmarkStore(), 'carol', 'THEIRS', 1),
      updatedAt: 100,
    };
    const store = makeStore({
      ...addBookmark(emptyBookmarkStore(), 'bob', 'MINE', 1),
      updatedAt: START,
    });
    store.set(hiddenWordsAtom, ['mine']);
    store.set(colorModeAtom, 'light');
    hasBackup(backupOf(snapshot({ hiddenWords: ['theirs'] }, 100), theirs));
    const sync = start(store);
    await settled();
    // Older than what's here, so left out as Torq opened.
    expect(store.get(hiddenWordsAtom)).toEqual(['mine']);
    expect(statusOf(store).state).toBe('pending');
    expect(offerOf(store)).toEqual(offer(true, true));

    await expect(sync.restore()).resolves.toBe('restored');
    await settled();

    expect(store.get(hiddenWordsAtom)).toEqual(['theirs']);
    expect(store.get(bookmarksStoreAtom)).toEqual(theirs);
    expect(saveBookmarkStore).toHaveBeenCalledWith(NAME, theirs);
    expect(store.get(colorModeAtom)).toBe('light');
    expect(readSettingsChangedAt()).toBe(100);
    expect(statusOf(store)).toEqual({ state: 'saved', at: 300 });
    expect(offerOf(store)).toBeNull();
    await vi.advanceTimersByTimeAsync(LATER);
    expect(publishBackup).not.toHaveBeenCalled();
  });

  it('restores from the old public backups when there is no sealed one', async () => {
    const store = makeStore();
    vi.mocked(fetchOldBackups).mockResolvedValue(
      backupOf(snapshot({ hiddenUsers: ['carol'] }, 50), null, 0)
    );
    const sync = start(store, { auto: false });

    await expect(sync.restore()).resolves.toBe('restored');

    expect(store.get(hiddenUsersAtom)).toEqual(['carol']);
  });

  it('says when there is nothing to restore', async () => {
    const store = makeStore();
    const sync = start(store, { auto: false });

    await expect(sync.restore()).resolves.toBe('none');
    expect(fetchOldBackups).toHaveBeenCalledWith(NAME, ops);
  });

  it('passes on a backup it cannot read when asked to restore', async () => {
    const store = makeStore();
    vi.mocked(findBackupTime).mockResolvedValue(300);
    vi.mocked(fetchBackup).mockRejectedValue(new Error('Unable to decrypt'));
    const sync = start(store, { auto: false });

    await expect(sync.restore()).rejects.toThrow('Unable to decrypt');
    expect(store.get(hiddenWordsAtom)).toEqual([]);
  });

  it('takes alerts and sound read as Torq opens for what was there, not a change', async () => {
    const store = makeStore();
    store.set(notificationPrefsLoadedForAtom, null);

    start(store);
    await settled();
    expect(findBackupTime).not.toHaveBeenCalled();

    // Read from the device's database.
    store.set(notificationSoundEnabledAtom, false);
    store.set(notificationPrefsLoadedForAtom, NAME);
    await settled();

    expect(findBackupTime).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SETTINGS_CHANGED_AT_KEY)).toBeNull();

    store.set(notificationSnackbarEnabledAtom, false);
    expect(readSettingsChangedAt()).toBe(START);
  });

  it('does nothing more once stopped, and takes its offer away', async () => {
    const store = makeStore();
    hasBackup(backupOf(snapshot({}, 1), emptyBookmarkStore()));
    const sync = start(store);
    await settled();
    store.set(trendingEnabledAtom, true);
    expect(offerOf(store)).toEqual(offer(true, false));

    sync.stop();
    expect(offerOf(store)).toBeNull();
    bookmarked(store, 'POST_1');
    await vi.advanceTimersByTimeAsync(LATER);

    expect(offerOf(store)).toBeNull();
    expect(publishBackup).not.toHaveBeenCalled();
  });
});
