import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import {
  buildSettingsIdentifier,
  fetchSettingsFromQdn,
  normalizeSettingsSnapshot,
  type TorqSettingsSnapshot,
} from './settingsQdn';
import { normalizeBookmarkStore, type BookmarkStore } from './bookmarkHelpers';
import { buildBookmarkIdentifier, fetchBookmarksFromQdn } from './bookmarkQdn';
import { hubErrorText } from './hubDecline';
import { invalidateQdnResource } from './qdnMemoryCache';
import type { QappIdentifierOperations } from './qappTypes';

export const BACKUP_ENTITY = 'torq_backup';
/** Qortal's service for documents only their owner can open. */
export const BACKUP_SERVICE = 'DOCUMENT_PRIVATE';
export const BACKUP_VERSION = 1;

/**
 * Everything one save holds. Each part keeps the time it last changed, so
 * a device brings in only what is newer than its own.
 */
export interface TorqBackup {
  version: number;
  savedAt: number;
  settings: TorqSettingsSnapshot | null;
  bookmarks: BookmarkStore | null;
}

type IdentifierOperations = Pick<QappIdentifierOperations, 'hashString'>;

export async function backupIdentifier(
  identifierOperations: IdentifierOperations
): Promise<string> {
  const identifier = await identifierOperations.hashString(
    BACKUP_ENTITY,
    EnumCollisionStrength.HIGH
  );
  if (!identifier) throw new Error('Failed to create the backup identifier');
  return identifier;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function base64ToText(base64: string): string {
  const binary = atob(base64.trim());
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** A backup as saved, or null when the value isn't one. */
export function readBackup(value: unknown): TorqBackup | null {
  const record = asRecord(value);
  if (!record || typeof record.version !== 'number') return null;
  const settings =
    record.settings == null ? null : normalizeSettingsSnapshot(record.settings);
  const bookmarks =
    record.bookmarks == null ? null : normalizeBookmarkStore(record.bookmarks);
  if (!settings && !bookmarks) return null;
  return {
    version: record.version,
    savedAt:
      typeof record.savedAt === 'number' && Number.isFinite(record.savedAt)
        ? record.savedAt
        : 0,
    settings,
    bookmarks,
  };
}

/**
 * When the name last published this document, or null when it never did.
 * Throws when the node can't be asked, so that isn't taken for "never".
 */
async function findPublishTime(
  userName: string,
  service: 'DOCUMENT' | typeof BACKUP_SERVICE,
  identifier: string
): Promise<number | null> {
  const rows = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service,
    name: userName,
    identifier,
    exactMatchNames: true,
    mode: 'ALL',
    limit: 20,
  });
  if (!Array.isArray(rows)) {
    throw new Error(hubErrorText(rows) || 'The backup search failed');
  }
  const name = userName.toLowerCase();
  const row = rows
    .map(asRecord)
    .find(
      (item) =>
        item?.identifier === identifier &&
        typeof item.name === 'string' &&
        item.name.toLowerCase() === name
    );
  if (!row) return null;
  const time = row.updated ?? row.created;
  return typeof time === 'number' && Number.isFinite(time) ? time : 0;
}

/** When the name's backup was last saved, or null when it has none. */
export async function findBackupTime(
  userName: string,
  identifierOperations: IdentifierOperations
): Promise<number | null> {
  const identifier = await backupIdentifier(identifierOperations);
  return findPublishTime(userName, BACKUP_SERVICE, identifier);
}

/**
 * Backups from before they were sealed: two public documents, saved by
 * hand. Null when the name has neither. Only those there are fetched, and
 * a failed search or fetch throws, so it isn't taken for "none".
 */
export async function fetchOldBackups(
  userName: string,
  identifierOperations: IdentifierOperations
): Promise<TorqBackup | null> {
  const [settingsId, bookmarksId] = await Promise.all([
    buildSettingsIdentifier(identifierOperations),
    buildBookmarkIdentifier(identifierOperations),
  ]);
  const [settingsTime, bookmarksTime] = await Promise.all([
    findPublishTime(userName, 'DOCUMENT', settingsId),
    findPublishTime(userName, 'DOCUMENT', bookmarksId),
  ]);
  const [settings, bookmarks] = await Promise.all([
    settingsTime === null
      ? null
      : fetchSettingsFromQdn(userName, identifierOperations),
    bookmarksTime === null
      ? null
      : fetchBookmarksFromQdn(userName, identifierOperations),
  ]);
  if (!settings && !bookmarks) return null;
  return { version: BACKUP_VERSION, savedAt: 0, settings, bookmarks };
}

/**
 * The name's backup, opened with the signed-in account's key. Throws when
 * it can't be fetched or opened; null when what's there isn't a backup.
 */
export async function fetchBackup(
  userName: string,
  identifierOperations: IdentifierOperations
): Promise<TorqBackup | null> {
  const identifier = await backupIdentifier(identifierOperations);
  const encrypted = await qortalRequest({
    action: 'FETCH_QDN_RESOURCE',
    service: BACKUP_SERVICE,
    name: userName,
    identifier,
    encoding: 'base64',
  });
  if (typeof encrypted !== 'string' || !encrypted.trim()) {
    throw new Error(hubErrorText(encrypted) || 'The backup could not be read');
  }
  const opened = await qortalRequest({
    action: 'DECRYPT_DATA',
    encryptedData: encrypted.trim(),
  });
  if (typeof opened !== 'string') {
    throw new Error(hubErrorText(opened) || 'The backup could not be opened');
  }
  try {
    return readBackup(JSON.parse(base64ToText(opened)));
  } catch {
    return null;
  }
}

/**
 * Seals the backup for the signed-in account alone (Hub and GO do it
 * without asking) and publishes it over the last one: one save, whatever
 * changed.
 */
export async function publishBackup(
  userName: string,
  backup: TorqBackup,
  identifierOperations: IdentifierOperations
): Promise<void> {
  const identifier = await backupIdentifier(identifierOperations);
  const sealed = await qortalRequest({
    action: 'ENCRYPT_DATA',
    base64: await objectToBase64(backup),
  });
  if (typeof sealed !== 'string' || !sealed) {
    throw new Error(hubErrorText(sealed) || 'The backup could not be sealed');
  }
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: BACKUP_SERVICE,
    name: userName,
    identifier,
    data64: sealed,
    title: 'Torq backup',
  });
  invalidateQdnResource({
    name: userName,
    service: BACKUP_SERVICE,
    identifier,
  });
}
