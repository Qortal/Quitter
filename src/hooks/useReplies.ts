import { useEffect, useMemo, useState } from 'react';
import { useSearchRetry } from './useSearchRetry';
import { peekReplyCount, publishReplyCount } from './replyCountStore';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import { collectReactionUsers, type ReactionUser } from './reactionUsers';
import {
  dedupeReplyMetas,
  mapPool,
  mergeOptimisticResources,
  REPLY_FETCH_CONCURRENCY,
  type ReplyResourceMeta,
} from './replyThread';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import { settledRemovedIdentifierSet } from '../state/global/removedContent';
import { useRemovedSnapshot } from './useRemovedSnapshot';
import {
  loadCachedReplyChildren,
  readCachedReplyChildren,
  replyEntityType,
} from '../utils/listReplyChildren';
import { feedCountsReady } from '../utils/feedCounts';
const REPLY_COUNT_MAX_DEPTH = 8;
const REPLY_COUNT_MAX_NODES = 200;

export interface UseRepliesResult {
  /** Direct replies plus every nested reply under them. */
  count: number;
  /** Replies whose parent is this post, not replies to those replies. */
  directCount: number;
  users: ReactionUser[];
  isLoading: boolean;
}

export async function listDirectReplyMetas(params: {
  identifierOperations: {
    buildSearchPrefix: (
      entityType: string,
      parentId: string
    ) => Promise<string | null | undefined>;
  };
  lists: {
    fetchResourcesResultsOnly: (
      search: Record<string, unknown>
    ) => Promise<unknown[]>;
  };
  parentId: string;
  groupId?: number;
  onProgress?: (metas: ReplyResourceMeta[]) => void;
}): Promise<ReplyResourceMeta[]> {
  const entityType = replyEntityType(params.groupId);
  // The feed may be fetching every visible post's replies in one search.
  await feedCountsReady();
  const cached = readCachedReplyChildren(entityType, params.parentId);
  const page = cached
    ? cached
    : await loadCachedReplyChildren({
        identifierOperations: params.identifierOperations,
        lists: params.lists,
        parentId: params.parentId,
        groupId: params.groupId,
        entityType,
        priority: false,
      });
  const seen = new Set<string>();
  const collected: ReplyResourceMeta[] = [];
  for (const meta of page) {
    const key = `${meta.name || ''}::${meta.identifier || collected.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    collected.push(meta);
  }
  const visible = dedupeReplyMetas(collected);
  params.onProgress?.(visible);
  return visible;
}

/**
 * Replies are stored under their immediate parent, so a search for the post
 * does not include replies to replies. Walk each reply to count the whole tree.
 */
export async function listReplyDescendantMetas(params: {
  identifierOperations: {
    buildSearchPrefix: (
      entityType: string,
      parentId: string
    ) => Promise<string | null | undefined>;
  };
  lists: {
    fetchResourcesResultsOnly: (
      search: Record<string, unknown>
    ) => Promise<unknown[]>;
  };
  parentId: string;
  groupId?: number;
  onProgress?: (
    metas: ReplyResourceMeta[],
    direct: ReplyResourceMeta[]
  ) => void;
  shouldContinue?: () => boolean;
}): Promise<{ metas: ReplyResourceMeta[]; direct: ReplyResourceMeta[] }> {
  const seen = new Set<string>();
  const walked = new Set<string>();
  const collected: LinkedReplyMeta[] = [];
  let direct: LinkedReplyMeta[] = [];

  const walk = async (parentId: string, depth: number) => {
    if (params.shouldContinue && !params.shouldContinue()) return;
    if (!parentId || walked.has(parentId) || depth > REPLY_COUNT_MAX_DEPTH)
      return;
    if (collected.length >= REPLY_COUNT_MAX_NODES) return;
    walked.add(parentId);

    let level: ReplyResourceMeta[] = [];
    try {
      level = await listDirectReplyMetas({
        identifierOperations: params.identifierOperations,
        lists: params.lists,
        parentId,
        groupId: params.groupId,
      });
    } catch (error) {
      if (depth === 1) throw error;
      console.error('Error fetching nested replies:', error);
      return;
    }

    const nextIds: string[] = [];
    const added: LinkedReplyMeta[] = [];
    for (const meta of level) {
      if (collected.length >= REPLY_COUNT_MAX_NODES) break;
      const id = meta.identifier?.trim();
      if (id) {
        if (seen.has(id) || id === params.parentId) continue;
        seen.add(id);
        nextIds.push(id);
      }
      const linked = { ...meta, parentId };
      added.push(linked);
      collected.push(linked);
    }
    if (depth === 1) direct = added;
    params.onProgress?.(collected.slice(), direct.slice());

    await mapPool(nextIds, REPLY_FETCH_CONCURRENCY, (id) =>
      walk(id, depth + 1)
    );
  };

  await walk(params.parentId, 1);
  return {
    metas: dedupeReplyMetas(collected),
    direct: dedupeReplyMetas(direct),
  };
}

type LinkedReplyMeta = ReplyResourceMeta & { parentId?: string };

function withoutRemovedSubtree(
  metas: LinkedReplyMeta[],
  removedIds: Set<string>
): LinkedReplyMeta[] {
  if (removedIds.size === 0) return metas;
  const blocked = new Set(removedIds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const meta of metas) {
      const id = meta.identifier?.trim();
      if (!id || blocked.has(id)) continue;
      if (meta.parentId && blocked.has(meta.parentId)) {
        blocked.add(id);
        grew = true;
      }
    }
  }
  return metas.filter(
    (meta) => !meta.identifier || !blocked.has(meta.identifier)
  );
}

/** Count a just-published reply under this post or under any reply in the tree. */
function withSubtreeOptimistic(
  resources: ReplyResourceMeta[],
  optimistic: Array<{
    id: string;
    parentId: string;
    userName: string;
    timestamp: number;
    publishedId?: string;
  }>,
  rootId: string,
  removedIds: Set<string>
): ReplyResourceMeta[] {
  const base: LinkedReplyMeta[] = mergeOptimisticResources(
    resources,
    optimistic,
    rootId
  ).map((meta) => {
    const linked = meta as LinkedReplyMeta;
    if (linked.parentId) return linked;
    const match = optimistic.find(
      (item) => (item.publishedId || item.id) === meta.identifier
    );
    return match ? { ...linked, parentId: match.parentId } : linked;
  });
  const ids = new Set<string>();
  if (rootId) ids.add(rootId);
  for (const meta of base) {
    if (meta.identifier && !removedIds.has(meta.identifier)) {
      ids.add(meta.identifier);
    }
  }
  const extras: LinkedReplyMeta[] = [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of optimistic) {
      const id = item.publishedId || item.id;
      if (!id || ids.has(id) || removedIds.has(id)) continue;
      if (!ids.has(item.parentId)) continue;
      ids.add(id);
      extras.push({
        name: item.userName,
        identifier: id,
        parentId: item.parentId,
        created: item.timestamp,
        updated: item.timestamp,
      });
      grew = true;
    }
  }
  return withoutRemovedSubtree(
    dedupeReplyMetas(extras.length > 0 ? [...base, ...extras] : base),
    removedIds
  );
}

export function useReplies(
  postId: string,
  groupId?: number,
  shouldFetch: boolean = true
): UseRepliesResult {
  const [resources, setResources] = useState<ReplyResourceMeta[]>([]);
  const [directResources, setDirectResources] = useState<ReplyResourceMeta[]>(
    []
  );
  const [hasFetched, setHasFetched] = useState(false);
  const [hasCount, setHasCount] = useState(false);
  const { identifierOperations, lists } = useGlobal();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const { removed, now } = useRemovedSnapshot();
  const removedIds = useMemo(
    () => settledRemovedIdentifierSet(removed, now),
    [now, removed]
  );
  const { attempt, retryLater } = useSearchRetry(`${postId}:${groupId ?? ''}`);

  useEffect(() => {
    setHasFetched(false);
    setHasCount(false);
    setResources([]);
    setDirectResources([]);
  }, [postId, groupId]);

  useEffect(() => {
    if (!shouldFetch || hasFetched) return;

    let isMounted = true;
    let idleId = 0;
    let timer = 0;

    const fetchReplies = async () => {
      try {
        if (!postId || !identifierOperations) return;

        const response = await listReplyDescendantMetas({
          identifierOperations,
          lists,
          parentId: postId,
          groupId,
          shouldContinue: () => isMounted,
          onProgress: (metas, direct) => {
            if (!isMounted) return;
            setResources(metas);
            setDirectResources(direct);
            setHasCount(true);
          },
        });

        if (isMounted) {
          setResources(response.metas);
          setDirectResources(response.direct);
          setHasFetched(true);
        }
      } catch (error) {
        console.error('Error fetching replies:', error);
        if (isMounted && !retryLater()) {
          setResources([]);
          setDirectResources([]);
          setHasFetched(true);
        }
      }
    };

    const start = () => {
      if (isMounted) void fetchReplies();
    };
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(start, { timeout: 500 });
    } else {
      timer = window.setTimeout(start, 0);
    }

    return () => {
      isMounted = false;
      if (idleId) window.cancelIdleCallback(idleId);
      if (timer) window.clearTimeout(timer);
    };
  }, [
    postId,
    groupId,
    identifierOperations,
    shouldFetch,
    hasFetched,
    lists,
    attempt,
    retryLater,
  ]);

  const merged = useMemo(
    () =>
      withSubtreeOptimistic(resources, optimisticReplies, postId, removedIds),
    [optimisticReplies, postId, removedIds, resources]
  );
  const directMerged = useMemo(
    () =>
      withoutRemovedSubtree(
        dedupeReplyMetas(
          mergeOptimisticResources(directResources, optimisticReplies, postId)
        ),
        removedIds
      ),
    [directResources, optimisticReplies, postId, removedIds]
  );

  useEffect(() => {
    if (!postId || (!hasCount && !hasFetched)) return;
    const prev = peekReplyCount(postId);
    // A later search can come back empty while the open post is still
    // showing those replies (a busy phone drops the count request).
    // That empty result must not wipe the total already on the card.
    const searchCameBackEmpty = resources.length === 0 && merged.length === 0;
    if (searchCameBackEmpty && prev && prev.count > 0) return;
    publishReplyCount(postId, {
      count: merged.length,
      directCount: directMerged.length,
      settled: hasFetched,
    });
  }, [
    directMerged.length,
    hasCount,
    hasFetched,
    merged.length,
    postId,
    resources.length,
  ]);

  return {
    count: merged.length,
    directCount: directMerged.length,
    users: collectReactionUsers(merged),
    isLoading: Boolean(shouldFetch && !hasCount && !hasFetched),
  };
}
