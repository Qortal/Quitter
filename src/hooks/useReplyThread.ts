import { useEffect, useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal, usePublish } from 'qapp-core';
import {
  DISABLE_SUBSCRIPTIONS,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
} from '../constants/qdn';
import {
  MAX_REPLY_THREAD_DEPTH,
  MAX_REPLY_THREAD_NODES,
  mapPool,
  mergeOptimisticComments,
  sortReplyMetas,
  summarizeReplyBody,
  type ReplyPreview,
  type ReplyResourceMeta,
} from './replyThread';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import {
  cachedSearchPrefix,
  replyFetchConcurrency,
  searchQdnResources,
} from '../utils/qdnResourceSearch';

export type { ReplyPreview } from './replyThread';

export interface UseReplyThreadResult {
  comments: ReplyPreview[];
  ready: boolean;
  isLoading: boolean;
}

interface FetchPublishResult {
  hasResource: boolean | null;
  resource: {
    data?: unknown;
  } | null;
}

export function useReplyThread(
  postId: string,
  groupId?: number,
  enabled: boolean = false
): UseReplyThreadResult {
  const [comments, setComments] = useState<ReplyPreview[]>([]);
  const [hasFetched, setHasFetched] = useState(false);
  const { identifierOperations, lists } = useGlobal();
  const { fetchPublish } = usePublish();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);

  useEffect(() => {
    setComments([]);
    setHasFetched(false);
  }, [postId, groupId]);

  useEffect(() => {
    if (!enabled || hasFetched || !postId || !identifierOperations) return;

    let isMounted = true;

    const entityType =
      !DISABLE_SUBSCRIPTIONS && groupId ? ENTITY_REPLY_PRIVATE : ENTITY_REPLY;

    const listChildren = async (parentId: string): Promise<ReplyResourceMeta[]> => {
      const prefix = await cachedSearchPrefix(
        identifierOperations,
        entityType,
        parentId
      );
      if (!prefix) return [];

      const response = await searchQdnResources(lists, {
        service: 'DOCUMENT',
        identifier: prefix,
        prefix: true,
      });

      return sortReplyMetas(Array.isArray(response) ? response : []);
    };

    const readBody = async (meta: ReplyResourceMeta) => {
      if (!meta.name || !meta.identifier) {
        return summarizeReplyBody(null);
      }

      try {
        const published = (await fetchPublish({
          name: meta.name,
          service: 'DOCUMENT',
          identifier: meta.identifier,
        })) as FetchPublishResult;

        return summarizeReplyBody(published?.resource?.data);
      } catch (error) {
        console.error('Error fetching reply content:', error);
        return summarizeReplyBody(null);
      }
    };

    const loadThread = async (
      parentId: string,
      depth: number,
      visited: Set<string>
    ): Promise<ReplyPreview[]> => {
      if (depth > MAX_REPLY_THREAD_DEPTH || visited.size >= MAX_REPLY_THREAD_NODES) {
        return [];
      }

      const metas = (await listChildren(parentId)).filter((meta) => {
        const identifier = meta.identifier?.trim();
        const userName = meta.name?.trim();
        return Boolean(identifier && userName && !visited.has(identifier));
      });

      const remaining = MAX_REPLY_THREAD_NODES - visited.size;
      const batch = metas.slice(0, Math.max(0, remaining));
      for (const meta of batch) {
        if (meta.identifier) visited.add(meta.identifier);
      }

      const nodes = await mapPool(
        batch,
        replyFetchConcurrency(),
        async (meta): Promise<ReplyPreview> => {
          const body = await readBody(meta);
          return {
            identifier: meta.identifier as string,
            userName: meta.name as string,
            timestamp: meta.updated || meta.created || 0,
            text: body.text,
            mediaLabel: body.mediaLabel,
            isEncrypted: body.isEncrypted,
            replies: [],
          };
        }
      );

      await mapPool(nodes, 2, async (node) => {
        node.replies = await loadThread(node.identifier, depth + 1, visited);
      });

      return nodes;
    };

    const fetchThread = async () => {
      try {
        const thread = await loadThread(postId, 1, new Set());
        if (isMounted) {
          setComments(thread);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching reply thread:', error);
        if (isMounted) {
          setComments([]);
          setHasFetched(true);
        }
      }
    };

    void fetchThread();

    return () => {
      isMounted = false;
    };
  }, [
    enabled,
    fetchPublish,
    groupId,
    hasFetched,
    identifierOperations,
    lists,
    postId,
  ]);

  const merged = useMemo(
    () => mergeOptimisticComments(comments, optimisticReplies, postId),
    [comments, optimisticReplies, postId]
  );

  return {
    comments: merged,
    ready: hasFetched || merged.length > 0,
    isLoading: Boolean(enabled && !hasFetched && merged.length === 0),
  };
}
