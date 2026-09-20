import { useEffect, useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  DISABLE_SUBSCRIPTIONS,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
} from '../constants/qdn';
import { collectReactionUsers, type ReactionUser } from './reactionUsers';
import { mergeOptimisticResources, type ReplyResourceMeta } from './replyThread';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import {
  cachedSearchPrefix,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

export interface UseRepliesResult {
  count: number;
  users: ReactionUser[];
  isLoading: boolean;
}

export function useReplies(
  postId: string,
  groupId?: number,
  shouldFetch: boolean = true
): UseRepliesResult {
  const [resources, setResources] = useState<ReplyResourceMeta[]>([]);
  const [hasFetched, setHasFetched] = useState(false);
  const { identifierOperations, lists } = useGlobal();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);

  useEffect(() => {
    setHasFetched(false);
    setResources([]);
  }, [postId, groupId]);

  useEffect(() => {
    if (!shouldFetch || hasFetched) return;

    let isMounted = true;

    const fetchReplies = async () => {
      try {
        if (!postId || !identifierOperations) return;

        const entityType =
          !DISABLE_SUBSCRIPTIONS && groupId
            ? ENTITY_REPLY_PRIVATE
            : ENTITY_REPLY;

        const replyIdentifierPrefix = await cachedSearchPrefix(
          identifierOperations,
          entityType,
          postId
        );

        if (!replyIdentifierPrefix) {
          console.error('Failed to build reply identifier');
          return;
        }

        const response = await searchQdnResources(lists, {
          service: 'DOCUMENT',
          identifier: replyIdentifierPrefix,
          prefix: true,
        });

        if (isMounted && Array.isArray(response)) {
          setResources(response);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching replies:', error);
        if (isMounted) {
          setResources([]);
          setHasFetched(true);
        }
      }
    };

    void fetchReplies();

    return () => {
      isMounted = false;
    };
  }, [postId, groupId, identifierOperations, shouldFetch, hasFetched, lists]);

  const merged = useMemo(
    () => mergeOptimisticResources(resources, optimisticReplies, postId),
    [optimisticReplies, postId, resources]
  );

  return {
    count: merged.length,
    users: collectReactionUsers(merged),
    isLoading: Boolean(shouldFetch && !hasFetched),
  };
}
