/**
 * Unfinished Revs, kept on this device only (IndexedDB, never QDN), so
 * closing the editor never loses work. Each Qortal name has one draft: a
 * small record of every Rev's framing, captions, stickers, drawing, and like
 * emoji, in the poster's order, plus one record per Rev with its photo or
 * video, and one per photo stuck on it. Each file is written once, when it
 * is added, so saving an edit never rewrites a 100 MB video.
 *
 * "This device" means this node's web address: other Q-Apps opened from the
 * same node can read it, and Hub on another node (or port) can't see it.
 */
import { REV_MAX_BATCH } from '../constants/revs';
import { currentQortalAppName } from './hubLocation';
import { normalizeRevDraftEdit } from './revDraftEdit';
import type { RevStroke } from './revDrawing';
import {
  isRevIdentifier,
  isRevLikeEmoji,
  type RevFrame,
  type RevLayer,
} from './revLayers';
// Not from revQdn, which tests often mock whole.
import { REV_BATCH_ID_PATTERN } from './revOrder';

/** How long the editor waits after an edit before saving the draft. */
export const REV_DRAFT_SAVE_DELAY_MS = 400;

export interface RevDraftMedia {
  type: 'image' | 'video';
  mimeType: string;
  width: number;
  height: number;
  /** Video only. */
  durationMs?: number;
  fileName: string;
  /** Bytes of the photo or video, for the size warning without reading it. */
  size: number;
}

export interface RevDraftEdit {
  frame: RevFrame;
  layers: RevLayer[];
  strokes: RevStroke[];
}

export interface RevDraftItem {
  /** This device's id for the Rev; never published. */
  id: string;
  media: RevDraftMedia;
  edit: RevDraftEdit;
  likeEmoji: string | null;
  /** Reserved by an earlier Share, so a retry overwrites it. */
  identifier?: string;
}

export interface RevDraft {
  /** The Qortal name it belongs to. */
  name: string;
  /** In the poster's order. */
  revs: RevDraftItem[];
  /** The Rev being edited. */
  active: number;
  /** Reserved by an earlier Share of the set. */
  batchId?: string;
  updatedAt: number;
}

export interface RevDraftSummary {
  count: number;
  updatedAt: number;
}

export interface RevDraftFiles {
  file: File;
  /** A video's still picture. */
  still: Blob | null;
  /** From a load: the pictures of the Rev's photo layers, by layer id. */
  photos?: ReadonlyMap<string, File>;
}

export interface LoadedRevDraft {
  /** Only the Revs whose files were found; may be empty. */
  draft: RevDraft;
  files: Map<string, RevDraftFiles>;
  /** Revs left out because their photo or video wasn't on this device any more. */
  missing: number;
  /** Photo layers left off kept Revs because their picture wasn't here. */
  missingPhotos: number;
}

/**
 * A draft that may be on this device but can't be used now: 'unreadable'
 * when reading it failed or the store didn't open in time, 'newer' when a
 * newer Torq saved it. Until a later load reads it, nothing under the name
 * is saved, kept, or deleted, so it is never overwritten.
 */
export interface RevDraftLoadError {
  error: 'unreadable' | 'newer';
}

export type RevDraftFileResult = 'saved' | 'quota' | 'failed';

export interface RevDraftAutosave {
  /** Save this draft once edits pause. */
  schedule(draft: RevDraft): void;
  /** Save what is waiting now. Resolves once every save so far is done. */
  flush(): Promise<void>;
  /** Forget what is waiting. */
  cancel(): void;
}

const DB_NAME = 'torq-rev-drafts';
const DB_VERSION = 1;
const DRAFTS = 'drafts';
const FILES = 'files';
const BY_DRAFT = 'byDraft';
/**
 * 2 added photo layers, whose pictures are file records of their own. A
 * Torq that only knows 1 leaves a 2 alone as "newer" rather than take a
 * photo's record for its Rev's own file.
 */
