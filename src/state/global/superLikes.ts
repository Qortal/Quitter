import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import type { SuperLikeRecord } from '../../utils/superLikes';

/**
 * Your own SuperLikes, by post, shown from the moment Hub accepts the
 * payment until the post's own search finds them.
 */
export const ownSuperLikesAtom = atom<Record<string, SuperLikeRecord[]>>({});

/**
 * A payment Hub sent whose SuperLike was never published (the second request
 * was declined or failed). Opening SuperLike on that post again finishes it.
 * Kept on this device, so a reload can't make the next press pay again.
 */
export interface UnfinishedSuperLike {
  postId: string;
  author: string;
  signature: string;
  amount: number;
  emoji: string;
  message: string;
  paidAt: number;
  /** Who paid: another name signed in here can't finish it. */
  viewer?: string;
}

export const UNFINISHED_SUPER_LIKES_KEY = 'torq-unfinished-superlikes';

export const unfinishedSuperLikesAtom = atomWithStorage<
  Record<string, UnfinishedSuperLike>
>(UNFINISHED_SUPER_LIKES_KEY, {}, undefined, { getOnInit: true });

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

/**
 * A Q-Tube SuperLike that was paid but whose comment was never published
 * (declined, failed, or the page closed while Hub asked). Kept on this
 * device by video, so a reload can't make the next press pay again.
 */
export interface UnfinishedQTubeSuperLike {
  viewer: string;
  channel: string;
  metadataIdentifier: string;
  signature: string;
  amount: number;
  comment: string;
  paidAt: number;
}

export const UNFINISHED_QTUBE_SUPER_LIKES_KEY =
  'torq-unfinished-qtube-superlikes';

export const unfinishedQTubeSuperLikesAtom = atomWithStorage<
  Record<string, UnfinishedQTubeSuperLike>
>(UNFINISHED_QTUBE_SUPER_LIKES_KEY, {}, undefined, { getOnInit: true });

/** Where a viewer's unfinished SuperLike on a video is kept. */
export function unfinishedQTubeKey(
  viewer: string,
  channel: string,
  metadataIdentifier: string
): string {
  return `${viewer.toLowerCase()}|${channel.toLowerCase()}|${metadataIdentifier}`;
}

export function withoutKey<T>(
  current: Record<string, T>,
  key: string
): Record<string, T> {
  if (!(key in current)) return current;
  const next = { ...current };
  delete next[key];
  return next;
}
