import { useCallback } from 'react';
import { useStore } from 'jotai';
import { showError, useGlobal } from 'qapp-core';
import {
  bumpLikeBurst,
  likeBurstAtom,
  likeOptimistically,
  optimisticLikesAtom,
  type LikeOutcome,
} from '../state/global/likes';
import { likePost, unlikePost } from '../utils/postQdn';
import { isHubDecline } from '../utils/hubDecline';

/**
 * Likes or unlikes a post or Rev the moment it is tapped. The heart shows
 * pending until Hub answers, which with an app budget is after the whole
 * publish and without one after Accept. A decline puts it back quietly.
 */
export function useToggleLike(): (
  postId: string,
  isLiked: boolean,
  what?: 'post' | 'Rev'
) => Promise<LikeOutcome> {
  const { auth, identifierOperations, lists } = useGlobal();
  const store = useStore();
  const userName = auth?.name;

  return useCallback(
    async (postId, isLiked, what = 'post') => {
      if (!userName) {
        showError(`Sign in with a Qortal name to like a ${what}.`);
        return 'failed';
      }
      const wantLiked = !isLiked;
      const { outcome, error } = await likeOptimistically({
        postId,
        userName,
        wantLiked,
        read: () => store.get(optimisticLikesAtom),
        write: (update) =>
          store.set(optimisticLikesAtom, (current) => update(current)),
        publish: (liked) =>
          liked
            ? likePost(
                postId,
                identifierOperations,
                userName,
                lists.addNewResources
              )
            : unlikePost(
                postId,
                identifierOperations,
                userName,
                lists.deleteResource
              ),
        isDecline: isHubDecline,
      });
      if (outcome === 'saved' && wantLiked) {
        store.set(likeBurstAtom, (current) => bumpLikeBurst(current, postId));
      }
      if (outcome === 'failed') {
        console.error('Like was not saved:', error);
        showError(
          wantLiked
            ? `Couldn't like this ${what}.`
            : `Couldn't remove your like.`
        );
      }
      return outcome;
    },
    [identifierOperations, lists, store, userName]
  );
}
