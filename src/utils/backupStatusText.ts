import type { BackupOffer, BackupStatus } from '../state/global/backup';

/** "4 Dec 2026, 21:05", written the reader's way. */
export function formatBackupTime(time: number): string {
  return new Date(time).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** One line on where the backup stands, for Settings. */
export function backupStatusText(status: BackupStatus): string {
  switch (status.state) {
    case 'off':
      return status.at
        ? `Off on this device. Last backup ${formatBackupTime(status.at)}`
        : 'Off on this device';
    case 'checking':
      return 'Checking your backup…';
    case 'saved':
      return status.at
        ? `Backed up ${formatBackupTime(status.at)}`
        : 'Backed up';
    case 'none':
      return 'Nothing to back up yet';
    case 'pending':
      return "Your latest changes aren't backed up yet";
    case 'saving':
      return 'Backing up…';
    case 'declined':
      return 'The last backup was declined';
    case 'failed':
      return "Couldn't reach your backup just now";
    default:
      return '';
  }
}

/** "settings", "bookmarks", or both. */
function whatWaits(offer: BackupOffer): string {
  if (offer.settings && offer.bookmarks) return 'settings and bookmarks';
  return offer.settings ? 'settings' : 'bookmarks';
}

/** "Save new bookmarks to QDN?", or "your" before the first backup. */
export function backupOfferText(offer: BackupOffer): string {
  return `Save ${offer.first ? 'your' : 'new'} ${whatWaits(offer)} to QDN?`;
}
