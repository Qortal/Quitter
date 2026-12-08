import { useCallback } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { useGlobal } from 'qapp-core';
import { optimisticLikesAtom, setOptimisticLike } from '../state/global/likes';
import {
  clearSavedRevPendingAtom,
  revPendingAtom,
  pendingTotal,
} from '../state/global/revPending';
import { rememberSentRevReply } from './useRevReplies';
import { buildRevBatch, publishRevBatch } from '../utils/revPendingPublish';
import { recordError } from '../utils/errorLog';
import { isHubDecline } from '../utils/hubDecline';

export type RevFlushResult = 'saved' | 'nothing' | 'declined' | 'failed';

type Operations = Parameters<typeof buildRevBatch>[1]['identifierOperations'];

// One request at a time, wherever it was asked from: a second ask waits for
// the first instead of opening another approval in Hub.
let inFlight: Promise<RevFlushResult> | null = null;

/**
 * Saves everything waiting from watching Revs, in one Hub approval. On
 * success the likes count straight away (before searches catch up) and the
 * reactions show as replies; on a decline or a failure everything stays
 * waiting.
 */
export function useRevPendingFlush(): {
  flush: () => Promise<RevFlushResult>;
  count: number;
} {
  const { auth, identifierOperations } = useGlobal();
  const store = useStore();
  const pending = useAtomValue(revPendingAtom);
  const clearSaved = useSetAtom(clearSavedRevPendingAtom);
  const setOptimisticLikes = useSetAtom(optimisticLikesAtom);

  const run = useCallback(async (): Promise<RevFlushResult> => {
    const userName = auth?.name;
    const actions = store.get(revPendingAtom);
    if (!userName || !identifierOperations || !pendingTotal(actions)) {
      return 'nothing';
    }
    const operations = identifierOperations as unknown as Operations;
    try {
      const batch = await buildRevBatch(actions, {
        userName,
        identifierOperations: operations,
      });
      await publishRevBatch(batch, operations);
      setOptimisticLikes((current) =>
        batch.likes.reduce(
          (next, { pending: like }) =>
            setOptimisticLike(next, {
              postId: like.revIdentifier,
              userName,
              liked: like.liked,
            }),
          current
        )
      );
      batch.reactions.forEach(({ reply }) => rememberSentRevReply(reply));
      clearSaved({
        likes: batch.likes.map(({ pending: like }) => like),
        reactions: batch.reactions.map(({ pending: reaction }) => reaction),
      });
      return 'saved';
    } catch (error) {
      if (isHubDecline(error)) return 'declined';
      recordError(error, 'Rev likes and replies');
      return 'failed';
    }
  }, [auth?.name, identifierOperations, store, clearSaved, setOptimisticLikes]);

  const flush = useCallback(() => {
    if (!inFlight) {
      inFlight = run().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }, [run]);

  return { flush, count: pendingTotal(pending) };
}
