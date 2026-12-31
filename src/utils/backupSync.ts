import type { createStore } from 'jotai';
import { showSuccess } from 'qapp-core';
import {
  backupOfferAtom,
  backupStatusAtom,
  type BackupOffer,
  type BackupStatus,
} from '../state/global/backup';
import {
  bookmarksLoadedForAtom,
  bookmarksStoreAtom,
} from '../state/global/bookmarks';
import { notificationPrefsLoadedForAtom } from '../state/global/notifications';
import {
  BACKUP_VERSION,
  fetchBackup,
  fetchOldBackups,
  findBackupTime,
  publishBackup,
  type TorqBackup,
} from './backupQdn';
import {
  bookmarkStoreFingerprint,
  EMPTY_BOOKMARK_FINGERPRINT,
  mergeBookmarkStores,
  selectBookmarkStore,
  type BookmarkStore,
} from './bookmarkHelpers';
import { saveBookmarkStore } from './bookmarkStorageDB';
import { collectSettingsSnapshot, defaultSettingsValues } from './settingsQdn';
import {
  readSettings,
  readSettingsChangedAt,
  settingsFingerprint,
  subscribeSettings,
  writeSettings,
  writeSettingsChangedAt,
} from './settingsAtoms';
import { isHubDecline } from './hubDecline';
import { recordError } from './errorLog';
import type { QappIdentifierOperations } from './qappTypes';

type Store = ReturnType<typeof createStore>;

/** A look at the backup that failed is tried again after this. */
export const BACKUP_RETRY_DELAY = 120_000;
const MAX_RETRIES = 3;

const DEFAULT_SETTINGS = settingsFingerprint(defaultSettingsValues());

export interface BackupSync {
  /** Saves everything here now, whatever is known of the backup. */
  saveNow(): Promise<boolean>;
  /** Hides the offer to save until something else changes. */
  dismissOffer(): void;
  /**
   * Puts the backup's settings and bookmarks in place of these. Throws when
   * it can't be read; 'none' when the name has none.
   */
  restore(): Promise<'restored' | 'none'>;
  stop(): void;
}

interface BackupSyncOptions {
  store: Store;
  name: string;
  identifierOperations: Pick<QappIdentifierOperations, 'hashString'>;
  /** Off, the backup isn't read, and changes aren't offered for saving. */
  auto: boolean;
  /** Runs a task once the app's start is done (see afterStartup). */
  whenReady: (task: () => void) => () => void;
}

const sameOffer = (a: BackupOffer | null, b: BackupOffer | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.settings === b.settings &&
    a.bookmarks === b.bookmarks &&
    a.first === b.first);

/**
 * Keeps one name's backup in step with this device. At start it reads the
 * backup and brings in whatever is newer there. After that, whatever here
 * differs from the backup is offered for saving, all in one save. Every
 * save is a publish that Hub asks about, so none happens unasked.
 */
