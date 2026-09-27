import { atom } from 'jotai';

export interface OptimisticVote {
  postId: string;
  optionId: string;
  previousOptionId: string | null;
  userName: string;
}

export const optimisticVotesAtom = atom<Record<string, OptimisticVote>>({});

/** Lowercased voter name to the option text they chose, keyed by poll post id. */
export const publishedPollChoicesAtom = atom<
  Record<string, Record<string, string>>
>({});

export function setOptimisticVote(
  votes: Record<string, OptimisticVote>,
  vote: OptimisticVote
): Record<string, OptimisticVote> {
  return { ...votes, [vote.postId]: vote };
}

export function clearOptimisticVote(
  votes: Record<string, OptimisticVote>,
  postId: string
): Record<string, OptimisticVote> {
  if (!votes[postId]) return votes;
  const next = { ...votes };
  delete next[postId];
  return next;
}