const RECORD_VERSION = 2;
const READABLE_VERSIONS: readonly number[] = [1, 2];
/** Room left free on the device beyond what a Rev's files take. */
const SPARE_BYTES = 5 * 1024 * 1024;
/** Some WebViews never answer an open; nothing waits on drafts longer. */
const OPEN_TIMEOUT_MS = 4000;
/** How long an open held up by another tab's connection waits for it. */
const BLOCKED_GRACE_MS = 1000;

interface StoredRevDraft {
  key: string;
  v: number;
  app: string;
  name: string;
  revs: RevDraftItem[];
  active: number;
  batchId?: string;
  updatedAt: number;
}

interface StoredRevDraftFile {
  key: string;
  draftKey: string;
  revId: string;
  /** Only on a photo layer's picture: which layer of the Rev. */
  layerId?: string;
  file: Blob;
  // Some engines lose a File's name and type when they store it.
  fileName: string;
  fileType: string;
  still: Blob | null;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
/** The store failed to open, such as in a private window (not just slow). */
let broken = false;
/**
 * Bumped by every clear, and when a draft that couldn't be read is read at
 * last, so a save made before either never lands after it.
 */
const generations = new Map<string, number>();
/** Drafts this page couldn't read: left alone until a load reads them. */
const locked = new Map<string, RevDraftLoadError['error']>();
/** Files still being written, by draft, so a load waits for them. */
const fileWrites = new Map<string, Set<Promise<RevDraftFileResult>>>();
/** Rev files deleted on this page: a write still on its way stays out. */
const droppedFiles = new Set<string>();
/** The browser was asked once to keep drafts when space runs low. */
let persistAsked = false;
const summaries = new Map<string, RevDraftSummary | null>();
/** Bumped by every summary change, so an older read can't overwrite it. */
const summaryStamps = new Map<string, number>();
const summaryReads = new Map<
  string,
  { stamp: number; read: Promise<RevDraftSummary | null> }
>();
const summaryListeners = new Set<() => void>();
let idCounter = 0;

/**
 * Q-Apps on one node can share an origin, so a draft is kept under the app's
 * name too: a test copy of Torq never sees the real one's drafts.
 */
function draftKey(name: string): string {
  return `${appKey()}\u001f${name}`;
}

/** Qortal names ignore case, so a launch as "torq" is the same Torq. */
function appKey(): string {
  return currentQortalAppName().toLowerCase();
}

function fileKey(key: string, revId: string): string {
  return `${key}\u001f${revId}`;
}

/** A photo layer's picture sorts right after its Rev's own file. */
function photoKey(key: string, revId: string, layerId: string): string {
  return `${fileKey(key, revId)}\u001e${layerId}`;
}

/** Every photo picture key of one Rev. */
function photoKeys(key: string, revId: string): IDBKeyRange {
  const start = `${fileKey(key, revId)}\u001e`;
  return IDBKeyRange.bound(start, `${start}\uffff`);
}

function generationOf(key: string): number {
  return generations.get(key) ?? 0;
}

function errorNamed(error: unknown, name: string): boolean {
  return (error as { name?: unknown } | null)?.name === name;
}

/** An open that never finished, which may still hold a draft. */
function unansweredOpen(): DOMException {
  return new DOMException('Rev drafts took too long to open', 'TimeoutError');
}

/** The shared connection. Rejects when the store can't be opened. */
function connect(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('This device has no IndexedDB'));
  }
  if (!dbPromise) {
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(() => fail(unansweredOpen()), OPEN_TIMEOUT_MS);
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        fail(error);
        return;
      }
      // Another tab's connection hasn't stepped aside for an upgrade.
      request.onblocked = () => {
        setTimeout(() => fail(unansweredOpen()), BLOCKED_GRACE_MS);
      };
      request.onupgradeneeded = (event) => {
        const db = request.result;
        // Each version adds what the one before it lacked.
        if (event.oldVersion < 1) {
          db.createObjectStore(DRAFTS, { keyPath: 'key' });
          db.createObjectStore(FILES, { keyPath: 'key' }).createIndex(
            BY_DRAFT,
            'draftKey',
            { unique: false }
          );
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Too late: whoever asked went on without drafts. Closing it keeps
        // it from holding up a later open or upgrade.
        if (settled) {
          db.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        const forget = () => {
          if (dbPromise === opening) dbPromise = null;
        };
        // A newer Torq in another tab wants to upgrade: step aside.
        db.onversionchange = () => {
          db.close();
          forget();
        };
        // The browser closed it, such as when site data was cleared.
        db.onclose = forget;
        resolve(db);
      };
      request.onerror = () =>
        fail(request.error ?? new Error('Could not open Rev drafts'));
    });
    dbPromise = opening;
    // Attached first, so whoever awaits the open sees `broken` already set.
    opening.then(
      () => {
        broken = false;
      },
      (error) => {
        // An open that only took too long may answer next time, so the
        // next load tries again rather than turning drafts off.
        if (!errorNamed(error, 'TimeoutError')) broken = true;
        if (dbPromise === opening) dbPromise = null;
      }
    );
  }
  return dbPromise;
}

