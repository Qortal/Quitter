import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  MAX_REPLY_THREAD_DEPTH,
  MAX_REPLY_THREAD_NODES,
  REPLY_PREVIEW_BODY_WAIT_MS,
  excludeNestedSiblingMetas,
  isCompleteReplyPreviewList,
  isDirectReplyTo,
  mapPool,
  mergeOptimisticComments,
  patchReplyPreview,
  readReplyPreviews,
  rememberOptimisticReplies,
  rememberReplyPreviewTree,
  settleWithin,
  subscribeReplyPreviews,
  summarizeReplyBody,
  unavailableReplyPreviews,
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
import {
  listReplyChildren,
  readCachedReplyChildren,
  replyEntityType,
  withStandardReplies,
} from '../utils/listReplyChildren';
import { replyFetchConcurrency } from '../utils/qdnResourceSearch';
import { invalidateQdnResource } from '../utils/qdnMemoryCache';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { feedCountsReady } from '../utils/feedCounts';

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

type FetchPublish = (ref: {
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

type ReplyBody = ReturnType<typeof summarizeReplyBody> & {
  data: unknown;
  /** Search lists the reply, but the node could not return its text. */
  missing: boolean;
};

async function readReplyBody(
  fetchPublish: FetchPublish,
  name?: string,
  identifier?: string
): Promise<ReplyBody> {
  if (!name || !identifier) {
    return { ...summarizeReplyBody(null), data: null, missing: false };
  }

  try {
    const published = (await fetchPublish({
      name,
      service: 'DOCUMENT',
      identifier,
    })) as FetchPublishResult;
    const data = published?.resource?.data;
    return {
      ...summarizeReplyBody(data),
      data,
      // hasResource false is a deleted reply, which keeps its old label.
      missing: data == null && published?.hasResource !== false,
    };
  } catch (error) {
    console.error('Error fetching reply content:', error);
    return { ...summarizeReplyBody(null), data: null, missing: true };
  }
}

function bodyFields(body: ReplyBody) {
  if (body.missing) return { bodyState: 'unavailable' as const };
  return {
    text: body.text,
    body: body.body,
    mediaLabel: body.mediaLabel,
    mediaKinds: body.mediaKinds,
    isEncrypted: body.isEncrypted,
    superLikeSignature: body.superLikeSignature,
    bodyState: undefined,
  };
}

function replyNode(
  meta: ReplyResourceMeta,
  body: ReplyBody | undefined
): ReplyPreview {
  const listed = {
    identifier: meta.identifier as string,
    userName: meta.name as string,
    timestamp: meta.updated || meta.created || 0,
    replies: [],
  };
  if (!body) {
    return { ...listed, text: '', isEncrypted: false, bodyState: 'loading' };
  }
  if (body.missing) {
    return {
      ...listed,
      text: '',
      isEncrypted: false,
      bodyState: 'unavailable',
    };
  }
  return {
    ...listed,
    text: body.text,
    ...(body.body ? { body: body.body } : {}),
    mediaLabel: body.mediaLabel,
    ...(body.mediaKinds ? { mediaKinds: body.mediaKinds } : {}),
    isEncrypted: body.isEncrypted,
  };
}

export function useReplyThread(
  postId: string,
  groupId?: number,
  enabled: boolean = false,
  /** The conversation the post carries: its replies are listed again with it. */
  carried: string = ''
): UseReplyThreadResult {
  const [comments, setComments] = useState<ReplyPreview[]>([]);
  const [hasFetched, setHasFetched] = useState(false);
  // Only this post's cached list: an open thread stores previews for every
  // reply it loads, and a global version would re-render every card on the
  // page (the hidden feed too) for each one.
  const cached = useSyncExternalStore(
    subscribeReplyPreviews,
    () => readReplyPreviews(postId),
    () => undefined
  );
  const { identifierOperations, lists } = useGlobal();
  const fetchPublish = useCachedFetchPublish();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const optimisticEdits = useAtomValue(optimisticEditsAtom);

  useEffect(() => {
    setComments([]);
    setHasFetched(false);
  }, [postId, groupId, carried]);

  useEffect(() => {
    if (!postId) return;
    rememberOptimisticReplies(postId, optimisticReplies);
  }, [optimisticReplies, postId]);

  useEffect(() => {
    if (!enabled || !postId) return;
    if (!isCompleteReplyPreviewList(cached, postId)) return;
    setComments(cached || []);
    setHasFetched(true);
  }, [cached, enabled, postId]);

  useEffect(() => {
    if (!enabled || !postId || !identifierOperations) return;
    if (isCompleteReplyPreviewList(readReplyPreviews(postId), postId)) return;
    if (hasFetched) return;

    let isMounted = true;

    const entityType = replyEntityType(groupId);

    // Preview only. The open post still loads the full reply list.
    // A list the reply count or the feed already loaded is the same answer.
    const listChildren = async (
      parentId: string
    ): Promise<ReplyResourceMeta[]> => {
      await feedCountsReady();
      const known = readCachedReplyChildren(entityType, parentId);
      if (known) return known;
      const listed = await listReplyChildren({
        identifierOperations,
        lists,
        parentId,
        groupId,
        entityType,
        limit: MAX_REPLY_THREAD_NODES,
        reverse: true,
        priority: false,
      });
      return withStandardReplies(parentId, listed, groupId);
    };

    // Each level joins this tree as soon as it is read, so a reply to a reply
    // shows without waiting for the rest of the thread.
    const thread: ReplyPreview[] = [];
    let complete = false;
    const publish = () => rememberReplyPreviewTree(postId, thread, complete);

    const settleLate = (
      siblings: ReplyPreview[],
      parentId: string,
      node: ReplyPreview,
      body: ReplyBody
    ) => {
      if (!isDirectReplyTo(body.data, parentId)) {
        const index = siblings.indexOf(node);
        if (index >= 0) siblings.splice(index, 1);
        patchReplyPreview(parentId, node.identifier, null);
        return;
      }
      const fields = bodyFields(body);
      Object.assign(node, fields);
      patchReplyPreview(parentId, node.identifier, fields);
    };

    const loadThread = async (
      parentId: string,
      siblings: ReplyPreview[],
      depth: number,
      visited: Set<string>
    ): Promise<void> => {
      if (
        depth > MAX_REPLY_THREAD_DEPTH ||
        visited.size >= MAX_REPLY_THREAD_NODES
      ) {
        return;
      }

      let listed: ReplyResourceMeta[];
      try {
        listed = await listChildren(parentId);
      } catch (error) {
        if (depth === 1) throw error;
        console.error('Error fetching nested replies:', error);
        return;
      }
      const metas = listed.filter((meta) => {
        const identifier = meta.identifier?.trim();
        const userName = meta.name?.trim();
        return Boolean(identifier && userName && !visited.has(identifier));
      });

      const remaining = MAX_REPLY_THREAD_NODES - visited.size;
      const direct = excludeNestedSiblingMetas(metas);
      // The list is oldest-first. Keep the newest comments when the preview is capped.
      const batch = direct.slice(Math.max(0, direct.length - remaining));

      // Text the node is slow to return, or has not downloaded, does not hold
      // the level back. That reply is listed as loading and filled in later.
      const bodies = new Map<ReplyResourceMeta, ReplyBody>();
      const waiting = new Map<ReplyResourceMeta, ReplyPreview>();
      const reading = mapPool(batch, replyFetchConcurrency(), async (meta) => {
        const body = await readReplyBody(
          fetchPublish,
          meta.name,
          meta.identifier
        );
        bodies.set(meta, body);
        const node = waiting.get(meta);
        if (node) settleLate(siblings, parentId, node, body);
      });
      await settleWithin(reading, REPLY_PREVIEW_BODY_WAIT_MS);

      const nodes: ReplyPreview[] = [];
      for (const meta of batch) {
        const body = bodies.get(meta);
        if (body && !isDirectReplyTo(body.data, parentId)) continue;
        const node = replyNode(meta, body);
        if (visited.has(node.identifier)) continue;
        visited.add(node.identifier);
        if (!body) waiting.set(meta, node);
        nodes.push(node);
      }

      if (nodes.length > 0) {
        siblings.push(...nodes);
        publish();
      }

      await mapPool(nodes, 2, (node) =>
        loadThread(node.identifier, node.replies, depth + 1, visited)
      );
    };

    const fetchThread = async () => {
      try {
        await loadThread(postId, thread, 1, new Set());
        complete = true;
        publish();
      } catch (error) {
        console.error('Error fetching reply thread:', error);
      }
      if (isMounted) {
        setComments(readReplyPreviews(postId) || []);
        setHasFetched(true);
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

  // Opening the popup again asks for replies the node could not download
  // last time, so they fill in once the node has them.
  useEffect(() => {
    if (!enabled || !postId) return;
    if (!isCompleteReplyPreviewList(readReplyPreviews(postId), postId)) return;
    for (const { parentId, reply } of unavailableReplyPreviews(postId)) {
      patchReplyPreview(parentId, reply.identifier, { bodyState: 'loading' });
      // The failed read is cached like a body. Ask the node again.
      invalidateQdnResource({
        name: reply.userName,
        service: 'DOCUMENT',
        identifier: reply.identifier,
      });
      void readReplyBody(fetchPublish, reply.userName, reply.identifier).then(
        (body) =>
          patchReplyPreview(
            parentId,
            reply.identifier,
            isDirectReplyTo(body.data, parentId) ? bodyFields(body) : null
          )
      );
    }
  }, [enabled, fetchPublish, postId]);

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
