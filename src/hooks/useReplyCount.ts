import { useState, useEffect } from 'react';
import { useGlobal } from 'qapp-core';
import {
  DISABLE_SUBSCRIPTIONS,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
} from '../constants/qdn';

// Declare qortalRequest as a global function

/**
 * Hook to fetch and track reply count for a specific post
 * @param postId - The identifier of the post
 * @param groupId - Optional group ID if this is an encrypted post
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of replies for the post
 */
export function useReplyCount(
  postId: string,
  groupId?: number,
  shouldFetch: boolean = true
): number {
  const [replyCount, setReplyCount] = useState<number>(0);
  const [hasFetched, setHasFetched] = useState<boolean>(false);
  const { identifierOperations, lists } = useGlobal();

  useEffect(() => {
    // Reset hasFetched when postId or groupId changes
    setHasFetched(false);
    setReplyCount(0);
  }, [postId, groupId]);

  useEffect(() => {
    // Only fetch if shouldFetch is true and we haven't fetched yet
    if (!shouldFetch || hasFetched) return;

    let isMounted = true;

    const fetchReplyCount = async () => {
      try {
        if (!postId || !identifierOperations) return;

        // For encrypted posts, search for ENTITY_REPLY_PRIVATE
        // For public posts, search for ENTITY_REPLY
        const entityType =
          !DISABLE_SUBSCRIPTIONS && groupId
            ? ENTITY_REPLY_PRIVATE
            : ENTITY_REPLY;

        // Build the identifier prefix for replies to this post
        const replyIdentifierPrefix =
          await identifierOperations.buildSearchPrefix(entityType, postId);

        if (!replyIdentifierPrefix) {
          console.error('Failed to build reply identifier');
          return;
        }

        const response = await lists.fetchResourcesResultsOnly({
          service: 'DOCUMENT',
          identifier: replyIdentifierPrefix,
          limit: 0,
          prefix: true,
        });

        if (isMounted && Array.isArray(response)) {
          setReplyCount(response.length);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching reply count:', error);
        if (isMounted) {
          setReplyCount(0);
          setHasFetched(true);
        }
      }
    };

    fetchReplyCount();

    return () => {
      isMounted = false;
    };
  }, [postId, groupId, identifierOperations, shouldFetch, hasFetched, lists]);

  return replyCount;
}
