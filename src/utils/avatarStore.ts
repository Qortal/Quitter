/**
 * Avatars kept on this device between opens. The node sends no cache
 * headers, so every open downloaded each avatar again, some of them
 * 853 × 1280 photos decoded for a 40 px circle. Each thumbnail that loads is
 * kept here as a small copy (160 px on its short side, WebP) and shows at
 * once on the next open. A picture that moves (a GIF, an animated WebP or
 * PNG) is kept as it is instead: a small copy would keep only one frame.
 * One search per screen of names checks the copies shown, at most every
 * 15 minutes: a changed avatar is downloaded again and a removed one dropped.
 */
import { AVATAR_STORE, readAllFrom, writeTo } from './deviceCache';
import { qortalAvatarUrl } from './mentionSearch';
import { avatarNameKey, searchAvatarVersions } from './missingAvatars';
import { pictureMayMove, pictureMoves, pictureType } from './movingPicture';

export type StoredAvatar = {
  /** The name, trimmed and in lower case. */
  key: string;
  /** The name as written, to download it again. */
  name: string;
  blob: Blob;
  savedAt: number;
  /** The avatar's version (its latest signature) when a search last said. */
  version?: string;
  checkedAt?: number;
  /**
   * True for a picture that moves, kept as it is; false for a small copy.
   * Unset on copies kept before moving pictures were: those are looked at
   * once when they show.
   */
  animated?: boolean;
};

/** Enough for an 80 px profile avatar on a 2× screen. */
export const AVATAR_SIDE = 160;
export const AVATAR_STORE_MAX_BYTES = 10 * 1024 * 1024;
/** Moving pictures are larger (up to 500 KB): they have room of their own. */
export const AVATAR_STORE_MAX_MOVING_BYTES = 10 * 1024 * 1024;
export const AVATAR_STORE_MAX_COUNT = 1500;
/** How often a copy shown is checked against the node. */
export const AVATAR_CHECK_GAP_MS = 15 * 60_000;
/** How long avatars wait for this device's copies before downloading anyway. */
export const AVATAR_STORE_WAIT_MS = 500;
const QUALITY = 0.8;
const MAX_COPY_BYTES = 150 * 1024;
// Enough of a file's start to say whether it may move.
const HEAD_BYTES = 4096;
// Files read at once to see whether they move.
const MAX_LOOKS = 3;
// Names shown together (a screen of posts) are checked in one search.
const CHECK_WAIT_MS = 1500;
const CHECK_BATCH = 40;
const FORGET_UNSEEN_MS = 60 * 24 * 60 * 60_000;
const REVOKE_AFTER_MS = 60_000;

type Kept = { entry: StoredAvatar; url?: string };

