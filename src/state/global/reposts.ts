import { atom } from 'jotai';
import type { ReactionUser } from '../../hooks/reactionUsers';

export interface OptimisticRepost {
  postId: string;
  userName: string;
  reposted: boolean;
  resource?: { name: string; identifier: string } | null;
}

export const optimisticRepostsAtom = atom<Record<string, OptimisticRepost>>({});

/** Original post ids whose unrepost request is still waiting on Hub. */
export const repostBusyAtom = atom<Record<string, boolean>>({});

export function setOptimisticRepost(
  reposts: Record<string, OptimisticRepost>,
  repost: OptimisticRepost
): Record<string, OptimisticRepost> {
  return { ...reposts, [repost.postId]: repost };
}

export function setRepostBusy(
  busy: Record<string, boolean>,
  postId: string,
  isBusy: boolean
): Record<string, boolean> {
  if (!isBusy) {
    if (!busy[postId]) return busy;
    const next = { ...busy };
    delete next[postId];
    return next;
  }
  if (busy[postId]) return busy;
  return { ...busy, [postId]: true };
}

export function applyOptimisticRepost(
  users: ReactionUser[],
  optimistic?: OptimisticRepost | null
): ReactionUser[] {
  if (!optimistic?.userName) return users;
  const already = users.some((user) => user.userName === optimistic.userName);
  if (optimistic.reposted) {
    if (already) return users;
    return [{ userName: optimistic.userName, timestamp: Date.now() }, ...users];
  }
  if (!already) return users;
  return users.filter((user) => user.userName !== optimistic.userName);
}
