import { useEffect, useMemo, useState } from 'react';
import { useSearchRetry } from './useSearchRetry';
import { useAtomEntry } from './useAtomEntry';
import { EnumCollisionStrength, useGlobal, useListReturn } from 'qapp-core';
import {
  applyOptimisticLike,
  sameShownLike,
  shownLikesAtom,
} from '../state/global/likes';
import { collectReactionUsers, type ReactionUser } from './reactionUsers';
import {
  cachedHashString,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import { peekLikeSnapshot, writeLikeSnapshot } from '../utils/qdnMemoryCache';
import { feedCountsReady } from '../utils/feedCounts';

export type Liker = ReactionUser;

export interface UseLikesResult {
  count: number;
  likers: Liker[];
  isLoading: boolean;
}

/**
 * Likes for a post. Each like is a DOCUMENT published under the liker's
 * Qortal name with identifier hash('like') + hash(postId).
 */
export function useLikes(
  postIdentifier: string,
  shouldFetch: boolean = true
): UseLikesResult {
  const { identifierOperations, lists } = useGlobal();
  const optimistic = useAtomEntry(
    shownLikesAtom,
    postIdentifier,
    sameShownLike
  );
  const cachedLikes = peekLikeSnapshot(postIdentifier);
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(
    cachedLikes?.identifier ?? null
  );
  const [hasFetched, setHasFetched] = useState(false);
  const listReturn = useListReturn(likeIdentifier || null);
  const { attempt, retryLater } = useSearchRetry(postIdentifier);

  useEffect(() => {
    const cached = peekLikeSnapshot(postIdentifier);
    setHasFetched(false);
    setLikeIdentifier(cached?.identifier ?? null);
    if (cached) {
      lists.addList(cached.identifier, cached.resources);
    }
  }, [lists, postIdentifier]);

  useEffect(() => {
    if (!shouldFetch || hasFetched) return;

    const fetchLikes = async () => {
      try {
        if (!postIdentifier || !identifierOperations) return;

        const likeHash = await cachedHashString(
          identifierOperations,
          'like',
          EnumCollisionStrength.HIGH
        );
        const postHash = await cachedHashString(
          identifierOperations,
          postIdentifier,
          EnumCollisionStrength.HIGH
        );

        if (!likeHash || !postHash) {
          console.error('Failed to create like identifier');
          setHasFetched(true);
          return;
        }

        const identifier = likeHash + postHash;
        setLikeIdentifier(identifier);

        // The feed may be fetching every visible post's likes in one search.
        await feedCountsReady();
        const res = await searchQdnResources(lists, {
          identifier,
          service: 'DOCUMENT',
          limit: 0,
          mode: 'LATEST',
        });
        lists.addList(identifier, res);
        writeLikeSnapshot(postIdentifier, {
          identifier,
          resources: res,
        });
        setHasFetched(true);
      } catch (error) {
        console.error('Error fetching likes:', error);
        if (!retryLater()) setHasFetched(true);
      }
    };

    void fetchLikes();
  }, [
    postIdentifier,
    identifierOperations,
    shouldFetch,
    hasFetched,
    lists,
    attempt,
    retryLater,
  ]);

  const likers = useMemo(
    () =>
      applyOptimisticLike(collectReactionUsers(listReturn || []), optimistic),
    [listReturn, optimistic]
  );

  return {
    count: likers.length,
    likers,
    isLoading: Boolean(shouldFetch && !hasFetched && !peekLikeSnapshot(postIdentifier)),
  };
}