function openDb(): Promise<IDBDatabase | null> {
  return connect().catch(() => null);
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    // The failed request's own error says more than the abort that follows.
    transaction.onerror = (event) =>
      reject((event.target as IDBRequest | null)?.error ?? transaction.error);
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Rev draft write aborted'));
  });
  // Callers that stopped waiting (a request threw first) leave no stray error.
  done.catch(() => undefined);
  return done;
}

/** Deletes a draft's record and every file under it, in `transaction`. */
function deleteDraftRecords(transaction: IDBTransaction, key: string) {
  transaction.objectStore(DRAFTS).delete(key);
  const files = transaction.objectStore(FILES);
  const keys = files.index(BY_DRAFT).getAllKeys(key);
  keys.onsuccess = () => {
    for (const each of keys.result) files.delete(each);
  };
}

function notifySummaries() {
  summaryListeners.forEach((listener) => listener());
}

function setSummary(key: string, summary: RevDraftSummary | null) {
  summaries.set(key, summary);
  summaryStamps.set(key, (summaryStamps.get(key) ?? 0) + 1);
  notifySummaries();
}

function summaryOf(record: unknown): RevDraftSummary | null {
  if (!record || typeof record !== 'object') return null;
  const source = record as Partial<StoredRevDraft>;
  if (!READABLE_VERSIONS.includes(source.v as number)) return null;
  if (!Array.isArray(source.revs)) return null;
  if (!source.revs.length) return null;
  return {
    count: Math.min(source.revs.length, REV_MAX_BATCH),
    updatedAt: finiteNumber(source.updatedAt) ? source.updatedAt : 0,
  };
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function positive(value: unknown): value is number {
  return finiteNumber(value) && value > 0;
}

function normalizeMedia(value: unknown): RevDraftMedia | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<RevDraftMedia>;
  const { type, mimeType, width, height, durationMs } = source;
  if (type !== 'image' && type !== 'video') return null;
  if (typeof mimeType !== 'string' || !positive(width) || !positive(height)) {
    return null;
  }
  if (type === 'video' && !positive(durationMs)) return null;
  return {
    type,
    mimeType,
    width,
    height,
    ...(type === 'video' && { durationMs }),
    fileName: typeof source.fileName === 'string' ? source.fileName : '',
    size: finiteNumber(source.size) ? source.size : 0,
  };
}

function normalizeItem(value: unknown): RevDraftItem | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<RevDraftItem>;
  if (typeof source.id !== 'string' || !source.id) return null;
  const media = normalizeMedia(source.media);
  if (!media) return null;
  return {
    id: source.id,
    media,
    edit: normalizeRevDraftEdit(source.edit),
    likeEmoji: isRevLikeEmoji(source.likeEmoji) ? source.likeEmoji : null,
    ...(isRevIdentifier(source.identifier) && {
      identifier: source.identifier,
    }),
  };
}

/**
 * Where the Rev being edited is once some are left out: itself if `kept`
 * (the old places of those still there) has it, else the next one kept,
 * else the last.
 */
