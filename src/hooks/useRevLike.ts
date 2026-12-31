import { useCallback } from 'react';
import { useSetAtom, useStore } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import {
  bumpLikeBurst,
  likeBurstAtom,
  likePending,
  optimisticLikesAtom,
} from '../state/global/likes';
import {
  revPendingAtom,
  toggleRevLikeAtom,
  type LikedRev as Rev,
} from '../state/global/revPending';
import { useToggleLike } from './useToggleLike';

/**
 * Likes or unlikes a Rev, two ways:
 * - `queue` (a double tap) shows the change straight away and keeps it on
 *   this device until it is approved with the others, in one go;
 * - `now` (the heart button) shows it at once and asks Qortal right away,
 *   as liking a post does. A change still waiting with the others is simply
 *   taken back instead.
 * Both return false when nothing changed (nobody signed in, declined, or
 * Qortal is still being asked about that Rev).
 */
export function useRevLike(): {
  queue: (rev: Rev, shown: boolean) => boolean;
  now: (rev: Rev, shown: boolean) => Promise<boolean>;
} {
  const { auth } = useGlobal();
  const store = useStore();
  const toggle = useSetAtom(toggleRevLikeAtom);
  const setBursts = useSetAtom(likeBurstAtom);
  const toggleLike = useToggleLike();

  const signedIn = useCallback(() => {
    if (auth?.name) return true;
    showError('Sign in with a Qortal name to like a Rev.');
    return false;
  }, [auth?.name]);

  const queue = useCallback(
    (rev: Rev, shown: boolean) => {
      if (!signedIn()) return false;
      // The heart already asked; a second like would be asked for again.
      if (likePending(store.get(optimisticLikesAtom), rev.identifier)) {
        return false;
      }
      toggle({ rev, shown });
      if (!shown) {
        setBursts((current) => bumpLikeBurst(current, rev.identifier));
      }
      return true;
    },
    [signedIn, store, toggle, setBursts]
  );

  const now = useCallback(
    async (rev: Rev, shown: boolean) => {
      if (!auth?.name) return signedIn();
      if (store.get(revPendingAtom).likes[rev.identifier]) {
        return queue(rev, shown);
      }
      return (await toggleLike(rev.identifier, shown, 'Rev')) === 'saved';
    },
    [auth?.name, signedIn, store, queue, toggleLike]
  );

  return { queue, now };
}
