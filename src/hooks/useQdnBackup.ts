import { useCallback, useEffect } from 'react';
import { useAtom, useAtomValue, useStore } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  backupOfferAtom,
  backupStatusAtom,
  qdnBackupEnabledAtom,
} from '../state/global/backup';
import { createBackupSync, type BackupSync } from '../utils/backupSync';
import { afterStartup } from '../utils/startupSettled';

// The signed-in name's backup, for Settings, Bookmarks and the banner.
let active: BackupSync | null = null;

const saveNow = () => (active ? active.saveNow() : Promise.resolve(false));

/**
 * Keeps the signed-in name's backup of settings and bookmarks in step with
 * this device. Call it once, at app level.
 */
export function useQdnBackupSync(): void {
  const { auth, identifierOperations } = useGlobal();
  const store = useStore();
  const auto = useAtomValue(qdnBackupEnabledAtom);
  const name = auth?.name ?? '';

  useEffect(() => {
    if (!name || !identifierOperations) {
      store.set(backupStatusAtom, { state: 'idle' });
      return;
    }
    const sync = createBackupSync({
      store,
      name,
      identifierOperations,
      auto,
      whenReady: afterStartup,
    });
    active = sync;
    return () => {
      sync.stop();
      if (active === sync) active = null;
    };
  }, [auto, identifierOperations, name, store]);
}

/** The backup's state, and saving or restoring it by hand. */
export function useQdnBackup() {
  const { auth, identifierOperations } = useGlobal();
  const status = useAtomValue(backupStatusAtom);
  const [enabled, setEnabled] = useAtom(qdnBackupEnabledAtom);

  const restore = useCallback(async () => {
    if (!active) throw new Error('A Qortal name is needed to restore');
    return active.restore();
  }, []);

  return {
    status,
    enabled,
    setEnabled,
    canBackUp: Boolean(auth?.name && identifierOperations),
    backUpNow: saveNow,
    restore,
  };
}

/** Back up now, with a word on how it went. A decline in Hub says nothing. */
export function useBackUpNow() {
  const store = useStore();
  return useCallback(async () => {
    if (await saveNow()) {
      showSuccess('Settings and bookmarks backed up');
    } else if (store.get(backupStatusAtom).state === 'failed') {
      showError("Couldn't back up. Try again.");
    }
  }, [store]);
}

/** What waits to be saved, for the banner that offers it. */
export function useBackupOffer() {
  return {
    offer: useAtomValue(backupOfferAtom),
    status: useAtomValue(backupStatusAtom),
    save: saveNow,
    dismiss: dismissOffer,
  };
}

function dismissOffer(): void {
  active?.dismissOffer();
}