function followActive(kept: number[], active: number): number {
  const at = kept.findIndex((index) => index >= active);
  return at >= 0 ? at : Math.max(kept.length - 1, 0);
}

type ParsedDraft =
  | { kind: 'draft'; draft: RevDraft; dropped: number }
  /** From a newer Torq: left alone. */
  | { kind: 'newer' }
  | { kind: 'invalid' };

/** A stored draft, checked: whatever a bad record holds is never trusted. */
function parseStoredDraft(record: unknown, name: string): ParsedDraft {
  if (!record || typeof record !== 'object') return { kind: 'invalid' };
  const source = record as Partial<StoredRevDraft>;
  if (finiteNumber(source.v) && source.v > RECORD_VERSION) {
    return { kind: 'newer' };
  }
  if (
    !READABLE_VERSIONS.includes(source.v as number) ||
    source.name !== name ||
    !Array.isArray(source.revs)
  ) {
    return { kind: 'invalid' };
  }
  const ids = new Set<string>();
  const revs: RevDraftItem[] = [];
  const kept: number[] = [];
  for (const [index, value] of source.revs.entries()) {
    const item = normalizeItem(value);
    if (!item || ids.has(item.id) || revs.length >= REV_MAX_BATCH) continue;
    ids.add(item.id);
    revs.push(item);
    kept.push(index);
  }
  // `active` counts places in the stored list, bad Revs and all.
  const active = finiteNumber(source.active) ? Math.round(source.active) : 0;
  return {
    kind: 'draft',
    dropped: source.revs.length - revs.length,
    draft: {
      name,
      revs,
      active: followActive(kept, active),
      ...(typeof source.batchId === 'string' &&
        REV_BATCH_ID_PATTERN.test(source.batchId) && {
          batchId: source.batchId,
        }),
      updatedAt: finiteNumber(source.updatedAt) ? source.updatedAt : 0,
    },
  };
}

function restoredFiles(
  stored: StoredRevDraftFile | undefined,
  media: RevDraftMedia
): RevDraftFiles | null {
  if (!stored || !(stored.file instanceof Blob)) return null;
  const name = stored.fileName || media.fileName || 'rev';
  const type = stored.fileType || media.mimeType;
  const file =
    stored.file instanceof File &&
    stored.file.name === name &&
    stored.file.type === type
      ? stored.file
      : new File([stored.file], name, { type });
  return { file, still: stored.still instanceof Blob ? stored.still : null };
}

/** A photo layer's picture as it was kept, or null. */
function restoredPhoto(stored: StoredRevDraftFile | undefined): File | null {
  if (!stored || !(stored.file instanceof Blob)) return null;
  const name = stored.fileName || 'rev-photo';
  const type = stored.fileType || stored.file.type || 'image/jpeg';
  return stored.file instanceof File &&
    stored.file.name === name &&
    stored.file.type === type
    ? stored.file
    : new File([stored.file], name, { type });
}

/**
 * A Rev with the pictures of its photo layers. A layer whose picture is
 * gone is left off; `lost` counts them.
 */
function withPhotos(
  item: RevDraftItem,
  stored: ReadonlyMap<string, StoredRevDraftFile> | undefined
): { item: RevDraftItem; photos: Map<string, File>; lost: number } {
  const photos = new Map<string, File>();
  const layers = item.edit.layers.filter((layer) => {
    if (layer.type !== 'image') return true;
    const file = restoredPhoto(stored?.get(layer.id));
    if (file) photos.set(layer.id, file);
    return Boolean(file);
  });
  const lost = item.edit.layers.length - layers.length;
  return {
    item: lost ? { ...item, edit: { ...item.edit, layers } } : item,
    photos,
    lost,
  };
}

/** Whether drafts can be kept on this device. */
export function revDraftsSupported(): boolean {
  return typeof indexedDB !== 'undefined' && !broken;
}

/** A Rev's id in a draft: its files' key, never published. */
export function newRevDraftId(): string {
  idCounter += 1;
  return `r${Date.now().toString(36)}${idCounter}`;
}

