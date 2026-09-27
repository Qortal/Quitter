import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  MAX_REPLY_THREAD_DEPTH,
  MAX_REPLY_THREAD_NODES,
  excludeNestedSiblingMetas,
  isCompleteReplyPreviewList,
  isDirectReplyTo,
  mapPool,
  mergeOptimisticComments,
  readReplyPreviews,
  rememberOptimisticReplies,
  rememberReplyPreviewTree,
  replyPreviewVersionSnapshot,
  subscribeReplyPreviews,
  summarizeReplyBody,
  type ReplyPreview,
  type ReplyResourceMeta,
} from './replyThread';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import {
  applyEditToReplyPreviews,
  optimisticEditsAtom,
} from '../utils/optimisticEdit';
import {
  dropRemovedPreviews,
  settledRemovedIdentifierSet,
} from '../state/global/removedContent';
import { useRemovedSnapshot } from './useRemovedSnapshot';
import { listReplyChildren, replyEntityType } from '../utils/listReplyChildren';
import { replyFetchConcurrency } from '../utils/qdnResourceSearch';
import { useCachedFetchPublish } from './useCachedFetchPublish';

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
  const previewVersion = useSyncExternalStore(
    subscribeReplyPreviews,
    replyPreviewVersionSnapshot,
    () => 0
  );
  const cached = readReplyPreviews(postId);
  const { identifierOperations, lists } = useGlobal();
  const fetchPublish = useCachedFetchPublish();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const optimisticEdits = useAtomValue(optimisticEditsAtom);

  useEffect(() => {
    setComments([]);
    setHasFetched(false);
  }, [postId, groupId]);

  useEffect(() => {
    if (!postId) return;
    rememberOptimisticReplies(postId, optimisticReplies);
  }, [optimisticReplies, postId]);

  useEffect(() => {
    if (!enabled || !postId) return;
    const loaded = readReplyPreviews(postId);
    if (!isCompleteReplyPreviewList(loaded, postId)) return;
    setComments(loaded || []);
    setHasFetched(true);
  }, [enabled, postId, previewVersion]);

  useEffect(() => {
    if (!enabled || !postId || !identifierOperations) return;
    if (isCompleteReplyPreviewList(readReplyPreviews(postId), postId)) return;
    if (hasFetched) return;

    let isMounted = true;

    const entityType = replyEntityType(groupId);

    // Preview only. The open post still loads the full reply list.
    const listChildren = async (
      parentId: string
    ): Promise<ReplyResourceMeta[]> =>
      listReplyChildren({
        identifierOperations,
        lists,
        parentId,
        groupId,
        entityType,
        limit: MAX_REPLY_THREAD_NODES,
        reverse: true,
        priority: false,
      });

    const readBody = async (meta: ReplyResourceMeta) => {
      if (!meta.name || !meta.identifier) {
        return { ...summarizeReplyBody(null), data: null as unknown };
      }

      try {
        const published = (await fetchPublish({
          name: meta.name,
          service: 'DOCUMENT',
          identifier: meta.identifier,
        })) as FetchPublishResult;
        const data = published?.resource?.data;
        return { ...summarizeReplyBody(data), data };
      } catch (error) {
        console.error('Error fetching reply content:', error);
        return { ...summarizeReplyBody(null), data: null as unknown };
      }
    };

    const loadThread = async (
      parentId: string,
      depth: number,
      visited: Set<string>
    ): Promise<ReplyPreview[]> => {
      if (
        depth > MAX_REPLY_THREAD_DEPTH ||
        visited.size >= MAX_REPLY_THREAD_NODES
      ) {
        return [];
      }

      const metas = (await listChildren(parentId)).filter((meta) => {
        const identifier = meta.identifier?.trim();
        const userName = meta.name?.trim();
        return Boolean(identifier && userName && !visited.has(identifier));
      });

      const remaining = MAX_REPLY_THREAD_NODES - visited.size;
      const direct = excludeNestedSiblingMetas(metas);
      // The list is oldest-first. Keep the newest comments when the preview is capped.
      const batch = direct.slice(Math.max(0, direct.length - remaining));

      const nodes = (
        await mapPool(
          batch,
          replyFetchConcurrency(),
          async (meta): Promise<ReplyPreview | null> => {
            const body = await readBody(meta);
            if (!isDirectReplyTo(body.data, parentId)) {
              return null;
            }
            if (meta.identifier) visited.add(meta.identifier);
            return {
              identifier: meta.identifier as string,
              userName: meta.name as string,
              timestamp: meta.updated || meta.created || 0,
              text: body.text,
              mediaLabel: body.mediaLabel,
              ...(body.mediaKinds ? { mediaKinds: body.mediaKinds } : {}),
              isEncrypted: body.isEncrypted,
              replies: [],
            };
          }
        )
      ).filter((node): node is ReplyPreview => Boolean(node));

      if (nodes.length > 0) {
        rememberReplyPreviewTree(parentId, nodes, false);
      }

      await mapPool(nodes, 2, async (node) => {
        node.replies = await loadThread(node.identifier, depth + 1, visited);
      });

      return nodes;
    };

    const fetchThread = async () => {
      try {
        const thread = await loadThread(postId, 1, new Set());
        rememberReplyPreviewTree(postId, thread, true);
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

  const { removed, now } = useRemovedSnapshot();
  const removedIds = useMemo(
    () => settledRemovedIdentifierSet(removed, now),
    [now, removed]
  );
  const source = !hasFetched && cached ? cached : comments;
  const merged = useMemo(
    () =>
      applyEditToReplyPreviews(
        dropRemovedPreviews(
          mergeOptimisticComments(source, optimisticReplies, postId),
          removedIds
        ),
        optimisticEdits
      ),
    [optimisticEdits, optimisticReplies, postId, removedIds, source]
  );

  return {
    comments: merged,
    ready: hasFetched || Boolean(cached) || merged.length > 0,
    isLoading: Boolean(
      enabled && !hasFetched && !cached && merged.length === 0
    ),
  };
}