const kept = new Map<string, Kept>();
const listeners = new Set<() => void>();
const madeUrls = new Set<string>();
const saving = new Set<string>();
const toCheck = new Set<string>();
const checkedThisOpen = new Set<string>();
const alwaysCheck = new Set<string>();
const lookedAtThisOpen = new Set<string>();
const waitingLooks: Array<() => void> = [];
let looking = 0;
let state: 'off' | 'loading' | 'ready' = 'off';
let waitedEnough = false;
let loading: Promise<void> | null = null;
let checkTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeStoredAvatars(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function usableKey(name: string | undefined): string | null {
  if (!name || name === 'User') return null;
  const key = avatarNameKey(name);
  return key || null;
}

function lastSeen(entry: StoredAvatar): number {
  return Math.max(entry.savedAt || 0, entry.checkedAt || 0);
}

function revokeLater(url: string) {
  setTimeout(() => {
    madeUrls.delete(url);
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
}

/** True while this device's copies are still being read, for a moment. */
export function avatarStorePending(): boolean {
  return state === 'loading' && !waitedEnough;
}

/** This device's copy of the name's avatar, as a URL. */
export function storedAvatarUrl(name: string | undefined): string | undefined {
  const key = usableKey(name);
  const item = key ? kept.get(key) : undefined;
  if (!item) return undefined;
  if (!item.url) {
    item.url = URL.createObjectURL(item.entry.blob);
    madeUrls.add(item.url);
  }
  return item.url;
}

/** True when this device keeps the name's avatar as a picture that moves. */
export function storedAvatarMoves(name: string | undefined): boolean {
  const key = usableKey(name);
  return Boolean(key && kept.get(key)?.entry.animated);
}

/** A URL this store made, such as an img reporting it loaded. */
export function isStoredAvatarUrl(src: string | undefined): boolean {
  return Boolean(src && madeUrls.has(src));
}

/** Reads this device's copies; call once, early in the open. */
export function loadStoredAvatars(): Promise<void> {
  if (loading) return loading;
  state = 'loading';
  waitedEnough = false;
  const timer = setTimeout(() => {
    if (state !== 'loading') return;
    waitedEnough = true;
    emit();
  }, AVATAR_STORE_WAIT_MS);
  loading = readAllFrom<StoredAvatar>(AVATAR_STORE).then((entries) => {
    clearTimeout(timer);
    const now = Date.now();
    const unused: string[] = [];
    for (const entry of entries) {
      if (!entry?.key) continue;
      if (
        !(entry.blob instanceof Blob) ||
        now - lastSeen(entry) > FORGET_UNSEEN_MS
      ) {
        unused.push(entry.key);
        continue;
      }
      // A copy saved while these were read is newer.
      if (!kept.has(entry.key)) kept.set(entry.key, { entry });
    }
    state = 'ready';
    emit();
    if (unused.length) void writeTo(AVATAR_STORE, [], unused);
  });
  return loading;
}

/** Settles once this device's copies are read (at once when none are). */
export function whenStoredAvatarsRead(): Promise<void> {
  return loading ?? Promise.resolve();
}

/** A small copy of the picture, or null where the engine can't make one. */
async function shrink(
  image: HTMLImageElement,
  width: number,
  height: number
): Promise<Blob | null> {
  const scale = Math.min(1, AVATAR_SIDE / Math.min(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  if (
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas !== 'undefined'
  ) {
    // Taken from the picture as it is now, before anything else runs.
    const bitmap = await createImageBitmap(image, {
      resizeWidth: w,
      resizeHeight: h,
      resizeQuality: 'high',
    });
    try {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(bitmap, 0, 0);
      return await canvas.convertToBlob({
        type: 'image/webp',
        quality: QUALITY,
      });
    } finally {
      bitmap.close();
    }
  }
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0, w, h);
  return new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/webp', QUALITY)
  );
}

/** A few at a time, so a screen of new avatars doesn't crowd the node. */
async function fewAtATime<T>(task: () => Promise<T>): Promise<T> {
  if (looking >= MAX_LOOKS) {
    await new Promise<void>((go) => waitingLooks.push(go));
  }
  looking += 1;
  try {
    return await task();
  } finally {
    looking -= 1;
    waitingLooks.shift()?.();
  }
}

async function readBytes(
  url: string,
  init?: RequestInit
): Promise<{ bytes: Uint8Array; whole: boolean }> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`avatar ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // A node that ignores the range sends the whole file.
  return { bytes, whole: response.status !== 206 };
}

/**
 * The picture at `url` as it is, when it moves; null when it is a still;
 * undefined when the node couldn't say. Only the file's start is read
 * first: most avatars are stills, and only a GIF needs all of it.
 */
function movingOriginal(url: string): Promise<Blob | null | undefined> {
  return fewAtATime(async () => {
    const head = await readBytes(url, {
      headers: { Range: `bytes=0-${HEAD_BYTES - 1}` },
    });
    let bytes = head.bytes;
    if (!head.whole) {
      if (!pictureMayMove(bytes)) return null;
      // The img just downloaded it: the browser's copy will do.
      bytes = (await readBytes(url, { cache: 'force-cache' })).bytes;
    }
    if (!pictureMoves(bytes)) return null;
    return new Blob([bytes as BlobPart], { type: pictureType(bytes) });
  }).catch(() => undefined);
}

function drop(key: string) {
  const item = kept.get(key);
  if (!item) return;
  kept.delete(key);
  if (item.url) revokeLater(item.url);
}

type Room = 'small' | 'moving';

function roomOf(entry: StoredAvatar): Room {
  return entry.animated ? 'moving' : 'small';
}

const ROOM_BYTES: Record<Room, number> = {
  small: AVATAR_STORE_MAX_BYTES,
  moving: AVATAR_STORE_MAX_MOVING_BYTES,
};

/** Drops the oldest copies over the limits; their keys, to delete. */
function overLimits(): string[] {
  const bytes: Record<Room, number> = { small: 0, moving: 0 };
  for (const { entry } of kept.values()) {
    bytes[roomOf(entry)] += entry.blob.size;
  }
  const tooMany = () => kept.size > AVATAR_STORE_MAX_COUNT;
  const tooBig = (room: Room) => bytes[room] > ROOM_BYTES[room];
  if (!tooMany() && !tooBig('small') && !tooBig('moving')) return [];
  const oldestFirst = [...kept.values()]
    .map(({ entry }) => entry)
    .sort((a, b) => lastSeen(a) - lastSeen(b));
  const removed: string[] = [];
  for (const entry of oldestFirst) {
    const room = roomOf(entry);
    if (!tooMany() && !tooBig(room)) continue;
    bytes[room] -= entry.blob.size;
    drop(entry.key);
    removed.push(entry.key);
  }
  return removed;
}

/** Keeps this copy, in place of any before it; settles once it is written. */
function keep(entry: StoredAvatar): Promise<boolean> {
  const previous = kept.get(entry.key);
  kept.set(entry.key, { entry });
  if (previous?.url) revokeLater(previous.url);
  const removed = overLimits();
  emit();
  return writeTo(AVATAR_STORE, [entry], removed);
}

/**
 * Keeps a copy of a thumbnail that just loaded, unless this device has it
 * already (a version says it is a newer one): small, or as it is when it
 * moves. True when a copy is on its way, so the full picture needn't be held
 * in memory.
 */
export function storeAvatarFrom(
  name: string | undefined,
  image: HTMLImageElement,
  version?: string
): boolean {
  const key = usableKey(name);
  if (state === 'off' || !key || !name || saving.has(key)) return false;
  if (version === undefined && kept.has(key)) return false;
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return false;
  saving.add(key);
  // The small copy is taken now, while the img still shows this picture.
  const small = shrink(image, width, height).catch(() => null);
  const url = image.currentSrc || image.src || qortalAvatarUrl(name);
  void movingOriginal(url)
    .then(async (moving) => {
      // When the node couldn't say, a small copy might stop a GIF: none is
      // kept, and the next time the picture loads asks again.
      if (moving === undefined) return;
      const blob = moving ?? (await small);
      if (!blob || !blob.size) return;
      if (!moving && blob.size > MAX_COPY_BYTES) return;
      const now = Date.now();
      const written = keep({
        key,
        name: name.trim(),
        blob,
        savedAt: now,
        animated: Boolean(moving),
        ...(version === undefined ? {} : { version, checkedAt: now }),
      });
      // Its version comes from the next search, with the others on screen.
      if (version === undefined) queueCheck(key);
      await written;
    })
    .catch(() => undefined)
    .finally(() => saving.delete(key));
  return true;
}

/**
 * A copy kept before moving pictures were may be one frame of a GIF: the
 * first time it shows, the node is asked whether the avatar moves.
 */
function lookForMovement(entry: StoredAvatar) {
  if (entry.animated !== undefined || lookedAtThisOpen.has(entry.key)) return;
  lookedAtThisOpen.add(entry.key);
  void movingOriginal(qortalAvatarUrl(entry.name))
    .then(async (moving) => {
      if (moving === undefined) return; // asked again next open
      const item = kept.get(entry.key);
      // A picture kept meanwhile was looked at already.
      if (!item || item.entry.blob !== entry.blob) return;
      if (!moving) {
        item.entry = { ...item.entry, animated: false };
        await writeTo(AVATAR_STORE, [item.entry]);
        return;
      }
      await keep({
        ...item.entry,
        blob: moving,
        animated: true,
        savedAt: Date.now(),
      });
    })
    .catch(() => undefined);
}

function downloadAgain(entry: StoredAvatar, version: string) {
  if (typeof Image === 'undefined') return;
  const image = new Image();
  // The old copy shows until the new one is kept; a failure keeps it.
  image.onload = () => {
    storeAvatarFrom(entry.name, image, version);
  };
  image.src = qortalAvatarUrl(entry.name);
}

async function flushChecks() {
  checkTimer = null;
  const keys = [...toCheck].slice(0, CHECK_BATCH);
  keys.forEach((key) => toCheck.delete(key));
  if (toCheck.size) {
    checkTimer = setTimeout(() => void flushChecks(), CHECK_WAIT_MS);
  }
  const entries = keys
    .map((key) => kept.get(key)?.entry)
    .filter((entry): entry is StoredAvatar => Boolean(entry));
  if (!entries.length) return;
  let versions: Map<string, string>;
  try {
    versions = await searchAvatarVersions(entries.map((entry) => entry.name));
  } catch {
    return; // The node couldn't say: they are checked next open.
  }
  const now = Date.now();
  const confirmed: StoredAvatar[] = [];
  const gone: string[] = [];
  for (const entry of entries) {
    const item = kept.get(entry.key);
    if (!item || item.entry !== entry) continue; // replaced meanwhile
    const version = versions.get(entry.key);
    if (version === undefined) {
      // Not published any more: the initial shows, as for a missing one.
      gone.push(entry.key);
      drop(entry.key);
    } else if (entry.version !== undefined && entry.version !== version) {
      downloadAgain(entry, version);
    } else {
      item.entry = { ...entry, version, checkedAt: now };
      confirmed.push(item.entry);
    }
  }
  if (gone.length) emit();
  if (confirmed.length || gone.length) {
    await writeTo(AVATAR_STORE, confirmed, gone);
  }
}

function queueCheck(key: string) {
  checkedThisOpen.add(key);
  toCheck.add(key);
  if (!checkTimer) {
    checkTimer = setTimeout(() => void flushChecks(), CHECK_WAIT_MS);
  }
}

/** A copy is on screen: has the avatar changed since it was checked? */
export function noteAvatarShown(name: string | undefined): void {
  const key = usableKey(name);
  const item = key ? kept.get(key) : undefined;
  if (!key || !item) return;
  lookForMovement(item.entry);
  if (checkedThisOpen.has(key)) return;
  const { checkedAt } = item.entry;
  const due =
    alwaysCheck.has(key) ||
    checkedAt === undefined ||
    Date.now() - checkedAt >= AVATAR_CHECK_GAP_MS;
  if (due) queueCheck(key);
}

/** Checked on every open, such as your own, so a new one shows at once. */
export function alwaysCheckAvatar(name: string | undefined): void {
  const key = usableKey(name);
  if (!key) return;
  alwaysCheck.add(key);
  if (kept.has(key) && !checkedThisOpen.has(key)) queueCheck(key);
}

/** Tests: forget everything held in memory (not what the device keeps). */
export function resetAvatarStore(): void {
  for (const url of madeUrls) URL.revokeObjectURL?.(url);
  madeUrls.clear();
  kept.clear();
  saving.clear();
  toCheck.clear();
  checkedThisOpen.clear();
  alwaysCheck.clear();
  lookedAtThisOpen.clear();
  waitingLooks.length = 0;
  looking = 0;
  if (checkTimer) clearTimeout(checkTimer);
  checkTimer = null;
  state = 'off';
  waitedEnough = false;
  loading = null;
  emit();
}