/** This page leaves the name's draft alone until a load reads it. */
function lockDraft(
  key: string,
  error: RevDraftLoadError['error']
): RevDraftLoadError {
  locked.set(key, error);
  return { error };
}

/** Read at last: saves made while it was locked are dropped, not landed. */
function unlockDraft(key: string) {
  if (locked.delete(key)) generations.set(key, generationOf(key) + 1);
}

/**
 * The name's draft with its files, or null without one (or on a device that
 * can't keep drafts). Revs whose files are gone are left out and counted,
 * and the record is mended to match. A draft that may be there but can't be
 * read now gives a RevDraftLoadError instead, never null, so an editor that
 * starts empty can't overwrite it.
 */
export async function loadRevDraft(
  name: string
): Promise<LoadedRevDraft | RevDraftLoadError | null> {
  if (!name || typeof indexedDB === 'undefined') return null;
  const key = draftKey(name);
  // A Rev whose file is still being written is kept, not missing.
  await Promise.all(fileWrites.get(key) ?? []);
  let db: IDBDatabase;
  try {
    db = await connect();
  } catch (error) {
    // Drafts made by a newer Torq's database, or a store that didn't
    // answer, may still be there. Any other failure (a private window)
    // means this device keeps no drafts.
    if (errorNamed(error, 'VersionError')) return lockDraft(key, 'newer');
    if (errorNamed(error, 'TimeoutError')) {
      return lockDraft(key, 'unreadable');
    }
    return null;
  }
  const generation = generationOf(key);
  let record: unknown;
  let fileRecords: StoredRevDraftFile[];
  try {
    const reading = db.transaction([DRAFTS, FILES], 'readonly');
    [record, fileRecords] = await Promise.all([
      requestResult<unknown>(reading.objectStore(DRAFTS).get(key)),
      requestResult(
        reading.objectStore(FILES).index(BY_DRAFT).getAll(key)
      ) as Promise<StoredRevDraftFile[]>,
    ]);
  } catch {
    // Such as when the browser closed the store, or a disk error.
    return lockDraft(key, 'unreadable');
  }
  // Cleared while it was read (posted or discarded elsewhere): gone.
  if (generationOf(key) !== generation) return null;
  const parsed = parseStoredDraft(record, name);
  if (parsed.kind === 'newer') return lockDraft(key, 'newer');
  unlockDraft(key);
  const draft = parsed.kind === 'draft' ? parsed.draft : null;
  const dropped = parsed.kind === 'draft' ? parsed.dropped : 0;

  const stored = new Map<string, StoredRevDraftFile>();
  // Photo layers' pictures, by Rev and then by layer.
  const storedPhotos = new Map<string, Map<string, StoredRevDraftFile>>();
  for (const item of fileRecords) {
    if (typeof item.layerId !== 'string') {
      stored.set(item.revId, item);
      continue;
    }
    const byLayer = storedPhotos.get(item.revId) ?? new Map();
    byLayer.set(item.layerId, item);
    storedPhotos.set(item.revId, byLayer);
  }
  const files = new Map<string, RevDraftFiles>();
  const revs: RevDraftItem[] = [];
  const kept: number[] = [];
  let missingPhotos = 0;
  for (const [index, item] of (draft?.revs ?? []).entries()) {
    const found = restoredFiles(stored.get(item.id), item.media);
    if (!found) continue;
    const pictured = withPhotos(item, storedPhotos.get(item.id));
    missingPhotos += pictured.lost;
    files.set(item.id, { ...found, photos: pictured.photos });
    revs.push({
      ...pictured.item,
      media: { ...item.media, size: found.file.size },
    });
    kept.push(index);
  }
  const missing = draft ? draft.revs.length - revs.length + dropped : 0;
  // Files no Rev or photo layer kept lists any more, such as a photo that
  // was taken off the Rev.
  const orphans = fileRecords.filter((item) =>
    typeof item.layerId === 'string'
      ? !files.get(item.revId)?.photos?.has(item.layerId)
      : !files.has(item.revId)
  );
  const restored: RevDraft | null =
    draft && revs.length
      ? { ...draft, revs, active: followActive(kept, draft.active) }
      : null;

  // Mend what is stored to match.
  const changed = missing > 0 || missingPhotos > 0;
  const mend = restored
    ? changed || orphans.length > 0
    : record !== undefined || orphans.length > 0;
  if (mend) {
    try {
      const writing = db.transaction([DRAFTS, FILES], 'readwrite');
      const done = transactionDone(writing);
      if (!restored) {
        deleteDraftRecords(writing, key);
      } else {
        const filesStore = writing.objectStore(FILES);
        orphans.forEach((item) => filesStore.delete(item.key));
        if (changed) {
          writing.objectStore(DRAFTS).put(storedDraft(key, restored));
        }
      }
      await done;
    } catch {
      // What was read still opens; the next load mends it.
    }
  }

  setSummary(
    key,
    restored
      ? { count: restored.revs.length, updatedAt: restored.updatedAt }
      : null
  );
  if (restored) return { draft: restored, files, missing, missingPhotos };
  // Every Rev is gone: the editor says so.
  return draft && missing
    ? {
        draft: { ...draft, revs: [], active: 0 },
        files,
        missing,
        missingPhotos: 0,
      }
    : null;
}

