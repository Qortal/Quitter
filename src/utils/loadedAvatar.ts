import { useEffect, useSyncExternalStore } from 'react';
import {
  avatarStorePending,
  isStoredAvatarUrl,
  noteAvatarShown,
  resetAvatarStore,
  storeAvatarFrom,
  storedAvatarMoves,
  storedAvatarUrl,
  subscribeStoredAvatars,
} from './avatarStore';
import { qortalAvatarUrl } from './mentionSearch';
import {
  forgetMissingAvatar,
  isAvatarMissing,
  useAvatarMissing,
} from './missingAvatars';

const loaded = new Map<string, string>();
const listeners = new Set<() => void>();

/**
 * The node sends no cache headers, so a picture no element holds any more is
 * downloaded again the next time it shows: a feed card coming back from off
 * screen fetched its avatar again. An Image held here keeps the browser's
 * copy, and an img with the same URL uses it at once.
 */
const KEEP_PICTURES = 300;
const keptPictures = new Map<string, HTMLImageElement>();

export function keepAvatarPicture(
  src: string | undefined,
  image?: HTMLImageElement
): void {
  if (!src || /^(blob|data):/.test(src) || keptPictures.has(src)) return;
  let picture = image;
  if (!picture) {
    if (typeof Image === 'undefined') return;
    picture = new Image();
    picture.src = src;
  }
  keptPictures.set(src, picture);
  if (keptPictures.size > KEEP_PICTURES) {
    const oldest = keptPictures.keys().next().value;
    if (oldest !== undefined) keptPictures.delete(oldest);
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

/** The name's own thumbnail, not some other picture shown for it. */
function isAvatarOf(src: string, name: string): boolean {
  const path = `/THUMBNAIL/${encodeURIComponent(name.trim())}/qortal_avatar`;
  return src.toLowerCase().includes(path.toLowerCase());
}

export function rememberLoadedAvatar(
  name: string | undefined,
  src: string | undefined,
  image?: HTMLImageElement
) {
  if (!name || name === 'User' || !src) return;
  // This device's own copy: it is already where every avatar looks.
  if (isStoredAvatarUrl(src)) return;
  // A thumbnail that loads was published after all (since the check).
  if (src.includes('/THUMBNAIL/')) forgetMissingAvatar(name);
  // Kept small on this device, it shows at once next time, and the full
  // picture needn't stay in memory.
  const copying =
    image !== undefined &&
    isAvatarOf(src, name) &&
    storeAvatarFrom(name, image);
  if (!copying) keepAvatarPicture(src);
  if (loaded.get(name) === src) return;
  loaded.set(name, src);
  emit();
}

/** The picture to show at once: this device's copy, else one loaded this open. */
export function loadedAvatarSrc(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return storedAvatarUrl(name) ?? loaded.get(name);
}

export function avatarDisplayUrl(name: string | undefined): string | undefined {
  if (!name || name === 'User') return undefined;
  const known = loadedAvatarSrc(name);
  if (known) return known;
  return isAvatarMissing(name) ? undefined : qortalAvatarUrl(name);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const stopStore = subscribeStoredAvatars(listener);
  return () => {
    listeners.delete(listener);
    stopStore();
  };
}

export function useLoadedAvatar(name: string | undefined): string | undefined {
  const src = useSyncExternalStore(
    subscribe,
    () => loadedAvatarSrc(name),
    () => undefined
  );
  // A copy from this device is checked against the node now and then.
  const fromDevice = src !== undefined && isStoredAvatarUrl(src);
  useEffect(() => {
    if (fromDevice) noteAvatarShown(name);
  }, [fromDevice, name]);
  return src;
}

/** True once this device knows the name's avatar moves (a GIF, say). */
export function useAvatarMoves(name: string | undefined): boolean {
  return useSyncExternalStore(
    subscribeStoredAvatars,
    () => storedAvatarMoves(name),
    () => false
  );
}

/**
 * True for a moment at the start of an open, while this device's copies are
 * read: an avatar waits rather than download one it may already have.
 */
export function useAvatarStorePending(): boolean {
  return useSyncExternalStore(
    subscribeStoredAvatars,
    avatarStorePending,
    () => false
  );
}

/**
 * The picture for a name: the one already loaded elsewhere, none for a name
 * that never published one (its initial shows at once), else its thumbnail.
 * For plain avatars; QortalAvatar does the same and also retries.
 */
export function useAvatarSrc(name: string | undefined): string | undefined {
  const known = useLoadedAvatar(name);
  const missing = useAvatarMissing(name);
  const waiting = useAvatarStorePending();
  if (!name || name === 'User') return undefined;
  if (known) return known;
  return missing || waiting ? undefined : qortalAvatarUrl(name);
}

export function resetLoadedAvatars() {
  loaded.clear();
  keptPictures.clear();
  resetAvatarStore();
  emit();
}
