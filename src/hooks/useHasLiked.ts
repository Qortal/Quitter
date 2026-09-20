import { useState, useEffect } from 'react';
import { useGlobal, EnumCollisionStrength, useListReturn } from 'qapp-core';
import {
  cachedHashString,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

// Declare qortalRequest as a global function

/**
 * Hook to check if the current user has liked a specific post
 * @param postIdentifier - The identifier of the post
 * @param shouldFetch - Whether to fetch the data (for lazy loading)
 * @returns Object with hasLiked (boolean) and isLoading (boolean)
 */
export function useHasLiked(postIdentifier: string, shouldFetch: boolean = true): {
  hasLiked: boolean;
  isLoading: boolean;
} {
  const { identifierOperations, auth, lists } = useGlobal();
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const listReturn = useListReturn(likeIdentifier || null);

  useEffect(() => {
    // Reset hasFetched when postIdentifier changes
    setHasFetched(false);
    setLikeIdentifier(null);
    setIsLoading(true);
  }, [postIdentifier]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) {
      setIsLoading(false);
      return;
    }
    
    const checkIfLiked = async () => {
      try {
        setIsLoading(true);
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

        const res = await searchQdnResources(lists, {
          identifier: likeIdentifier,
          service: 'DOCUMENT',
        });
        lists.addList(likeIdentifier, res);
        setIsLoading(false);
        setHasFetched(true);
      } catch (error) {
        setIsLoading(false);
        setHasFetched(true);
      }
    };

    checkIfLiked();
  }, [postIdentifier, identifierOperations, auth?.name, shouldFetch, hasFetched, lists]);

  const hasLiked = Boolean(
    auth?.name &&
      (listReturn || []).some((entry: { name?: string; qortalMetadata?: { name?: string } }) => {
        const name = entry?.name || entry?.qortalMetadata?.name || '';
        return name === auth.name;
      })
  );

  return { hasLiked, isLoading };
}
