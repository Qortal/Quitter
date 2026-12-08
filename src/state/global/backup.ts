import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export const QDN_BACKUP_STORAGE_KEY = 'torq-qdn-backup';

/**
 * The backup is read as Torq opens, and changes are offered for saving. On
 * unless turned off, and kept on this device only: a backup that held it
 * would need one more save to say it is off.
 */
export const qdnBackupEnabledAtom = atomWithStorage<boolean>(
  QDN_BACKUP_STORAGE_KEY,
  true,
  undefined,
  { getOnInit: true }
);

/** `at` is when the backup on QDN was saved, when that is known. */
export type BackupStatus =
  // Nobody is signed in, or the backup isn't looked at yet.
  | { state: 'idle' }
  // Backups are off on this device; Back up now still works.
  | { state: 'off'; at: number | null }
  | { state: 'checking'; at: number | null }
  // The backup holds everything here.
  | { state: 'saved'; at: number }
  // No backup yet, and nothing here to back up.
  | { state: 'none' }
  // Changes here aren't in the backup yet, and are offered for saving.
  | { state: 'pending'; at: number | null }
  | { state: 'saving'; at: number | null }
  // The save was turned down in Hub: offered again after the next change.
  | { state: 'declined'; at: number | null }
  | { state: 'failed'; at: number | null };

export const backupStatusAtom = atom<BackupStatus>({ state: 'idle' });

/** What waits to be saved, for the banner that offers it. */
export interface BackupOffer {
  settings: boolean;
  bookmarks: boolean;
  /** Nothing is backed up yet, so the save holds everything. */
  first: boolean;
}

/** Null while nothing waits, or the offer was dismissed. */
export const backupOfferAtom = atom<BackupOffer | null>(null);