function storedDraft(key: string, draft: RevDraft): StoredRevDraft {
  return {
    key,
    v: RECORD_VERSION,
    app: appKey(),
    name: draft.name,
    revs: draft.revs,
    active: draft.active,
    ...(draft.batchId && { batchId: draft.batchId }),
    updatedAt: draft.updatedAt,
  };
}

/**
 * Keep the draft's Revs and edits (not their files). `generation` is the
 * one the caller started from: a clear since then means this save is
 * dropped. So is a save while the stored draft couldn't be read. Resolves
 * whether it was written.
 */
export async function saveRevDraft(
  draft: RevDraft,
  options: { generation?: number } = {}
): Promise<boolean> {
  if (!draft.name) return false;
  const key = draftKey(draft.name);
  const current = () =>
    !locked.has(key) &&
    (options.generation === undefined ||
      options.generation === generationOf(key));
  if (!current()) return false;
  const db = await openDb();
  // Checked again just before writing: a clear starts its delete after
  // this, so it always wins.
  if (!db || !current()) return false;
  const summary = draft.revs.length
    ? { count: draft.revs.length, updatedAt: draft.updatedAt }
    : null;
  setSummary(key, summary);
  try {
    // Only the small record, so an edit never waits behind a video still
    // being written. An empty draft leaves the files too: one being written
    // now may be a Rev about to join it, and the next load clears away any
    // that no record lists.
    const writing = db.transaction(DRAFTS, 'readwrite');
    const done = transactionDone(writing);
    const drafts = writing.objectStore(DRAFTS);
    if (draft.revs.length) drafts.put(storedDraft(key, draft));
    else drafts.delete(key);
    await done;
    return true;
  } catch {
    // Show what is really kept.
    void loadRevDraftSummary(draft.name);
    return false;
  }
}

async function hasRoomFor(bytes: number): Promise<boolean> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    const usage = estimate?.usage;
    const quota = estimate?.quota;
    if (!finiteNumber(usage) || !positive(quota)) return true;
    return usage + bytes * 1.05 + SPARE_BYTES <= quota;
  } catch {
    return true;
  }
}

/**
 * Asks once that the browser not delete drafts to free up space, now that
 * one holds a photo or video. Chromium (Hub, GO) answers without asking
 * the user.
 */
function askToPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try {
    const storage = navigator.storage;
    if (typeof storage?.persist !== 'function') return;
    void Promise.resolve(storage.persisted?.())
      .then((already) => (already ? true : storage.persist()))
      .catch(() => undefined);
  } catch {
    // Best effort: drafts work without it.
  }
}

/**
 * Keep a Rev's photo or video (and a video's still) for the draft. Never
 * throws: 'quota' when the device is out of room, 'failed' otherwise,
 * including when the draft was cleared or the Rev taken out meanwhile.
 */
