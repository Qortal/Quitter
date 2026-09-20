import { useState, useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import { ENTITY_REPOST } from '../constants/qdn';
import {
  cachedSearchPrefix,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

// Declare qortalRequest as a global function

/**
 * Hook to check if the current user has reposted a specific post
 * @param postId - The identifier of the original post
 * @param originalAuthor - The name of the original post author
 * @param shouldFetch - Whether to fetch the data (for lazy loading)
 * @returns Object with hasReposted (boolean) and isLoading (boolean)
 */
export function useHasReposted(
  postId: string,
  originalAuthor: string,
  shouldFetch: boolean = true
): { hasReposted: boolean; isLoading: boolean } {
  const [hasReposted, setHasReposted] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const { auth, identifierOperations, lists } = useGlobal();

  useEffect(() => {
    // Reset hasFetched when postId or originalAuthor changes
    setHasFetched(false);
    setHasReposted(false);
    setIsLoading(true);
  }, [postId, originalAuthor]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    const checkHasReposted = async () => {
      try {
        setIsLoading(true);
        if (!postId || !auth?.name || !originalAuthor) {
          setHasReposted(false);
          setIsLoading(false);
          setHasFetched(true);
          return;
        }

        // Don't check if viewing your own original post
        if (auth.name === originalAuthor) {
          setHasReposted(false);
          setIsLoading(false);
          setHasFetched(true);
          return;
        }

        const repostIdentifier = await cachedSearchPrefix(
          identifierOperations,
          ENTITY_REPOST,
          postId
        );
        const response = await searchQdnResources(lists, {
          service: 'DOCUMENT',
          identifier: repostIdentifier,
          prefix: true,
        });

        if (isMounted && Array.isArray(response)) {
          setHasReposted(
            response.some((entry) => {
              const resource = entry as {
                name?: string;
                qortalMetadata?: { name?: string };
              };
              const name = resource.name || resource.qortalMetadata?.name || '';
              return name === auth.name;
            })
          );
          setIsLoading(false);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error checking if user has reposted:', error);
        if (isMounted) {
          setHasReposted(false);
          setIsLoading(false);
          setHasFetched(true);
        }
      }
    };

    checkHasReposted();

    return () => {
      isMounted = false;
    };
  }, [
    postId,
    auth?.name,
    originalAuthor,
    shouldFetch,
    hasFetched,
    identifierOperations,
    lists,
  ]);

  return { hasReposted, isLoading };
}
