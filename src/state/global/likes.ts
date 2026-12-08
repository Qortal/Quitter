import { atom } from 'jotai';
import type { ReactionUser } from '../../hooks/reactionUsers';
import { revPendingAtom, revPendingOwnerAtom } from './revPending';

export interface OptimisticLike {
  postId: string;
  userName: string;
  liked: boolean;
  /** Shown at once while Hub publishes it; more taps wait for Hub's answer. */
  pending?: boolean;
}

export const optimisticLikesAtom = atom<Record<string, OptimisticLike>>({});

/**
 * Optimistic likes, plus Rev likes still waiting for approval: those show as
 * given (or taken back) until they are saved or discarded.
 */
export const shownLikesAtom = atom((get) => {
  const likes = get(optimisticLikesAtom);
  const owner = get(revPendingOwnerAtom);
  const waiting = Object.values(get(revPendingAtom).likes);
  if (!owner || !waiting.length) return likes;
  const shown = { ...likes };
  for (const like of waiting) {
    shown[like.revIdentifier] = {
      postId: like.revIdentifier,
      userName: owner,
      liked: like.liked,
    };
  }
  return shown;
});

/**
 * Rev likes are rebuilt each time the map is, so a card compares its own
 * entry by value and stays put when another post's like changes.
 */
export function sameShownLike(
  a: OptimisticLike | undefined,
  b: OptimisticLike | undefined
): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.postId === b.postId &&
      a.userName === b.userName &&
      a.liked === b.liked &&
      a.pending === b.pending)
  );
}

/** Increments when a like is saved, so the heart can play once. */
export const likeBurstAtom = atom<Record<string, number>>({});

export function bumpLikeBurst(
  bursts: Record<string, number>,
  postId: string
): Record<string, number> {
  return { ...bursts, [postId]: (bursts[postId] ?? 0) + 1 };
}

export type LikeOutcome = 'saved' | 'busy' | 'declined' | 'failed';

type OptimisticLikes = Record<string, OptimisticLike>;

/** A like or unlike of this post is still waiting on Hub. */
export function likePending(likes: OptimisticLikes, postId: string): boolean {
  return Boolean(likes[postId]?.pending);
}

/**
 * Shows a like or unlike at once, as pending, then asks Hub to publish it.
 * Hub answers only once the publish is done (with an app budget there is no
 * window) or declined, and a pending heart ignores taps until then. Saved,
 * the heart turns solid; declined or failed, it goes back to how it was.
 */
export async function likeOptimistically(input: {
  postId: string;
  userName: string;
  wantLiked: boolean;
  read: () => OptimisticLikes;
  write: (update: (current: OptimisticLikes) => OptimisticLikes) => void;
  publish: (liked: boolean) => Promise<unknown>;
  isDecline: (error: unknown) => boolean;
}): Promise<{ outcome: LikeOutcome; error?: unknown }> {
  const { postId, userName, wantLiked } = input;
  const before = input.read()[postId];
  if (before?.pending) return { outcome: 'busy' };

  const pending: OptimisticLike = {
    postId,
    userName,
    liked: wantLiked,
    pending: true,
  };
  input.write((current) => setOptimisticLike(current, pending));
  // Only this tap's own pending like is replaced.
  const settle = (next: OptimisticLike | undefined) =>
    input.write((current) => {
      if (current[postId] !== pending) return current;
      return next
        ? setOptimisticLike(current, next)
        : clearOptimisticLike(current, postId);
    });

  try {
    await input.publish(wantLiked);
  } catch (error) {
    settle(before);
    return input.isDecline(error)
      ? { outcome: 'declined' }
      : { outcome: 'failed', error };
  }
  settle({ postId, userName, liked: wantLiked });
  return { outcome: 'saved' };
}

export function setOptimisticLike(
  likes: Record<string, OptimisticLike>,
  like: OptimisticLike
): Record<string, OptimisticLike> {
  return { ...likes, [like.postId]: like };
}

export function clearOptimisticLike(
  likes: Record<string, OptimisticLike>,
  postId: string
): Record<string, OptimisticLike> {
  if (!likes[postId]) return likes;
  const next = { ...likes };
  delete next[postId];
  return next;
}

export function applyOptimisticLike(
  likers: ReactionUser[],
  optimistic?: OptimisticLike | null
): ReactionUser[] {
  if (!optimistic?.userName) return likers;
  const already = likers.some(
    (liker) => liker.userName === optimistic.userName
  );
  if (optimistic.liked) {
    if (already) return likers;
    return [
      { userName: optimistic.userName, timestamp: Date.now() },
      ...likers,
    ];
  }
  if (!already) return likers;
  return likers.filter((liker) => liker.userName !== optimistic.userName);
}