export function putRevDraftFiles(
  name: string,
  revId: string,
  { file, still }: RevDraftFiles
): Promise<RevDraftFileResult> {
  if (!name || !revId) return Promise.resolve('failed');
  const key = draftKey(name);
  return trackWrite(
    key,
    writeFileRecord(key, revId, {
      key: fileKey(key, revId),
      file,
      still,
      bytes: file.size + (still?.size ?? 0),
    })
  );
}

/**
 * Keep the picture of a photo stuck on a Rev, for the draft. Like
 * putRevDraftFiles it never throws, and a picture written for a Rev taken
 * out meanwhile isn't kept. One no layer lists any more is cleared away the
 * next time the draft is loaded.
 */
export function putRevDraftPhoto(
  name: string,
  revId: string,
  layerId: string,
  file: File
): Promise<RevDraftFileResult> {
  if (!name || !revId || !layerId) return Promise.resolve('failed');
  const key = draftKey(name);
  return trackWrite(
    key,
    writeFileRecord(key, revId, {
      key: photoKey(key, revId, layerId),
      layerId,
      file,
      still: null,
      bytes: file.size,
    })
  );
}

/** A load waits for the draft's file writes still running. */
function trackWrite(
  key: string,
  writing: Promise<RevDraftFileResult>
): Promise<RevDraftFileResult> {
  const running = fileWrites.get(key) ?? new Set();
  fileWrites.set(key, running);
  running.add(writing);
  void writing.then(() => {
    running.delete(writing);
    if (!running.size && fileWrites.get(key) === running) {
      fileWrites.delete(key);
    }
  });
  return writing;
}

/** One file record of a Rev: its own photo or video, or a photo layer's. */
async function writeFileRecord(
  key: string,
  revId: string,
  {
    key: recordKey,
    layerId,
    file,
    still,
    bytes,
  }: {
    key: string;
    layerId?: string;
    file: File;
    still: Blob | null;
    bytes: number;
  }
): Promise<RevDraftFileResult> {
  const generation = generationOf(key);
  // A file nothing will list again would sit there, maybe 100 MB, until
  // the editor next opens for this name.
  const wanted = () =>
    generationOf(key) === generation &&
    !droppedFiles.has(fileKey(key, revId)) &&
    !locked.has(key);
  if (!wanted()) return 'failed';
  if (!(await hasRoomFor(bytes))) return 'quota';
  const db = await openDb();
  // Checked again in the same step as the write starts, like a save.
  if (!db || !wanted()) return 'failed';
  const record: StoredRevDraftFile = {
    key: recordKey,
    draftKey: key,
    revId,
    ...(layerId && { layerId }),
    file,
    fileName: file.name,
    fileType: file.type,
    still,
    savedAt: Date.now(),
  };
  try {
    const writing = db.transaction(FILES, 'readwrite');
    const done = transactionDone(writing);
    writing.objectStore(FILES).put(record);
    await done;
    askToPersist();
    return 'saved';
  } catch (error) {
    return errorNamed(error, 'QuotaExceededError') ? 'quota' : 'failed';
  }
}

/**
 * Drop one Rev's files, its photo layers' pictures too, such as after it was
 * taken out of the set.
 */
export async function deleteRevDraftFiles(
  name: string,
  revId: string
): Promise<void> {
  if (!name) return;
  const key = draftKey(name);
  droppedFiles.add(fileKey(key, revId));
  if (locked.has(key)) return;
  const db = await openDb();
  if (!db) return;
  try {
    const writing = db.transaction(FILES, 'readwrite');
    const done = transactionDone(writing);
    const filesStore = writing.objectStore(FILES);
    filesStore.delete(fileKey(key, revId));
    filesStore.delete(photoKeys(key, revId));
    await done;
  } catch {
    // Left over files are cleared the next time the draft opens.
  }
}

