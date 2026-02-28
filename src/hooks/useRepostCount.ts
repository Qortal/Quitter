import { useState, useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import { ENTITY_REPOST } from '../constants/qdn';

// Declare qortalRequest as a global function

/**
 * Hook to fetch and track repost count for a specific post
 * @param postId - The identifier of the post
 * @param originalAuthor - The name of the original post author
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of reposts for the post
 */
export function useRepostCount(postId: string, originalAuthor: string, shouldFetch: boolean = true): number {
  const [repostCount, setRepostCount] = useState<number>(0);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const { identifierOperations, lists } = useGlobal();
  
  useEffect(() => {
    // Reset hasFetched when postId or originalAuthor changes
    setHasFetched(false);
    setRepostCount(0);
  }, [postId, originalAuthor]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) return;
    
    let isMounted = true;

    const fetchRepostCount = async () => {
      try {
        if (!postId || !originalAuthor) return;

        const repostIdentifier = await identifierOperations.buildSearchPrefix(
          ENTITY_REPOST,
          postId
        );

        const response = await lists.fetchResourcesResultsOnly({
          service: 'DOCUMENT',
          identifier: repostIdentifier,
          limit: 1,
          prefix: true,
        });

        if (isMounted && Array.isArray(response)) {
          // Count unique names that are not the original author
          const uniqueReposters = new Set<string>();
          response.forEach((resource: any) => {
            if (resource.name && resource.name !== originalAuthor) {
              uniqueReposters.add(resource.name);
            }
          });
          setRepostCount(uniqueReposters.size);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching repost count:', error);
        if (isMounted) {
          setRepostCount(0);
          setHasFetched(true);
        }
      }
    };

    fetchRepostCount();

    return () => {
      isMounted = false;
    };
  }, [postId, originalAuthor, shouldFetch, hasFetched, identifierOperations, lists]);

  return repostCount;
}
