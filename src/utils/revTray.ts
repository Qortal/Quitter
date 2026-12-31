/**
 * Who shows in the Revs row, and in what order. Pure, so the poller and the
 * tests share it.
 */
import { REV_ACTIVE_WINDOW_MS, REV_MAX_ACTIVE } from '../constants/revs';
import { revRowsNewestAt, sortRevRows } from './revOrder';
import type { RevRow } from './revQdn';

export interface RevTrayUser {
  name: string;
  /** Revs ready to play, oldest first: the order they play in. */
  revs: RevRow[];
  newestAt: number;
  followed: boolean;
  /** Some of these Revs have not been watched on this device. */
  unseen: boolean;
}

/**
 * Revs still in the row: from the last 7 days, the newest 10 per person,
 * newest first (the reverse of the order they play in).
 */
export function activeRevsByName(
  rows: RevRow[],
  now = Date.now()
): Map<string, RevRow[]> {
  const since = now - REV_ACTIVE_WINDOW_MS;
  const byName = new Map<string, RevRow[]>();
  const seenIds = new Set<string>();
  for (const row of rows) {
    if (row.created < since || row.created > now + 60_000) continue;
    if (seenIds.has(row.identifier)) continue;
    seenIds.add(row.identifier);
    const list = byName.get(row.name) ?? [];
    list.push(row);
    byName.set(row.name, list);
  }
  for (const [name, list] of byName) {
    byName.set(name, sortRevRows(list, 'newest').slice(0, REV_MAX_ACTIVE));
  }
  return byName;
}

export function hasUnseen(
  revs: Pick<RevRow, 'identifier'>[],
  seen: Record<string, number>
): boolean {
  return revs.some((rev) => !seen[rev.identifier]);
}

/** Index of the first Rev to play: the oldest one not yet watched. */
export function firstUnseenIndex(
  revs: Pick<RevRow, 'identifier'>[],
  seen: Record<string, number>
): number {
  const index = revs.findIndex((rev) => !seen[rev.identifier]);
  return index === -1 ? 0 : index;
}

/**
 * Unwatched before watched; within each, people you follow first; then the
 * newest Rev first.
 */
export function orderTrayUsers(users: RevTrayUser[]): RevTrayUser[] {
  return [...users].sort(
    (a, b) =>
      Number(b.unseen) - Number(a.unseen) ||
      Number(b.followed) - Number(a.followed) ||
      b.newestAt - a.newestAt ||
      a.name.localeCompare(b.name)
  );
}

/** How long a watched Rev is remembered. */
export const REV_SEEN_KEEP_MS = 180 * 24 * 60 * 60 * 1000;
/** The most watched Revs remembered; the ones watched last stay. */
export const REV_SEEN_KEEP_MAX = 2000;

/**
 * Watched Revs are remembered for half a year, long after they leave the
 * top bar, so a profile's calendar can tell the days already watched.
 */
export function pruneSeen(
  seen: Record<string, number>,
  now = Date.now()
): Record<string, number> {
  const keepAfter = now - REV_SEEN_KEEP_MS;
  const kept = Object.entries(seen).filter(
    ([, at]) => typeof at === 'number' && at >= keepAfter
  );
  if (kept.length > REV_SEEN_KEEP_MAX) {
    kept.sort((a, b) => b[1] - a[1]);
    kept.length = REV_SEEN_KEEP_MAX;
  }
  return Object.fromEntries(kept);
}

/** "New Rev from Ann", or "New Revs from Ann and 2 others". */
export function newRevLabel(names: string[]): string {
  if (names.length <= 1) return `New Rev from ${names[0] ?? ''}`.trim();
  const others = names.length - 1;
  return `New Revs from ${names[0]} and ${others} ${others === 1 ? 'other' : 'others'}`;
}

export type RevRingState = 'new' | 'seen' | undefined;

/** The ring for one person's avatar: bright gold while unwatched, dim after. */
export function ringFor(
  tray: { own: RevTrayUser | null; others: RevTrayUser[] },
  name: string | undefined
): RevRingState {
  if (!name) return undefined;
  const user =
    tray.own?.name === name
      ? tray.own
      : tray.others.find((other) => other.name === name);
  if (!user?.revs.length) return undefined;
  return user.unseen ? 'new' : 'seen';
}

interface TrayEntryLike {
  name: string;
  revs: RevRow[];
  newestAt: number;
  followed: boolean;
  own: boolean;
}

/**
 * Adds Revs you just posted to your own entry (or makes one), before the
 * background check has fetched them, so your ring shows straight away.
 * Like everyone's, it keeps only your newest 10: after two sets of 10, the
 * fetched entry may still hold the first set while the second waits here.
 */
export function withOwnPending<T extends TrayEntryLike>(
  entries: T[],
  pending: RevRow[]
): T[] {
  if (!pending.length) return entries;
  const name = pending[0].name;
  const index = entries.findIndex((entry) => entry.own || entry.name === name);
  const current = index >= 0 ? entries[index] : null;
  const byId = new Map<string, RevRow>();
  for (const row of [...(current?.revs ?? []), ...pending]) {
    if (!byId.has(row.identifier)) byId.set(row.identifier, row);
  }
  // The last 10 to play are the newest 10.
  const revs = sortRevRows([...byId.values()], 'oldest').slice(-REV_MAX_ACTIVE);
  const merged = {
    ...(current ?? { name, followed: false }),
    own: true,
    revs,
    newestAt: revRowsNewestAt(revs),
  } as T;
  if (!current) return [...entries, merged];
  return entries.map((entry, at) => (at === index ? merged : entry));
}
