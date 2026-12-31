import { useState, useEffect } from 'react';
import { useSearchRetry } from './useSearchRetry';
import { useAtomEntry } from './useAtomEntry';
import { useGlobal, EnumCollisionStrength, useListReturn } from 'qapp-core';
import { sameShownLike, shownLikesAtom } from '../state/global/likes';
import {
  cachedHashString,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import { peekLikeSnapshot, writeLikeSnapshot } from '../utils/qdnMemoryCache';
import { feedCountsReady } from '../utils/feedCounts';

// Declare qortalRequest as a global function

/**
 * Hook to check if the current user has liked a specific post
 * @param postIdentifier - The identifier of the post
 * @param shouldFetch - Whether to fetch the data (for lazy loading)
 * @returns Object with hasLiked (boolean) and isLoading (boolean)
 */
export function useHasLiked(postIdentifier: string, shouldFetch: boolean = true): {
  hasLiked: boolean;
  /** Shown already, while Hub is still publishing the like or unlike. */
  likePending: boolean;
  isLoading: boolean;
} {
  const { identifierOperations, auth, lists } = useGlobal();
  const optimistic = useAtomEntry(
    shownLikesAtom,
    postIdentifier,
    sameShownLike
  );
  const cachedLikes = peekLikeSnapshot(postIdentifier);
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(
    cachedLikes?.identifier ?? null
  );
  const [isLoading, setIsLoading] = useState<boolean>(!cachedLikes);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const listReturn = useListReturn(likeIdentifier || null);
  const { attempt, retryLater } = useSearchRetry(postIdentifier);

  useEffect(() => {
    const cached = peekLikeSnapshot(postIdentifier);
    setHasFetched(false);
    setLikeIdentifier(cached?.identifier ?? null);
    setIsLoading(!cached);
    if (cached) {
      lists.addList(cached.identifier, cached.resources);
    }
  }, [lists, postIdentifier]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) {
      setIsLoading(false);
      return;
    }
    
    const checkIfLiked = async () => {
      try {
        if (!peekLikeSnapshot(postIdentifier)) {
          setIsLoading(true);
        }
        if (!postIdentifier || !identifierOperations || !auth?.name) {
          setIsLoading(false);
          setHasFetched(true);
          return;
        }

        // Create the like identifier by hashing separately and concatenating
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
          setIsLoading(false);
          setHasFetched(true);
          return;
        }

        const likeIdentifier = likeHash + postHash;
        setLikeIdentifier(likeIdentifier);

        await feedCountsReady();
        const res = await searchQdnResources(lists, {
          identifier: likeIdentifier,
          service: 'DOCUMENT',
          limit: 0,
          mode: 'LATEST',
        });
        lists.addList(likeIdentifier, res);
        writeLikeSnapshot(postIdentifier, {
          identifier: likeIdentifier,
          resources: res,
        });
        setIsLoading(false);
        setHasFetched(true);
      } catch {
        setIsLoading(false);
        if (!retryLater()) setHasFetched(true);
      }
    };

    checkIfLiked();
  }, [
    postIdentifier,
    identifierOperations,
    auth?.name,
    shouldFetch,
    hasFetched,
    lists,
    attempt,
    retryLater,
  ]);

  const remoteLiked = Boolean(
    auth?.name &&
      (listReturn || []).some((entry: { name?: string; qortalMetadata?: { name?: string } }) => {
        const name = entry?.name || entry?.qortalMetadata?.name || '';
        return name === auth.name;
      })
  );
  const mine = Boolean(
    optimistic && auth?.name && optimistic.userName === auth.name
  );
  const hasLiked = mine ? Boolean(optimistic?.liked) : remoteLiked;
  const likePending = mine && Boolean(optimistic?.pending);

  return { hasLiked, likePending, isLoading };
}