/** Delete the name's draft and its files, after posting or discarding. */
export async function clearRevDraft(name: string): Promise<void> {
  if (!name) return;
  const key = draftKey(name);
  // A draft this page couldn't read was never shown here, so posting or
  // discarding what was shown doesn't throw it away.
  if (locked.has(key)) return;
  generations.set(key, generationOf(key) + 1);
  setSummary(key, null);
  const db = await openDb();
  if (!db) return;
  try {
    const writing = db.transaction([DRAFTS, FILES], 'readwrite');
    const done = transactionDone(writing);
    deleteDraftRecords(writing, key);
    await done;
  } catch {
    void loadRevDraftSummary(name);
  }
}

/**
 * Saves the latest draft once edits pause. Not tied to React, so a flush
 * from an editor that is closing still finishes after it is gone.
 */
export function createRevDraftAutosave(
  name: string,
  {
    delayMs = REV_DRAFT_SAVE_DELAY_MS,
    onResult,
  }: { delayMs?: number; onResult?: (saved: boolean) => void } = {}
): RevDraftAutosave {
  let waiting: { draft: RevDraft; generation: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Saves run one after another, so the last edit is the one kept.
  let saving = Promise.resolve();

  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const flush = () => {
    stopTimer();
    const next = waiting;
    waiting = null;
    if (next) {
      saving = saving
        .then(() => saveRevDraft(next.draft, { generation: next.generation }))
        .then((saved) => onResult?.(saved))
        // One failed save must not stop the ones after it.
        .catch((error) => console.warn('Could not save the Rev draft', error));
    }
    return saving;
  };

  return {
    schedule(draft) {
      waiting = {
        draft: { ...draft, name },
        generation: generationOf(draftKey(name)),
      };
      stopTimer();
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    cancel() {
      stopTimer();
      waiting = null;
    },
  };
}

/** The name's draft summary: undefined until it has been read. */
export function getRevDraftSummary(
  name: string
): RevDraftSummary | null | undefined {
  return name ? summaries.get(draftKey(name)) : null;
}

export function subscribeRevDraftSummaries(listener: () => void) {
  summaryListeners.add(listener);
  return () => {
    summaryListeners.delete(listener);
  };
}

/** Whether the name has a draft, reading only its small record. */
export function loadRevDraftSummary(
  name: string
): Promise<RevDraftSummary | null> {
  if (!name) return Promise.resolve(null);
  const key = draftKey(name);
  const stamp = summaryStamps.get(key) ?? 0;
  const running = summaryReads.get(key);
  if (running?.stamp === stamp) return running.read;
  const read = readSummary(key, stamp);
  summaryReads.set(key, { stamp, read });
  return read;
}

async function readSummary(
  key: string,
  stamp: number
): Promise<RevDraftSummary | null> {
  let summary: RevDraftSummary | null = null;
  let db: IDBDatabase | null = null;
  let timedOut = false;
  try {
    db = await connect();
  } catch (error) {
    timedOut = errorNamed(error, 'TimeoutError');
  }
  if (db) {
    try {
      const reading = db.transaction(DRAFTS, 'readonly');
      summary = summaryOf(
        await requestResult<unknown>(reading.objectStore(DRAFTS).get(key))
      );
    } catch {
      summary = null;
    }
  }
  if (summaryReads.get(key)?.stamp === stamp) summaryReads.delete(key);
  // A save or clear since the read started knows better. A store that
  // didn't open in time says nothing, so the summary stays unknown and is
  // read again.
  if (timedOut || (summaryStamps.get(key) ?? 0) !== stamp) {
    return summaries.get(key) ?? null;
  }
  setSummary(key, summary);
  return summary;
}

/** Tests. */
export async function resetRevDraftsForTests(): Promise<void> {
  const db = await dbPromise?.catch(() => null);
  db?.close();
  dbPromise = null;
  broken = false;
  generations.clear();
  summaries.clear();
  // Stamps only grow, so a read still running from before is ignored.
  for (const key of [...summaryStamps.keys(), ...summaryReads.keys()]) {
    summaryStamps.set(key, (summaryStamps.get(key) ?? 0) + 1);
  }
  summaryReads.clear();
  locked.clear();
  fileWrites.clear();
  droppedFiles.clear();
  persistAsked = false;
  idCounter = 0;
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    });
  }
  notifySummaries();
}
