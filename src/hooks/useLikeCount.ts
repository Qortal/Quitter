import { useState, useEffect } from 'react';
import { useGlobal, EnumCollisionStrength, useListReturn } from 'qapp-core';

// Declare qortalRequest as a global function

/**
 * Hook to fetch and track like count for a specific post
 * @param postIdentifier - The identifier of the post
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of likes for the post
 */
export function useLikeCount(
  postIdentifier: string,
  shouldFetch: boolean = true
): number {
  const { identifierOperations, lists } = useGlobal();
  const [likeIdentifier, setLikeIdentifier] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const listReturn = useListReturn(likeIdentifier || null);

  useEffect(() => {
    // Reset hasFetched when postIdentifier changes
    setHasFetched(false);
    setLikeIdentifier(null);
  }, [postIdentifier]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) return;

    const fetchLikeCount = async () => {
      try {
        if (!postIdentifier || !identifierOperations) return;

        // Get the like identifier by hashing separately and concatenating
        const likeHash = await identifierOperations.hashString(
          'like',
          EnumCollisionStrength.HIGH
        );
        const postHash = await identifierOperations.hashString(
          postIdentifier,
          EnumCollisionStrength.HIGH
        );

        if (!likeHash || !postHash) {
          console.error('Failed to create like identifier');
          return;
        }

        const likeIdentifier = likeHash + postHash;
        setLikeIdentifier(likeIdentifier);

        // Search for all users who have published this like identifier
        const res = await lists.fetchResourcesResultsOnly({
          identifier: likeIdentifier,
          service: 'DOCUMENT',
          limit: 0,
        });
        lists.addList(likeIdentifier, res);
        setHasFetched(true);
      } catch (error) {
        console.error('Error fetching like count:', error);
        setHasFetched(true);
      }
    };

    fetchLikeCount();
  }, [postIdentifier, identifierOperations, shouldFetch, hasFetched, lists]);

  return listReturn?.length || 0;
}
