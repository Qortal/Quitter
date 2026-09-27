import { atom } from 'jotai';

/** How long a removed reply, like row, or repost lingers while it fades out. */
export const VANISH_MS = 420;

/** A published resource the viewer just removed. It stays hidden if Hub accepts. */
export interface RemovedResource {
  name: string;
  identifier: string;
  removedAt?: number;
}

export const removedResourcesAtom = atom<RemovedResource[]>([]);

export function rememberRemoved(
  list: RemovedResource[],
  item: RemovedResource
): RemovedResource[] {
  if (!item.name || !item.identifier) return list;
  if (
    list.some(
      (entry) => entry.name === item.name && entry.identifier === item.identifier
    )
  ) {
    return list;
  }
  return [...list, { ...item, removedAt: item.removedAt ?? Date.now() }];
}

function vanishWindow() {
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return 0;
  }
  return VANISH_MS;
}

export type RemovalPhase = 'visible' | 'vanishing' | 'gone';

export function removalPhase(
  list: RemovedResource[],
  name?: string | null,
  identifier?: string | null,
  now = Date.now()
): RemovalPhase {
  if (!identifier) return 'visible';
  const match = list.find(
    (entry) =>
      entry.identifier === identifier && (!name || !entry.name || entry.name === name)
  );
  if (!match) return 'visible';
  if (!match.removedAt || now - match.removedAt >= vanishWindow()) return 'gone';
  return 'vanishing';
}

/** Identifiers whose fade has finished. Counts and lists drop these. */
export function settledRemovedIdentifierSet(
  list: RemovedResource[],
  now = Date.now()
): Set<string> {
  const ids = new Set<string>();
  const windowMs = vanishWindow();
  for (const entry of list) {
    if (!entry.identifier) continue;
    if (!entry.removedAt || now - entry.removedAt >= windowMs) {
      ids.add(entry.identifier);
    }
  }
  return ids;
}

export function forgetRemoved(
  list: RemovedResource[],
  name: string,
  identifier: string
): RemovedResource[] {
  return list.filter(
    (entry) => entry.name !== name || entry.identifier !== identifier
  );
}

export function isResourceRemoved(
  list: RemovedResource[],
  name?: string | null,
  identifier?: string | null
): boolean {
  if (!name || !identifier) return false;
  return list.some(
    (entry) => entry.name === name && entry.identifier === identifier
  );
}

export function removedIdentifierSet(list: RemovedResource[]): Set<string> {
  return new Set(list.map((entry) => entry.identifier).filter(Boolean));
}

export function dropRemovedPreviews<T extends { identifier: string; replies: T[] }>(
  comments: T[],
  removedIds: Set<string>
): T[] {
  if (removedIds.size === 0) return comments;
  let changed = false;
  const next = comments.flatMap((comment) => {
    if (removedIds.has(comment.identifier)) {
      changed = true;
      return [];
    }
    const replies = dropRemovedPreviews(comment.replies, removedIds);
    if (replies === comment.replies) return [comment];
    changed = true;
    return [{ ...comment, replies }];
  });
  return changed ? next : comments;
}