export function createBackupSync({
  store,
  name,
  identifierOperations,
  auto,
  whenReady,
}: BackupSyncOptions): BackupSync {
  let stopped = false;
  // The backup has been read, so changes are measured against it.
  let checked = false;
  let savedAt: number | null = null;
  // What the backup holds; anything else here waits to be saved. Before a
  // first backup that is the defaults, so a new device offers nothing.
  let savedSettings = DEFAULT_SETTINGS;
  let savedBookmarks = EMPTY_BOOKMARK_FINGERPRINT;
  let localSettings = settingsFingerprint(readSettings(store));
  // Bookmarks as this device had them, and whether they changed before
  // the backup was read.
  let loadedBookmarks: BookmarkStore | null = null;
  let changedWhileReading = false;
  // Set while the backup's values go in, which aren't changes to save.
  let applying = false;
  let saving: Promise<boolean> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;
  // What was here when the offer was dismissed or declined: it stays
  // hidden until something changes.
  let dismissed: string | null = null;
  let stopWatching: () => void = () => undefined;
  let stopWaiting: () => void = () => undefined;

  const setStatus = (status: BackupStatus) => {
    if (!stopped) store.set(backupStatusAtom, status);
  };

  const setOffer = (offer: BackupOffer | null) => {
    if (stopped || sameOffer(store.get(backupOfferAtom), offer)) return;
    store.set(backupOfferAtom, offer);
  };

  const currentBookmarks = (): BookmarkStore | null =>
    store.get(bookmarksLoadedForAtom) === name
      ? store.get(bookmarksStoreAtom)
      : null;

  const bookmarksReady = (): Promise<BookmarkStore> => {
    const ready = currentBookmarks();
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve) => {
      const stop = store.sub(bookmarksLoadedForAtom, () => {
        const loaded = currentBookmarks();
        if (!loaded) return;
        stop();
        resolve(loaded);
      });
    });
  };

  // Alerts and sound are read from the device's database as Torq opens.
  const prefsReady = (): Promise<void> => {
    const loaded = () => store.get(notificationPrefsLoadedForAtom) === name;
    if (loaded()) return Promise.resolve();
    return new Promise((resolve) => {
      const stop = store.sub(notificationPrefsLoadedForAtom, () => {
        if (!loaded()) return;
        stop();
        resolve();
      });
      stopWaiting = stop;
    });
  };

  /** What here differs from the backup, and a key for all of it. */
  const unsaved = () => {
    const settingsNow = settingsFingerprint(readSettings(store));
    const bookmarks = currentBookmarks();
    const marksNow = bookmarks ? bookmarkStoreFingerprint(bookmarks) : null;
    const settings = settingsNow !== savedSettings;
    const marks = marksNow !== null && marksNow !== savedBookmarks;
    return {
      settings,
      bookmarks: marks,
      any: settings || marks,
      key: `${settingsNow}\n${marksNow}`,
    };
  };

  const restingStatus = (): BackupStatus => {
    if (!auto) return { state: 'off', at: savedAt };
    return savedAt === null
      ? { state: 'none' }
      : { state: 'saved', at: savedAt };
  };

  const retryLater = (task: () => void) => {
    if (retries >= MAX_RETRIES) return;
    retries += 1;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      task();
    }, BACKUP_RETRY_DELAY);
  };

  /** After a change, a save or a look at the backup: an offer, or rest. */
  const settle = () => {
    if (stopped || saving) return;
    if (!auto) {
      setOffer(null);
      setStatus(restingStatus());
      return;
    }
    if (!checked) return;
    const now = unsaved();
    if (!now.any) {
      dismissed = null;
      setOffer(null);
      setStatus(restingStatus());
      return;
    }
    setStatus({ state: 'pending', at: savedAt });
    setOffer(
      now.key === dismissed
        ? null
        : {
            settings: now.settings,
            bookmarks: now.bookmarks,
            first: savedAt === null,
          }
    );
  };

  /** The backup's values where they're newer, the rest left as it is. */
  const bringIn = (backup: TorqBackup | null, sealed: boolean) => {
    let settingsBack = false;
    applying = true;
    try {
      const theirs = backup?.settings ?? null;
      if (
        theirs &&
        settingsFingerprint(theirs) !== localSettings &&
        theirs.updatedAt > readSettingsChangedAt()
      ) {
        writeSettings(store, theirs);
        writeSettingsChangedAt(theirs.updatedAt);
        settingsBack = true;
      }
      localSettings = settingsFingerprint(readSettings(store));
      if (sealed && theirs) savedSettings = settingsFingerprint(theirs);

      const theirBookmarks = backup?.bookmarks ?? null;
      const current = currentBookmarks();
      if (current && loadedBookmarks) {
        const newer = selectBookmarkStore(loadedBookmarks, theirBookmarks);
        // Bookmarks made while the backup was read go on top of it.
        const next =
          newer === loadedBookmarks
            ? current
            : changedWhileReading
              ? mergeBookmarkStores(newer, current)
              : newer;
        if (next !== current) {
          store.set(bookmarksStoreAtom, next);
          void saveBookmarkStore(name, next).catch((error) =>
            recordError(error, 'Keep bookmarks')
          );
        }
      }
      if (sealed && theirBookmarks) {
        savedBookmarks = bookmarkStoreFingerprint(theirBookmarks);
      }
    } finally {
      applying = false;
    }
    if (settingsBack) showSuccess('Settings restored from your backup');
  };

  const check = async () => {
    if (stopped) return;
    setStatus({ state: 'checking', at: savedAt });
    loadedBookmarks = await bookmarksReady();
    if (stopped) return;
    let backup: TorqBackup | null;
    let sealed = false;
    try {
      const time = await findBackupTime(name, identifierOperations);
      if (time === null) {
        backup = await fetchOldBackups(name, identifierOperations);
      } else {
        backup = await fetchBackup(name, identifierOperations);
        sealed = backup !== null;
        savedAt = backup?.savedAt || time;
      }
    } catch (error) {
      if (stopped) return;
      recordError(error, 'Read backup');
      setStatus({ state: 'failed', at: savedAt });
      retryLater(() => void check());
      return;
    }
    if (stopped) return;
    retries = 0;
    bringIn(backup, sealed);
    checked = true;
    settle();
  };

  const save = (): Promise<boolean> => {
    if (stopped) return Promise.resolve(false);
    if (saving) return saving;
    const run = async (): Promise<boolean> => {
      const bookmarks = await bookmarksReady();
      const settings = readSettings(store);
      const backup: TorqBackup = {
        version: BACKUP_VERSION,
        savedAt: Date.now(),
        settings: collectSettingsSnapshot(settings, readSettingsChangedAt()),
        bookmarks,
      };
      setStatus({ state: 'saving', at: savedAt });
      try {
        await publishBackup(name, backup, identifierOperations);
      } catch (error) {
        if (stopped) return false;
        if (isHubDecline(error)) {
          // Not offered again until something else changes.
          dismissed = unsaved().key;
          setOffer(null);
          setStatus({ state: 'declined', at: savedAt });
          return false;
        }
        // The offer stays up, to be tried again from there.
        recordError(error, 'Back up');
        setStatus({ state: 'failed', at: savedAt });
        return false;
      }
      savedAt = backup.savedAt;
      savedSettings = settingsFingerprint(settings);
      savedBookmarks = bookmarkStoreFingerprint(bookmarks);
      checked = true;
      return true;
    };
    saving = run().finally(() => {
      saving = null;
      // Anything changed during the save is offered next.
      if (store.get(backupStatusAtom).state === 'saving') settle();
    });
    return saving;
  };

  setStatus(
    auto ? { state: 'checking', at: null } : { state: 'off', at: null }
  );

  const watch = () => {
    // Watched from here: what loads at start isn't a change of yours.
    localSettings = settingsFingerprint(readSettings(store));
    const stopSettings = subscribeSettings(store, () => {
      if (applying) return;
      const now = settingsFingerprint(readSettings(store));
      if (now === localSettings) return;
      localSettings = now;
      writeSettingsChangedAt(Date.now());
      settle();
    });
    const stopBookmarks = store.sub(bookmarksStoreAtom, () => {
      if (applying) return;
      if (!checked && loadedBookmarks) changedWhileReading = true;
      settle();
    });
    stopWatching = () => {
      stopSettings();
      stopBookmarks();
    };
  };

  const cancelReady = whenReady(() => {
    void prefsReady().then(() => {
      if (stopped) return;
      watch();
      if (auto) void check();
    });
  });

  return {
    saveNow: save,
    dismissOffer() {
      if (stopped || !checked) return;
      dismissed = unsaved().key;
      setOffer(null);
    },
    async restore() {
      await bookmarksReady();
      const time = await findBackupTime(name, identifierOperations);
      const sealed = time !== null;
      const backup = sealed
        ? await fetchBackup(name, identifierOperations)
        : await fetchOldBackups(name, identifierOperations);
      if (!backup) return 'none';
      if (stopped) return 'restored';
      applying = true;
      try {
        if (backup.settings) {
          writeSettings(store, backup.settings);
          writeSettingsChangedAt(backup.settings.updatedAt);
        }
        if (backup.bookmarks) store.set(bookmarksStoreAtom, backup.bookmarks);
      } finally {
        applying = false;
      }
      if (backup.bookmarks) await saveBookmarkStore(name, backup.bookmarks);
      localSettings = settingsFingerprint(readSettings(store));
      if (sealed) {
        savedAt = backup.savedAt || time;
        if (backup.settings) {
          savedSettings = settingsFingerprint(backup.settings);
        }
        if (backup.bookmarks) {
          savedBookmarks = bookmarkStoreFingerprint(backup.bookmarks);
        }
      }
      checked = true;
      settle();
      return 'restored';
    },
    stop() {
      // Signed out, or another name: its offer goes with it.
      setOffer(null);
      stopped = true;
      cancelReady();
      stopWaiting();
      stopWatching();
      if (retryTimer) clearTimeout(retryTimer);
    },
  };
}
