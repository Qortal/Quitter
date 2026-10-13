import { atom } from 'jotai';
import type { SuperLikeRecord } from '../../utils/superLikes';

/**
 * Your own SuperLikes, by post, shown from the moment Hub accepts the
 * payment until the post's own search finds them.
 */
export const ownSuperLikesAtom = atom<Record<string, SuperLikeRecord[]>>({});

/**
 * A payment Hub sent whose SuperLike was never published (the second request
 * was declined or failed). Opening SuperLike on that post again finishes it.
 */
export interface UnfinishedSuperLike {
  postId: string;
  author: string;
  signature: string;
  amount: number;
  emoji: string;
  message: string;
  paidAt: number;
}

export const unfinishedSuperLikesAtom = atom<
  Record<string, UnfinishedSuperLike>
>({});

/** Bumps when a SuperLike lands on a post, so its frame can shine once. */
export const superLikeBurstAtom = atom<Record<string, number>>({});

export function addOwnSuperLike(
  current: Record<string, SuperLikeRecord[]>,
  record: SuperLikeRecord
): Record<string, SuperLikeRecord[]> {
  const list = (current[record.postId] || []).filter(
    (item) => item.signature !== record.signature
  );
  return { ...current, [record.postId]: [record, ...list] };
}

export function dropOwnSuperLike(
  current: Record<string, SuperLikeRecord[]>,
  postId: string,
  signature: string
): Record<string, SuperLikeRecord[]> {
  const list = current[postId];
  if (!list?.some((item) => item.signature === signature)) return current;
  const next = list.filter((item) => item.signature !== signature);
  const copy = { ...current };
  if (next.length) copy[postId] = next;
  else delete copy[postId];
  return copy;
}
