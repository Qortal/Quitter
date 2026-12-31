import { useSyncExternalStore } from 'react';

export type ReplyCountSnapshot = {
  count: number;
  directCount: number;
  settled: boolean;
};

const EMPTY_REPLY_COUNT: ReplyCountSnapshot = {
  count: 0,
  directCount: 0,
  settled: true,
};

const snapshots = new Map<string, ReplyCountSnapshot>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** The reply badge already counted these. The open thread reads the same snapshot. */
export function peekReplyCount(
  postId: string | undefined
): ReplyCountSnapshot | undefined {
  if (!postId) return undefined;
  return snapshots.get(postId);
}

export function publishReplyCount(
  postId: string | undefined,
  next: ReplyCountSnapshot
) {
  if (!postId) return;
  const prev = snapshots.get(postId);
  if (
    prev &&
    prev.count === next.count &&
    prev.directCount === next.directCount &&
    prev.settled === next.settled
  ) {
    return;
  }
  snapshots.set(postId, next);
  emit();
}

export function resetReplyCounts() {
  snapshots.clear();
  emit();
}

export function useReplyCountSnapshot(
  postId: string | undefined
): ReplyCountSnapshot {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () =>
      postId ? (snapshots.get(postId) ?? EMPTY_REPLY_COUNT) : EMPTY_REPLY_COUNT,
    () => EMPTY_REPLY_COUNT
  );
}
