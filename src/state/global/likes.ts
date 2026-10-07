import { atom } from 'jotai';
import type { ReactionUser } from '../../hooks/reactionUsers';
import { revPendingAtom, revPendingOwnerAtom } from './revPending';

export interface OptimisticLike {
  postId: string;
  userName: string;
  liked: boolean;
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

/** Increments when a like is accepted, so the heart can play once. */
export const likeBurstAtom = atom<Record<string, number>>({});

export function bumpLikeBurst(
  bursts: Record<string, number>,
  postId: string
): Record<string, number> {
  return { ...bursts, [postId]: (bursts[postId] ?? 0) + 1 };
}

/**
 * A like fills the heart only after Hub accepts the request.
 * An unlike clears the heart immediately and restores it if Hub declines.
 */
export async function commitLikeAfterAccept(input: {
  wantLiked: boolean;
  publishLike: () => Promise<unknown>;
  publishUnlike: () => Promise<unknown>;
  commit: (liked: boolean) => void;
}): Promise<void> {
  if (input.wantLiked) {
    await input.publishLike();
    input.commit(true);
    return;
  }
  input.commit(false);
  try {
    await input.publishUnlike();
  } catch (error) {
    input.commit(true);
    throw error;
  }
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
