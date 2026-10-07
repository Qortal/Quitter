import { useCallback } from 'react';
import { useSetAtom, useStore } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import {
  bumpLikeBurst,
  commitLikeAfterAccept,
  likeBurstAtom,
  optimisticLikesAtom,
  setOptimisticLike,
} from '../state/global/likes';
import {
  revPendingAtom,
  toggleRevLikeAtom,
  type LikedRev as Rev,
} from '../state/global/revPending';
import { likePost, unlikePost } from '../utils/postQdn';

// Revs whose like is with Qortal right now, so a second tap waits.
const asking = new Set<string>();

/**
 * Likes or unlikes a Rev, two ways:
 * - `queue` (a double tap) shows the change straight away and keeps it on
 *   this device until it is approved with the others, in one go;
 * - `now` (the heart button) asks Qortal right away, as liking a post does.
 *   A change still waiting with the others is simply taken back instead.
 * Both return false when nothing changed (nobody signed in, declined, or
 * Qortal is still being asked about that Rev).
 */
export function useRevLike(): {
  queue: (rev: Rev, shown: boolean) => boolean;
  now: (rev: Rev, shown: boolean) => Promise<boolean>;
} {
  const { auth, identifierOperations, lists } = useGlobal();
  const store = useStore();
  const toggle = useSetAtom(toggleRevLikeAtom);
  const setBursts = useSetAtom(likeBurstAtom);
  const setOptimisticLikes = useSetAtom(optimisticLikesAtom);

  const signedIn = useCallback(() => {
    if (auth?.name) return true;
    showError('You must be logged in to like a Rev');
    return false;
  }, [auth?.name]);

  const queue = useCallback(
    (rev: Rev, shown: boolean) => {
      if (!signedIn()) return false;
      // The heart already asked; a second like would be asked for again.
      if (asking.has(rev.identifier)) return false;
      toggle({ rev, shown });
      if (!shown) {
        setBursts((current) => bumpLikeBurst(current, rev.identifier));
      }
      return true;
    },
    [signedIn, toggle, setBursts]
  );

  const now = useCallback(
    async (rev: Rev, shown: boolean) => {
      const userName = auth?.name;
      if (!userName) return signedIn();
      if (asking.has(rev.identifier)) return false;
      if (store.get(revPendingAtom).likes[rev.identifier]) {
        return queue(rev, shown);
      }
      const wantLiked = !shown;
      asking.add(rev.identifier);
      try {
        await commitLikeAfterAccept({
          wantLiked,
          publishLike: () =>
            likePost(
              rev.identifier,
              identifierOperations,
              userName,
              lists.addNewResources
            ),
          publishUnlike: () =>
            unlikePost(
              rev.identifier,
              identifierOperations,
              userName,
              lists.deleteResource
            ),
          commit: (liked) => {
            setOptimisticLikes((current) =>
              setOptimisticLike(current, {
                postId: rev.identifier,
                userName,
                liked,
              })
            );
            // Pops for a like, not for a heart put back after a decline.
            if (liked && wantLiked) {
              setBursts((current) => bumpLikeBurst(current, rev.identifier));
            }
          },
        });
        return true;
      } catch (error) {
        showError(
          error instanceof Error && error.message
            ? error.message
            : "The like couldn't be saved. Try again."
        );
        return false;
      } finally {
        asking.delete(rev.identifier);
      }
    },
    [
      signedIn,
      store,
      queue,
      auth?.name,
      identifierOperations,
      lists,
      setOptimisticLikes,
      setBursts,
    ]
  );

  return { queue, now };
}
