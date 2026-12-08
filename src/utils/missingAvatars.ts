/**
 * Names that never published an avatar, remembered on this device for a day.
 * Their initial shows at once and the node isn't asked again: on Home these
 * were almost all of the failed requests, and the name switcher asked for
 * every missing one on each open.
 *
 * "Missing" is only ever decided by the node's own search (a name absent from
 * a THUMBNAIL qortal_avatar search never published one), never by an image
 * that failed to load, which can be a node still fetching it.
 */
import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'torq-missing-avatars';
export const MISSING_AVATAR_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_NAMES = 2000;
const SEARCH_BATCH = 40;
// Avatars that fail together (a page of posts) are checked in one search.
const BATCH_WAIT_MS = 120;

let missing: Map<string, number> | null = null; // lower-case name -> expiry
const listeners = new Set<() => void>();

function keyOf(name: string): string {
  return name.trim().toLowerCase();
}

/** How avatars are keyed by name on this device: trimmed, in lower case. */
export const avatarNameKey = keyOf;

function load(): Map<string, number> {
  if (missing) return missing;
  missing = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      const now = Date.now();
      for (const [name, expires] of Object.entries(saved)) {
        if (typeof expires === 'number' && expires > now)
          missing.set(name, expires);
      }
    }
  } catch {
    // Storage can be blocked; the list then lasts until Torq closes.
  }
  return missing;
}

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(load()))
    );
  } catch {
    // Full or blocked storage only costs a repeat check next time.
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

function usable(name: string | undefined): name is string {
  return Boolean(name && name.trim() && name !== 'User');
}

export function isAvatarMissing(name: string | undefined): boolean {
  if (!usable(name)) return false;
  const map = load();
  const key = keyOf(name);
  const expires = map.get(key);
  if (expires === undefined) return false;
  if (expires > Date.now()) return true;
  map.delete(key);
  return false;
}

/** Marks some names missing and clears others, then saves once. */
function update(missingNames: string[], publishedNames: string[]) {
  const map = load();
  let changed = false;
  for (const name of publishedNames) {
    if (map.delete(keyOf(name))) changed = true;
  }
  const expires = Date.now() + MISSING_AVATAR_TTL_MS;
  for (const name of missingNames) {
    const key = keyOf(name);
    map.delete(key); // re-added last: the newest stay when the list is full
    map.set(key, expires);
    changed = true;
  }
  while (map.size > MAX_NAMES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  if (!changed) return;
  save();
  emit();
}

export function markAvatarMissing(name: string): void {
  if (usable(name)) update([name], []);
}

/** The name has an avatar after all (or may have one now): ask for it again. */
export function forgetMissingAvatar(name: string | undefined): void {
  if (usable(name)) update([], [name]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAvatarMissing(name: string | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isAvatarMissing(name),
    () => false
  );
}

type AvatarRow = {
  name?: unknown;
  latestSignature?: unknown;
  updated?: unknown;
  created?: unknown;
};

/** What changes when someone publishes a new avatar. */
function versionOf(row: AvatarRow): string {
  if (typeof row.latestSignature === 'string' && row.latestSignature) {
    return row.latestSignature;
  }
  const time = row.updated ?? row.created;
  return typeof time === 'number' || typeof time === 'string'
    ? String(time)
    : '';
}

/**
 * The published avatars among these names, from one search per 40 names:
 * each one's version (its latest signature), keyed by lower-case name.
 * Names left out never published one, and are remembered as missing.
 * Throws when the node can't be asked; nothing is remembered then.
 */
export async function searchAvatarVersions(
  names: string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(names.filter(usable).map((name) => name.trim()))];
  const versions = new Map<string, string>();
  for (let start = 0; start < unique.length; start += SEARCH_BATCH) {
    const batch = unique.slice(start, start + SEARCH_BATCH);
    const params = new URLSearchParams({
      service: 'THUMBNAIL',
      identifier: 'qortal_avatar',
      exactmatchnames: 'true',
      mode: 'ALL',
      limit: String(batch.length * 2),
    });
    batch.forEach((name) => params.append('name', name));
    const response = await fetch(`/arbitrary/resources/search?${params}`);
    if (!response.ok)
      throw new Error(`Avatar search failed (${response.status})`);
    const rows: unknown = await response.json();
    for (const row of Array.isArray(rows) ? (rows as AvatarRow[]) : []) {
      if (typeof row?.name === 'string') {
        versions.set(keyOf(row.name), versionOf(row));
      }
    }
    const missingNames = batch.filter((name) => !versions.has(keyOf(name)));
    const publishedNames = batch.filter((name) => versions.has(keyOf(name)));
    update(missingNames, publishedNames);
  }
  return versions;
}

/**
 * Which of these names have a published avatar (as written), from one
 * search per 40 names; see searchAvatarVersions.
 */
export async function findPublishedAvatars(
  names: string[]
): Promise<Set<string>> {
  const versions = await searchAvatarVersions(names);
  return new Set(
    names
      .filter(usable)
      .map((name) => name.trim())
      .filter((name) => versions.has(keyOf(name)))
  );
}

const waiting = new Map<string, Array<(isMissing: boolean) => void>>();
let batchTimer: ReturnType<typeof setTimeout> | null = null;

async function flushChecks() {
  batchTimer = null;
  const batch = [...waiting.entries()];
  waiting.clear();
  let published: Set<string> | null = null;
  try {
    published = await findPublishedAvatars(batch.map(([name]) => name));
  } catch {
    published = null;
  }
  for (const [name, resolvers] of batch) {
    // When the node couldn't be asked, the avatar isn't called missing.
    const isMissing = published !== null && !published.has(name);
    resolvers.forEach((resolve) => resolve(isMissing));
  }
}

/**
 * After an avatar failed to load: was it never published? Checks wait a
 * moment so a page of failures goes out as one search.
 */
export function confirmAvatarMissing(
  name: string | undefined
): Promise<boolean> {
  if (!usable(name)) return Promise.resolve(false);
  if (isAvatarMissing(name)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const trimmed = name.trim();
    const list = waiting.get(trimmed);
    if (list) list.push(resolve);
    else waiting.set(trimmed, [resolve]);
    if (!batchTimer)
      batchTimer = setTimeout(() => void flushChecks(), BATCH_WAIT_MS);
  });
}

/** Tests: forget everything, here and in storage. */
export function resetMissingAvatars(): void {
  missing = new Map();
  waiting.clear();
  if (batchTimer) clearTimeout(batchTimer);
  batchTimer = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
  emit();
}
