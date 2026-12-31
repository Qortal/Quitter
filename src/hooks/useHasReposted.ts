import { useState, useEffect } from 'react';
import { useSearchRetry } from './useSearchRetry';
import { useAtomEntry } from './useAtomEntry';
import { useGlobal } from 'qapp-core';
import { ENTITY_REPOST } from '../constants/qdn';
import { optimisticRepostsAtom } from '../state/global/reposts';
import {
  cachedSearchPrefix,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import { feedCountsReady } from '../utils/feedCounts';

export interface RepostResourceRef {
  name: string;
  identifier: string;
}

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
): {
  hasReposted: boolean;
  isLoading: boolean;
  repostResource: RepostResourceRef | null;
} {
  const [hasReposted, setHasReposted] = useState<boolean>(false);
  const [repostResource, setRepostResource] = useState<RepostResourceRef | null>(
    null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const { auth, identifierOperations, lists } = useGlobal();
  const { attempt, retryLater } = useSearchRetry(
    `${postId}:${originalAuthor}:${auth?.name ?? ''}`
  );
  const optimistic = useAtomEntry(optimisticRepostsAtom, postId);

  useEffect(() => {
    // Reset hasFetched when postId or originalAuthor changes
    setHasFetched(false);
    setHasReposted(false);
    setRepostResource(null);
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
          setRepostResource(null);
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
        if (!repostIdentifier) {
          setIsLoading(false);
          setHasFetched(true);
          return;
        }
        await feedCountsReady();
        const response = await searchQdnResources(lists, {
          service: 'DOCUMENT',
          identifier: repostIdentifier,
          prefix: true,
          limit: 0,
          mode: 'LATEST',
        });

        if (isMounted && Array.isArray(response)) {
          const mine = response.find((entry) => {
            const resource = entry as {
              name?: string;
              identifier?: string;
              qortalMetadata?: { name?: string; identifier?: string };
            };
            const name = resource.name || resource.qortalMetadata?.name || '';
            return name === auth.name;
          }) as
            | {
                name?: string;
                identifier?: string;
                qortalMetadata?: { name?: string; identifier?: string };
              }
            | undefined;
          const name = mine?.name || mine?.qortalMetadata?.name || '';
          const identifier =
            mine?.identifier || mine?.qortalMetadata?.identifier || '';
          setHasReposted(Boolean(mine));
          setRepostResource(name && identifier ? { name, identifier } : null);
          setIsLoading(false);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error checking if user has reposted:', error);
        if (isMounted) {
          setIsLoading(false);
          if (!retryLater()) {
            setHasReposted(false);
            setRepostResource(null);
            setHasFetched(true);
          }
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
    attempt,
    retryLater,
  ]);

  const override =
    optimistic && auth?.name && optimistic.userName === auth.name
      ? optimistic
      : null;
  const viewerRepost = override ? override.reposted : hasReposted;
  const resource = override
    ? override.reposted
      ? override.resource || repostResource
      : null
    : repostResource;

  return { hasReposted: viewerRepost, isLoading, repostResource: resource };
}
