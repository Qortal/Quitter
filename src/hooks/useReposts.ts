import { useEffect, useState } from 'react';
import { useSearchRetry } from './useSearchRetry';
import { useAtomEntry } from './useAtomEntry';
import { useGlobal } from 'qapp-core';
import { ENTITY_REPOST } from '../constants/qdn';
import {
  applyOptimisticRepost,
  optimisticRepostsAtom,
} from '../state/global/reposts';
import { collectReactionUsers, type ReactionUser } from './reactionUsers';
import {
  cachedSearchPrefix,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import { feedCountsReady } from '../utils/feedCounts';

export interface UseRepostsResult {
  count: number;
  users: ReactionUser[];
  isLoading: boolean;
}

export function useReposts(
  postId: string,
  originalAuthor: string,
  shouldFetch: boolean = true
): UseRepostsResult {
  const [users, setUsers] = useState<ReactionUser[]>([]);
  const [hasFetched, setHasFetched] = useState(false);
  const { identifierOperations, lists } = useGlobal();
  const optimistic = useAtomEntry(optimisticRepostsAtom, postId);

  const { attempt, retryLater } = useSearchRetry(`${postId}:${originalAuthor}`);

  useEffect(() => {
    setHasFetched(false);
    setUsers([]);
  }, [postId, originalAuthor]);

  useEffect(() => {
    if (!shouldFetch || hasFetched) return;

    let isMounted = true;

    const fetchReposts = async () => {
      try {
        if (!postId || !originalAuthor) return;

        const repostIdentifier = await cachedSearchPrefix(
          identifierOperations,
          ENTITY_REPOST,
          postId
        );
        if (!repostIdentifier) return;

        // The feed may be fetching every visible post's reposts in one search.
        await feedCountsReady();
        const response = await searchQdnResources(lists, {
          service: 'DOCUMENT',
          identifier: repostIdentifier,
          prefix: true,
          limit: 0,
          mode: 'LATEST',
        });

        if (isMounted && Array.isArray(response)) {
          setUsers(
            collectReactionUsers(response, { excludeName: originalAuthor })
          );
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching reposts:', error);
        if (isMounted && !retryLater()) {
          setUsers([]);
          setHasFetched(true);
        }
      }
    };

    void fetchReposts();

    return () => {
      isMounted = false;
    };
  }, [
    postId,
    originalAuthor,
    shouldFetch,
    hasFetched,
    identifierOperations,
    lists,
    attempt,
    retryLater,
  ]);

  const shown = applyOptimisticRepost(users, optimistic);

  return {
    count: shown.length,
    users: shown,
    isLoading: Boolean(shouldFetch && !hasFetched),
  };
}
