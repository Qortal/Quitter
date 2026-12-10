import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import type { PostData } from '../components/Post';
import type { PostPoll } from '../utils/polls';
import { expandNestedRepliesAtom } from '../state/global/settings';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import { settledRemovedIdentifierSet } from '../state/global/removedContent';
import { useRemovedSnapshot } from './useRemovedSnapshot';
import {
  loadCachedReplyChildren,
  readCachedReplyChildren,
  replyEntityType,
} from '../utils/listReplyChildren';
import { isTqc1Reply } from '../utils/tqc1Replies';
import { replyFetchConcurrency } from '../utils/qdnResourceSearch';
import { peekCachedPublish } from '../utils/qdnMemoryCache';
import {
  allPinnedConversationPosts,
  pinnedPostsForParent,
} from '../utils/replyAncestry';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { useReplyPreviewVersion } from './useReplyPreviewVersion';
import {
  CONVERSATION_AUTO_EXPAND_LIMIT,
  CONVERSATION_PAGE_SIZE,
  REPLY_BODY_RETRY_MS,
  assignRepliesByLocation,
  excludeNestedSiblingMetas,
  isConversationChildOf,
  mapPool,
  mergeOptimisticResources,
  mergeReplyMetas,
  overlayRecognizedReplies,
  postsForMetas,
  isPendingReplyBody,
  isReplyPreviewBody,
  pendingReplyBody,
  previewReplyBody,
  directPreviewIds,
  expandParentsForPreview,
  previewShowsInThread,
  readReplyPreviews,
  refineChildMetas,
  rememberReplyPreviews,
  replyHasVisibleContent,
  retiredOptimisticIds,
  stripRetiredReplyPreviews,
  seededReplyPost,
  replyPreviewsFromBranches,
  seedBranchesFromReplyPreviews,
  shouldAutoExpandConversation,
  toOptimisticConversationPost,
  type ReplyResourceMeta,
} from './replyThread';

export interface ConversationBranch {
  parentId: string;
  rawMetas: ReplyResourceMeta[];
  inheritedMetas: ReplyResourceMeta[];
  metas: ReplyResourceMeta[];
  posts: Record<string, PostData>;
  expanded: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  metasLoaded: boolean;
  bodiesLoaded: boolean;
  fetchedCount: number;
}

function branchesForPinnedReplies(): Record<string, ConversationBranch> {
  const next: Record<string, ConversationBranch> = {};
  for (const pin of allPinnedConversationPosts()) {
    const existing = next[pin.parentId] || emptyBranch(pin.parentId);
    next[pin.parentId] = { ...existing, expanded: true };
  }
  return next;
}

const NO_EXPAND_PARENTS: string[] = [];

const emptyBranch = (parentId: string): ConversationBranch => ({
  parentId,
  rawMetas: [],
  inheritedMetas: [],
  metas: [],
  posts: {},
  expanded: false,
  loading: false,
  loadingMore: false,
  hasMore: false,
  metasLoaded: false,
  bodiesLoaded: false,
  fetchedCount: 0,
});

interface FetchPublishResult {
  hasResource?: boolean | null;
  resource?: {
    data?: unknown;
    qortalMetadata?: PostData['qortalMetadata'];
  } | null;
}

function recognizedReplyEntries(
  parentId: string,
  existing: Record<string, PostData>,
  optimistic: Array<{
    id: string;
    parentId: string;
    userName: string;
    text: string;
    timestamp: number;
    publishedId?: string;
    parentName?: string;
    mediaLabel?: string;
    images?: string[];
    poll?: PostPoll;
  }>,
  cachedBody: (preview: { userName: string; identifier: string }) => unknown
): { metas: ReplyResourceMeta[]; posts: Record<string, PostData> } {
  const metas: ReplyResourceMeta[] = [];
  const posts: Record<string, PostData> = {};
  const retired = retiredOptimisticIds(optimistic);
  const consider = (
    identifier: string,
    name: string,
    timestamp: number,
    post: PostData
  ) => {
    if (!identifier || !name || retired.has(identifier)) return;
    metas.push({
      identifier,
      name,
      created: timestamp,
      updated: timestamp,
    });
    const current = existing[identifier];
    if (!current || !replyHasVisibleContent(current.data)) {
      posts[identifier] = post;
    }
  };

  for (const preview of readReplyPreviews(parentId) || []) {
    if (
      !preview.identifier ||
      !preview.userName ||
      retired.has(preview.identifier) ||
      !previewShowsInThread(preview)
    ) {
      continue;
    }
    consider(
      preview.identifier,
      preview.userName,
      preview.timestamp,
      seededReplyPost(
        preview,
        parentId,
        cachedBody(preview)
      ) as unknown as PostData
    );
  }
  for (const item of optimistic) {
    if (
      item.parentId !== parentId ||
      !item.userName ||
      (!item.text.trim() &&
        !item.images?.length &&
        !item.mediaLabel &&
        !item.poll)
    ) {
      continue;
    }
    const identifier = item.publishedId || item.id;
    consider(
      identifier,
      item.userName,
      item.timestamp,
      toOptimisticConversationPost(item) as PostData
    );
  }
  return { metas, posts };
}

function postFromMeta(
  meta: ReplyResourceMeta,
  published?: FetchPublishResult | null
): PostData {
  return {
    qortalMetadata: {
      name: meta.name || published?.resource?.qortalMetadata?.name || '',
      identifier:
        meta.identifier ||
        published?.resource?.qortalMetadata?.identifier ||
        '',
      service: isTqc1Reply(meta.identifier) ? 'COMMENT' : 'DOCUMENT',
      created:
        meta.created ||
        published?.resource?.qortalMetadata?.created ||
        Date.now(),
      updated: meta.updated || published?.resource?.qortalMetadata?.updated,
    } as PostData['qortalMetadata'],
    data: (published?.resource?.data &&
    typeof published.resource.data === 'object'
      ? published.resource.data
      : {}) as PostData['data'],
  };
}

/** Drop the temp ids of replies that have since published from every branch. */
function withoutRetiredReplies(
  branches: Record<string, ConversationBranch>,
  retired: Set<string>
): Record<string, ConversationBranch> {
  if (retired.size === 0) return branches;
  let next = branches;
  for (const [id, branch] of Object.entries(branches)) {
    const keep = (meta: ReplyResourceMeta) =>
      !meta.identifier || !retired.has(meta.identifier);
    const metas = branch.metas.filter(keep);
    const rawMetas = branch.rawMetas.filter(keep);
    const inheritedMetas = branch.inheritedMetas.filter(keep);
    let posts = branch.posts;
    for (const identifier of retired) {
      if (!posts[identifier]) continue;
      if (posts === branch.posts) posts = { ...posts };
      delete posts[identifier];
    }
    if (
      metas.length === branch.metas.length &&
      rawMetas.length === branch.rawMetas.length &&
      inheritedMetas.length === branch.inheritedMetas.length &&
      posts === branch.posts
    ) {
      continue;
    }
    if (next === branches) next = { ...branches };
    next[id] = { ...branch, metas, rawMetas, inheritedMetas, posts };
  }
  return next;
}

export interface UseConversationThreadResult {
  branches: Record<string, ConversationBranch>;
  displayPosts: (parentId: string) => PostData[];
  expand: (parentId: string) => Promise<void>;
  collapse: (parentId: string) => void;
  /** Branches the viewer hid, even while Expand reply threads is on. */
  hiddenReplyIds: ReadonlySet<string>;
  loadMore: (parentId: string) => Promise<void>;
  prefetch: (parentId: string) => Promise<void>;
  focus: (replyId: string, ancestorParentIds: string[]) => Promise<void>;
  isLoadingRoot: boolean;
  loadedCardCount: number;
  /** Bumps when the thread resets so an expand that was cancelled can retry. */
  epoch: number;
}

export function useConversationThread(
  rootId: string,
  groupId?: number,
  options?: {
    enabled?: boolean;
    focusId?: string | null;
    expandParentIds?: string[];
  }
): UseConversationThreadResult {
  const enabled = options?.enabled !== false;
  const focusId = options?.focusId || null;
  const expandParentIds = options?.expandParentIds ?? NO_EXPAND_PARENTS;
  const { identifierOperations, lists } = useGlobal();
  const fetchPublish = useCachedFetchPublish();
  const expandNestedReplies = useAtomValue(expandNestedRepliesAtom);
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const { removed, now } = useRemovedSnapshot();
  const removedIds = useMemo(
    () => settledRemovedIdentifierSet(removed, now),
    [now, removed]
  );
  const optimisticRef = useRef(optimisticReplies);
  optimisticRef.current = optimisticReplies;
  const [branches, setBranches] = useState<Record<string, ConversationBranch>>(
    branchesForPinnedReplies
  );
  const hiddenReplyIdsRef = useRef(new Set<string>());
  const [hiddenReplyIds, setHiddenReplyIds] = useState<ReadonlySet<string>>(
    () => hiddenReplyIdsRef.current
  );
  const scopeKey = `${rootId}::${groupId ?? ''}`;
  const [syncedScope, setSyncedScope] = useState(scopeKey);
  if (syncedScope !== scopeKey) {
    hiddenReplyIdsRef.current = new Set();
    setHiddenReplyIds(hiddenReplyIdsRef.current);
    setSyncedScope(scopeKey);
    setBranches(branchesForPinnedReplies());
  }
  const branchesRef = useRef(branches);
  const inflightRef = useRef(new Map<string, Promise<void>>());
  const generationRef = useRef(0);
  const [epoch, setEpoch] = useState(0);
  const autoQueuedRef = useRef(new Set<string>());
  const childExpandQueueRef = useRef<string[]>([]);
  const childExpandPumpRef = useRef(0);
  const wasExpandNestedRef = useRef(expandNestedReplies);
  const bodyRetriesRef = useRef(new Set<string>());

  useEffect(() => {
    branchesRef.current = branches;
  }, [branches]);

  useEffect(() => {
    const retired = retiredOptimisticIds(optimisticReplies);
    if (retired.size === 0) return;
    setBranches((current) => withoutRetiredReplies(current, retired));
  }, [optimisticReplies]);

  const previewVersion = useReplyPreviewVersion();

  const cachedReplyBody = useCallback(
    (preview: { userName: string; identifier: string }) => {
      const cached = peekCachedPublish<{ resource?: { data?: unknown } }>({
        name: preview.userName,
        service: 'DOCUMENT',
        identifier: preview.identifier,
      });
      return cached?.resource?.data;
    },
    []
  );

  useEffect(() => {
    const retired = retiredOptimisticIds(optimisticRef.current);
    for (const parentId of Object.keys(branches)) {
      const previews = replyPreviewsFromBranches(branches, parentId);
      if (previews) rememberReplyPreviews(parentId, previews, true);
    }
    stripRetiredReplyPreviews(retired);
  }, [branches]);

  useEffect(() => {
    generationRef.current += 1;
    autoQueuedRef.current.clear();
    childExpandQueueRef.current = [];
    if (childExpandPumpRef.current) {
      window.clearTimeout(childExpandPumpRef.current);
      childExpandPumpRef.current = 0;
    }
    if (paintTimerRef.current) {
      window.clearTimeout(paintTimerRef.current);
      paintTimerRef.current = 0;
    }
    pendingPaintRef.current = new Map();
    bodyRetriesRef.current.clear();
    hiddenReplyIdsRef.current = new Set();
    setHiddenReplyIds(hiddenReplyIdsRef.current);
    inflightRef.current.clear();
    setBranches(branchesForPinnedReplies());
    setEpoch((value) => value + 1);
  }, [rootId, groupId]);

  useEffect(() => {
    if (!rootId) return;
    setBranches((current) => {
      const parents = new Set<string>([rootId, ...Object.keys(current)]);
      for (const branch of Object.values(current)) {
        for (const identifier of Object.keys(branch.posts)) {
          parents.add(identifier);
        }
      }
      let next = current;
      for (const parentId of parents) {
        const previews = readReplyPreviews(parentId);
        if (!previews?.length) continue;
        next = seedBranchesFromReplyPreviews(
          next,
          emptyBranch,
          parentId,
          previews,
          cachedReplyBody
        );
      }
      if (expandNestedReplies) {
        for (const [id, branch] of Object.entries(next)) {
          if (branch.expanded || hiddenReplyIdsRef.current.has(id)) continue;
          if (
            id !== rootId &&
            branch.metas.length === 0 &&
            branch.inheritedMetas.length === 0
          ) {
            continue;
          }
          if (next === current) next = { ...current };
          next[id] = { ...next[id], expanded: true };
        }
      }
      return next;
    });
  }, [branches, cachedReplyBody, expandNestedReplies, previewVersion, rootId]);

  const updateBranch = useCallback(
    (parentId: string, patch: Partial<ConversationBranch>) => {
      setBranches((current) => ({
        ...current,
        [parentId]: {
          ...(current[parentId] || emptyBranch(parentId)),
          ...patch,
        },
      }));
    },
    []
  );

  const pendingPaintRef = useRef(new Map<string, Record<string, PostData>>());
  const paintTimerRef = useRef(0);
  const paintReply = useCallback(
    (parentId: string, identifier: string, post: PostData) => {
      const bucket = pendingPaintRef.current.get(parentId) || {};
      bucket[identifier] = post;
      pendingPaintRef.current.set(parentId, bucket);
      if (paintTimerRef.current) return;
      paintTimerRef.current = window.setTimeout(() => {
        paintTimerRef.current = 0;
        const pending = pendingPaintRef.current;
        pendingPaintRef.current = new Map();
        setBranches((state) => {
          let next = state;
          for (const [id, posts] of pending) {
            const branch = next[id] || emptyBranch(id);
            if (next === state) next = { ...state };
            next[id] = {
              ...branch,
              posts: { ...branch.posts, ...posts },
            };
          }
          return withoutRetiredReplies(
            next,
            retiredOptimisticIds(optimisticRef.current)
          );
        });
      }, 32);
    },
    []
  );

  const fetchBodies = useCallback(
    async (
      metas: ReplyResourceMeta[],
      existing: Record<string, PostData> = {},
      onPost?: (identifier: string, post: PostData) => void
    ) => {
      const posts: Record<string, PostData> = { ...existing };
      const valid = metas.filter(
        (
          meta
        ): meta is ReplyResourceMeta & { identifier: string; name: string } => {
          if (!meta.identifier || !meta.name) return false;
          const existing = posts[meta.identifier];
          return !existing || isReplyPreviewBody(existing.data);
        }
      );
      const bodyConcurrency = replyFetchConcurrency() <= 2 ? 3 : 6;
      await mapPool(valid, bodyConcurrency, async (meta) => {
        const previous = posts[meta.identifier];
        let post: PostData;
        // Listed, but no body back yet: the node may still be fetching it.
        let unread = false;
        try {
          const published = (await fetchPublish({
            name: meta.name,
            service: 'DOCUMENT',
            identifier: meta.identifier,
          })) as FetchPublishResult;
          post = postFromMeta(meta, published);
          unread =
            published?.hasResource !== false && !published?.resource?.data;
        } catch (error) {
          console.error('Error fetching conversation reply:', error);
          post = postFromMeta(meta);
          unread = true;
        }
        if (
          !replyHasVisibleContent(post.data) &&
          previous &&
          replyHasVisibleContent(previous.data)
        ) {
          post = previous;
        } else if (unread) {
          // Stay a stand-in, so the thread shows a ghost and asks again.
          post =
            previous && isReplyPreviewBody(previous.data)
              ? previous
              : {
                  ...post,
                  data: pendingReplyBody() as unknown as PostData['data'],
                };
        }
        posts[meta.identifier] = post;
        onPost?.(meta.identifier, post);
      });

      return posts;
    },
    [fetchPublish]
  );

  // Replies whose body did not come back keep asking, a few times, while
  // the thread shows a ghost post for them.
  const retryReplyBody = useCallback(
    async (parentId: string, identifier: string) => {
      const generation = generationRef.current;
      const waiting = () => {
        if (generation !== generationRef.current) return null;
        const post = branchesRef.current[parentId]?.posts[identifier];
        return post && isPendingReplyBody(post.data) ? post : null;
      };
      for (const delay of REPLY_BODY_RETRY_MS) {
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        const pending = waiting();
        if (!pending) return;
        const meta = {
          identifier,
          name: pending.qortalMetadata.name,
          created: pending.qortalMetadata.created,
          updated: pending.qortalMetadata.updated,
        };
        const fetched = (await fetchBodies([meta], { [identifier]: pending }))[
          identifier
        ];
        if (generation !== generationRef.current) return;
        if (fetched && !isPendingReplyBody(fetched.data)) {
          paintReply(parentId, identifier, fetched);
          return;
        }
      }
      const pending = waiting();
      if (!pending) return;
      // Out of tries: an empty body drops the ghost.
      paintReply(parentId, identifier, {
        ...pending,
        data: {} as PostData['data'],
      });
    },
    [fetchBodies, paintReply]
  );

  useEffect(() => {
    if (!enabled) return;
    for (const [parentId, branch] of Object.entries(branches)) {
      if (!branch.bodiesLoaded || branch.loading || branch.loadingMore) {
        continue;
      }
      for (const [identifier, post] of Object.entries(branch.posts)) {
        if (!post.qortalMetadata.name || !isPendingReplyBody(post.data)) {
          continue;
        }
        if (bodyRetriesRef.current.has(identifier)) continue;
        bodyRetriesRef.current.add(identifier);
        const generation = generationRef.current;
        void retryReplyBody(parentId, identifier).finally(() => {
          if (generation === generationRef.current) {
            bodyRetriesRef.current.delete(identifier);
          }
        });
      }
    }
  }, [branches, enabled, retryReplyBody]);

  useEffect(
    () => () => {
      // Stop retries for a thread that is gone.
      generationRef.current += 1;
    },
    []
  );

  const foldFetchedReplies = useCallback(
    (
      searchedParentId: string,
      searchedMetas: ReplyResourceMeta[],
      fetchedPosts: Record<string, PostData>,
      patch: Partial<ConversationBranch>
    ) => {
      setBranches((current) => {
        const previous =
          current[searchedParentId] || emptyBranch(searchedParentId);
        const posts = { ...previous.posts };
        for (const [identifier, post] of Object.entries(fetchedPosts)) {
          const earlier = posts[identifier];
          if (
            !replyHasVisibleContent(post.data) &&
            earlier &&
            replyHasVisibleContent(earlier.data)
          ) {
            continue;
          }
          posts[identifier] = post;
        }
        const retired = retiredOptimisticIds(optimisticRef.current);
        const cachedPreviews = (
          readReplyPreviews(searchedParentId) || []
        ).filter(
          (preview) => preview.identifier && !retired.has(preview.identifier)
        );
        for (const preview of cachedPreviews) {
          if (!preview.identifier || !previewShowsInThread(preview)) continue;
          const existing = posts[preview.identifier];
          if (existing && replyHasVisibleContent(existing.data)) continue;
          posts[preview.identifier] = seededReplyPost(
            preview,
            searchedParentId
          ) as unknown as PostData;
        }
        const hoverMetas: ReplyResourceMeta[] = cachedPreviews
          .filter((preview) => preview.identifier && preview.userName)
          .map((preview) => ({
            identifier: preview.identifier,
            name: preview.userName,
            created: preview.timestamp,
            updated: preview.timestamp,
          }));
        const listedMetas = mergeReplyMetas(
          previous.rawMetas,
          searchedMetas,
          hoverMetas
        );
        const buckets = assignRepliesByLocation(
          mergeReplyMetas(listedMetas, previous.inheritedMetas),
          posts,
          searchedParentId
        );
        const next: Record<string, ConversationBranch> = { ...current };
        const ownMetas = buckets.get(searchedParentId) || [];
        const searchedIds = new Set(
          searchedMetas
            .map((meta) => meta.identifier)
            .filter((identifier): identifier is string => Boolean(identifier))
        );
        const ownInherited = ownMetas.filter(
          (meta) => !meta.identifier || !searchedIds.has(meta.identifier)
        );

        next[searchedParentId] = {
          ...previous,
          ...patch,
          rawMetas: listedMetas,
          fetchedCount: Math.max(previous.fetchedCount, searchedMetas.length),
          hasMore: patch.hasMore ?? previous.hasMore,
          inheritedMetas: ownInherited,
          metas: refineChildMetas(
            mergeReplyMetas(listedMetas, ownInherited),
            posts,
            searchedParentId
          ),
          posts: {
            ...previous.posts,
            ...postsForMetas(ownMetas, posts),
          },
        };

        for (const [otherId, otherMetas] of buckets) {
          if (otherId === searchedParentId) continue;
          const other = next[otherId] || emptyBranch(otherId);
          const inherited = mergeReplyMetas(other.inheritedMetas, otherMetas);
          const otherPosts = {
            ...other.posts,
            ...postsForMetas(otherMetas, posts),
          };
          next[otherId] = {
            ...other,
            inheritedMetas: inherited,
            posts: otherPosts,
            metas: refineChildMetas(
              mergeReplyMetas(other.rawMetas, inherited),
              otherPosts,
              otherId
            ),
          };
        }

        // An expand that started before the publish confirmed still carries
        // the reply's temp id. Folding it back made the parent count 2 replies
        // and wait on a second one that never comes.
        return withoutRetiredReplies(next, retired);
      });
    },
    []
  );

  const loadMetas = useCallback(
    async (parentId: string, offset: number) => {
      if (!identifierOperations) return [];
      const entityType = replyEntityType(groupId);
      const cached = readCachedReplyChildren(entityType, parentId);
      if (cached) {
        return cached.slice(offset, offset + CONVERSATION_PAGE_SIZE);
      }
      const all = await loadCachedReplyChildren({
        identifierOperations,
        lists,
        parentId,
        groupId,
        entityType,
      });
      return all.slice(offset, offset + CONVERSATION_PAGE_SIZE);
    },
    [groupId, identifierOperations, lists]
  );

  const expandRef = useRef<(parentId: string) => Promise<void>>(async () => {});

  const queueCountedChildThreads = useCallback(
    (parentId: string, metas: ReplyResourceMeta[]) => {
      if (!enabled || !expandNestedReplies) return;
      const ids = new Set<string>();
      for (const meta of excludeNestedSiblingMetas(metas)) {
        if (meta.identifier && meta.identifier !== parentId)
          ids.add(meta.identifier);
      }
      for (const id of directPreviewIds(parentId)) {
        if (id !== parentId) ids.add(id);
      }
      for (const id of ids) {
        const existing = branchesRef.current[id];
        const ready =
          existing?.expanded && (existing.bodiesLoaded || existing.metasLoaded);
        if (ready) continue;
        if (inflightRef.current.has(`expand:${id}`)) continue;
        if (autoQueuedRef.current.has(id)) continue;
        if (autoQueuedRef.current.size >= CONVERSATION_AUTO_EXPAND_LIMIT)
          return;
        autoQueuedRef.current.add(id);
        childExpandQueueRef.current.push(id);
      }
      if (
        childExpandQueueRef.current.length === 0 ||
        childExpandPumpRef.current
      ) {
        return;
      }
      childExpandPumpRef.current = window.setTimeout(() => {
        childExpandPumpRef.current = 0;
        const wave = childExpandQueueRef.current.splice(0);
        void mapPool(wave, 6, (id) =>
          expandRef.current(id).catch(() => {
            autoQueuedRef.current.delete(id);
          })
        );
      }, 0);
    },
    [enabled, expandNestedReplies]
  );

  const prefetch = useCallback(
    async (parentId: string) => {
      if (!enabled || !parentId) return;
      const existing = branchesRef.current[parentId];
      if (
        existing?.metasLoaded ||
        existing?.loading ||
        existing?.bodiesLoaded ||
        inflightRef.current.has(`expand:${parentId}`)
      ) {
        return;
      }

      const key = `prefetch:${parentId}`;
      const pending = inflightRef.current.get(key);
      if (pending) return pending;

      const generation = generationRef.current;
      const request = (async () => {
        updateBranch(parentId, { loading: !existing?.metasLoaded });
        try {
          const rawMetas = await loadMetas(parentId, 0);
          if (generation !== generationRef.current) return;
          const latest = branchesRef.current[parentId] || emptyBranch(parentId);
          const combined = mergeReplyMetas(rawMetas, latest.inheritedMetas);
          updateBranch(parentId, {
            rawMetas,
            inheritedMetas: latest.inheritedMetas,
            metas: latest.bodiesLoaded
              ? refineChildMetas(combined, latest.posts, parentId)
              : excludeNestedSiblingMetas(combined),
            fetchedCount: rawMetas.length,
            metasLoaded: true,
            loading: false,
            hasMore: rawMetas.length === CONVERSATION_PAGE_SIZE,
          });
        } catch (error) {
          console.error('Error prefetching replies:', error);
          if (generation === generationRef.current) {
            updateBranch(parentId, { loading: false, metasLoaded: true });
          }
        }
      })();

      inflightRef.current.set(key, request);
      try {
        await request;
      } finally {
        inflightRef.current.delete(key);
      }
    },
    [enabled, loadMetas, updateBranch]
  );

  const warmCollapsed = useCallback(
    async (parentId: string, depth = 1) => {
      if (!enabled || !parentId || expandNestedReplies) return;
      if (hiddenReplyIdsRef.current.has(parentId)) return;
      const loadedCards = Object.values(branchesRef.current).reduce(
        (sum, branch) => sum + Object.keys(branch.posts).length,
        0
      );
      if (!shouldAutoExpandConversation(loadedCards, depth)) return;
      const existing = branchesRef.current[parentId];
      if (existing?.expanded || existing?.bodiesLoaded) return;
      if (
        inflightRef.current.has(`warm:${parentId}`) ||
        inflightRef.current.has(`expand:${parentId}`)
      ) {
        return;
      }

      const generation = generationRef.current;
      const request = (async () => {
        try {
          const current =
            branchesRef.current[parentId] || emptyBranch(parentId);
          let searched = current.metasLoaded
            ? current.rawMetas
            : await loadMetas(parentId, 0);
          if (generation !== generationRef.current) return;
          let hasMore = searched.length === CONVERSATION_PAGE_SIZE;
          let guard = 0;
          while (
            searched.length > 0 &&
            searched.length % CONVERSATION_PAGE_SIZE === 0 &&
            searched.length < CONVERSATION_AUTO_EXPAND_LIMIT &&
            guard < 40
          ) {
            guard += 1;
            const page = await loadMetas(parentId, searched.length);
            const merged = mergeReplyMetas(searched, page);
            if (merged.length === searched.length) {
              hasMore = false;
              break;
            }
            searched = merged;
            if (page.length < CONVERSATION_PAGE_SIZE) {
              hasMore = false;
              break;
            }
            hasMore = searched.length >= CONVERSATION_AUTO_EXPAND_LIMIT;
          }
          if (generation !== generationRef.current) return;
          if (branchesRef.current[parentId]?.expanded) return;
          const listed = excludeNestedSiblingMetas(searched);
          const seededPosts = { ...current.posts };
          const posts = await fetchBodies(listed, seededPosts);
          if (generation !== generationRef.current) return;
          if (branchesRef.current[parentId]?.expanded) return;
          foldFetchedReplies(parentId, searched, posts, {
            loading: false,
            metasLoaded: true,
            bodiesLoaded: true,
            fetchedCount: searched.length,
            hasMore,
          });
          const childIds = listed
            .map((meta) => meta.identifier)
            .filter((id): id is string => Boolean(id) && id !== parentId);
          await mapPool(childIds, 6, (id) => warmCollapsed(id, depth + 1));
        } catch (error) {
          console.error('Error warming collapsed replies:', error);
        }
      })();

      inflightRef.current.set(`warm:${parentId}`, request);
      try {
        await request;
      } finally {
        inflightRef.current.delete(`warm:${parentId}`);
      }
    },
    [enabled, expandNestedReplies, fetchBodies, foldFetchedReplies, loadMetas]
  );

  const expand = useCallback(
    async (parentId: string, reason: 'user' | 'auto' = 'user') => {
      if (!enabled || !parentId) return;
      if (reason === 'auto' && hiddenReplyIdsRef.current.has(parentId)) return;
      if (reason === 'user' && hiddenReplyIdsRef.current.has(parentId)) {
        const next = new Set(hiddenReplyIdsRef.current);
        next.delete(parentId);
        hiddenReplyIdsRef.current = next;
        setHiddenReplyIds(next);
      }
      const keepOpen = () =>
        reason === 'user' || !hiddenReplyIdsRef.current.has(parentId);

      const stored = branchesRef.current[parentId];
      const storedReady = Boolean(
        stored && (stored.bodiesLoaded || Object.keys(stored.posts).length > 0)
      );
      if (storedReady && keepOpen()) {
        updateBranch(parentId, { expanded: true, loading: false });
      }

      const key = `expand:${parentId}`;
      const pending = inflightRef.current.get(key);
      if (pending) return pending;

      const generation = generationRef.current;
      const request = (async () => {
        const current = branchesRef.current[parentId] || emptyBranch(parentId);
        const cachedAll = readCachedReplyChildren(
          replyEntityType(groupId),
          parentId
        );
        const cacheHasMore = Boolean(
          cachedAll && cachedAll.length > current.rawMetas.length
        );
        const alreadyLoaded =
          current.bodiesLoaded || Object.keys(current.posts).length > 0;
        if (current.bodiesLoaded) {
          const recognized = recognizedReplyEntries(
            parentId,
            current.posts,
            optimisticRef.current,
            cachedReplyBody
          );
          const rawMetas = mergeReplyMetas(
            current.rawMetas,
            recognized.metas,
            cacheHasMore && cachedAll ? cachedAll : []
          );
          const posts = { ...current.posts, ...recognized.posts };
          const mergedMetas = excludeNestedSiblingMetas(
            mergeReplyMetas(rawMetas, current.metas, current.inheritedMetas)
          );
          if (keepOpen()) {
            updateBranch(parentId, {
              expanded: true,
              loading: false,
              posts,
              rawMetas,
              metas: excludeNestedSiblingMetas(
                mergeReplyMetas(rawMetas, current.inheritedMetas)
              ),
              metasLoaded: true,
            });
          }
          queueCountedChildThreads(parentId, mergedMetas);
          const missing = mergedMetas.filter(
            (meta) =>
              meta.identifier &&
              meta.name &&
              (!posts[meta.identifier] ||
                isReplyPreviewBody(posts[meta.identifier].data))
          );
          if (missing.length && keepOpen()) {
            void fetchBodies(missing, posts, (identifier, post) => {
              if (generation !== generationRef.current) return;
              paintReply(parentId, identifier, post);
            }).then((loaded) => {
              if (generation !== generationRef.current || !keepOpen()) return;
              foldFetchedReplies(parentId, rawMetas, loaded, {
                expanded: true,
                loading: false,
                metasLoaded: true,
                bodiesLoaded: true,
              });
            });
          }
          return;
        }

        if (keepOpen()) {
          const previews = readReplyPreviews(parentId);
          if (previews?.length) {
            setBranches((state) => {
              const seeded = seedBranchesFromReplyPreviews(
                state,
                emptyBranch,
                parentId,
                previews,
                cachedReplyBody
              );
              const branch = seeded[parentId] || emptyBranch(parentId);
              const loading = !alreadyLoaded && !branch.bodiesLoaded;
              if (
                seeded === state &&
                branch.expanded &&
                branch.loading === loading
              ) {
                return state;
              }
              return {
                ...seeded,
                [parentId]: { ...branch, expanded: true, loading },
              };
            });
          } else if (!alreadyLoaded) {
            updateBranch(parentId, {
              expanded: true,
              loading: true,
            });
          } else {
            updateBranch(parentId, { expanded: true, loading: false });
          }
        }

        try {
          let searched = current.metasLoaded
            ? current.rawMetas
            : await loadMetas(parentId, 0);
          const latestCache =
            readCachedReplyChildren(replyEntityType(groupId), parentId) ||
            cachedAll;
          if (latestCache && latestCache.length > searched.length) {
            searched = latestCache.slice(0, CONVERSATION_AUTO_EXPAND_LIMIT);
          }
          if (generation === generationRef.current) {
            queueCountedChildThreads(parentId, searched);
          }
          let hasMore =
            searched.length >= CONVERSATION_AUTO_EXPAND_LIMIT &&
            searched.length % CONVERSATION_PAGE_SIZE === 0;
          let guard = 0;
          while (
            searched.length > 0 &&
            searched.length % CONVERSATION_PAGE_SIZE === 0 &&
            searched.length < CONVERSATION_AUTO_EXPAND_LIMIT &&
            guard < 40
          ) {
            guard += 1;
            const page = await loadMetas(parentId, searched.length);
            const merged = mergeReplyMetas(searched, page);
            if (merged.length === searched.length) {
              hasMore = false;
              break;
            }
            searched = merged;
            if (page.length < CONVERSATION_PAGE_SIZE) {
              hasMore = false;
              break;
            }
            hasMore = searched.length >= CONVERSATION_AUTO_EXPAND_LIMIT;
          }
          if (generation !== generationRef.current) return;
          queueCountedChildThreads(
            parentId,
            mergeReplyMetas(
              searched,
              recognizedReplyEntries(
                parentId,
                current.posts,
                optimisticRef.current,
                cachedReplyBody
              ).metas
            )
          );
          const recognized = recognizedReplyEntries(
            parentId,
            current.posts,
            optimisticRef.current,
            cachedReplyBody
          );
          const listed = mergeReplyMetas(searched, recognized.metas);
          const seededPosts = { ...current.posts, ...recognized.posts };
          for (const meta of excludeNestedSiblingMetas(listed)) {
            if (!meta.identifier || !meta.name || seededPosts[meta.identifier])
              continue;
            seededPosts[meta.identifier] = {
              qortalMetadata: {
                name: meta.name,
                identifier: meta.identifier,
                service: isTqc1Reply(meta.identifier) ? 'COMMENT' : 'DOCUMENT',
                created: meta.created || Date.now(),
                updated: meta.updated,
              },
              data: previewReplyBody('', parentId),
            } as unknown as PostData;
          }
          if (keepOpen()) {
            updateBranch(parentId, {
              expanded: true,
              loading: !alreadyLoaded,
              metasLoaded: true,
              rawMetas: listed,
              metas: excludeNestedSiblingMetas(
                mergeReplyMetas(listed, current.inheritedMetas)
              ),
              posts: seededPosts,
              fetchedCount: searched.length,
              hasMore,
            });
          }
          const combined = mergeReplyMetas(listed, current.inheritedMetas);
          const posts = await fetchBodies(
            combined,
            seededPosts,
            (identifier, post) => {
              if (generation !== generationRef.current) return;
              paintReply(parentId, identifier, post);
            }
          );

          if (generation !== generationRef.current || !keepOpen()) {
            if (generation === generationRef.current) {
              updateBranch(parentId, { loading: false, expanded: false });
            }
            return;
          }
          foldFetchedReplies(parentId, searched, posts, {
            expanded: true,
            loading: false,
            metasLoaded: true,
            bodiesLoaded: true,
            fetchedCount: searched.length,
            hasMore,
          });
        } catch (error) {
          console.error('Error expanding conversation branch:', error);
          if (generation === generationRef.current && keepOpen()) {
            updateBranch(parentId, { loading: false, expanded: true });
          }
        }
      })();

      inflightRef.current.set(key, request);
      try {
        await request;
      } finally {
        inflightRef.current.delete(key);
      }
    },
    [
      enabled,
      fetchBodies,
      foldFetchedReplies,
      cachedReplyBody,
      groupId,
      loadMetas,
      paintReply,
      queueCountedChildThreads,
      updateBranch,
    ]
  );

  expandRef.current = expand;

  const collapse = useCallback(
    (parentId: string) => {
      const next = new Set(hiddenReplyIdsRef.current);
      next.add(parentId);
      hiddenReplyIdsRef.current = next;
      setHiddenReplyIds(next);
      updateBranch(parentId, { expanded: false });
    },
    [updateBranch]
  );

  const loadMore = useCallback(
    async (parentId: string) => {
      if (!enabled || !parentId) return;
      const current = branchesRef.current[parentId] || emptyBranch(parentId);
      if (!current.hasMore || current.loadingMore) return;

      const key = `more:${parentId}`;
      const pending = inflightRef.current.get(key);
      if (pending) return pending;

      const generation = generationRef.current;
      const request = (async () => {
        updateBranch(parentId, { loadingMore: true });
        try {
          const page = await loadMetas(parentId, current.fetchedCount);
          if (generation !== generationRef.current) return;
          const searched = mergeReplyMetas(current.rawMetas, page);
          const posts = await fetchBodies(
            mergeReplyMetas(page, current.inheritedMetas),
            current.posts
          );
          if (generation !== generationRef.current) return;
          foldFetchedReplies(parentId, searched, posts, {
            loadingMore: false,
            metasLoaded: true,
            bodiesLoaded: true,
            fetchedCount: searched.length,
            hasMore: page.length === CONVERSATION_PAGE_SIZE,
          });
        } catch (error) {
          console.error('Error loading more replies:', error);
          if (generation === generationRef.current) {
            updateBranch(parentId, { loadingMore: false });
          }
        }
      })();

      inflightRef.current.set(key, request);
      try {
        await request;
      } finally {
        inflightRef.current.delete(key);
      }
    },
    [enabled, fetchBodies, foldFetchedReplies, loadMetas, updateBranch]
  );

  const revealPreviewChain = useCallback(
    (parentIds: string[]) => {
      const ids = [...new Set(parentIds.filter(Boolean))];
      if (ids.length === 0) return;
      setHiddenReplyIds((current) => {
        let next: Set<string> | null = null;
        for (const id of ids) {
          if (!current.has(id)) continue;
          if (!next) next = new Set(current);
          next.delete(id);
        }
        if (!next) return current;
        hiddenReplyIdsRef.current = next;
        return next;
      });
      setBranches((current) => {
        let next = current;
        let changed = false;
        for (const parentId of ids) {
          const previews = readReplyPreviews(parentId);
          if (previews?.length) {
            const seeded = seedBranchesFromReplyPreviews(
              next,
              emptyBranch,
              parentId,
              previews,
              cachedReplyBody
            );
            if (seeded !== next) {
              next = seeded;
              changed = true;
            }
          }
          const branch = next[parentId] || emptyBranch(parentId);
          if (!branch.expanded) {
            if (next === current) next = { ...current };
            next[parentId] = { ...branch, expanded: true };
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
    [cachedReplyBody]
  );

  const focus = useCallback(
    async (replyId: string, ancestorParentIds: string[]) => {
      const parents = [
        ...new Set(
          [...ancestorParentIds, ...expandParentsForPreview(replyId)].filter(
            Boolean
          )
        ),
      ];
      revealPreviewChain(parents);
      await Promise.all(parents.map((parentId) => expand(parentId)));
    },
    [expand, revealPreviewChain]
  );

  useEffect(() => {
    if (!enabled || !rootId || !identifierOperations) return;
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      if (!cancelled) void expand(rootId);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [enabled, expand, identifierOperations, rootId]);

  useEffect(() => {
    if (!enabled || !rootId || !focusId) return;
    const parents = [
      ...new Set(
        [...expandParentIds, ...expandParentsForPreview(focusId)].filter(
          Boolean
        )
      ),
    ];
    if (parents.length === 0) return;
    void focus(focusId, parents);
  }, [enabled, expandParentIds, focus, focusId, rootId]);

  useEffect(() => {
    if (expandNestedReplies && !wasExpandNestedRef.current) {
      autoQueuedRef.current.clear();
    }
    wasExpandNestedRef.current = expandNestedReplies;
    if (expandNestedReplies || !rootId) return;
    const keepOpen = new Set([rootId, ...expandParentIds]);
    setBranches((current) => {
      let changed = false;
      const next = { ...current };
      for (const [id, branch] of Object.entries(next)) {
        if (branch.expanded && !keepOpen.has(id)) {
          next[id] = { ...branch, expanded: false };
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [expandNestedReplies, expandParentIds, rootId]);

  useEffect(() => {
    if (!enabled || !rootId) return;
    const rootBranch = branches[rootId];
    if (
      !rootBranch?.expanded ||
      (!rootBranch.bodiesLoaded && !rootBranch.metasLoaded)
    ) {
      return;
    }

    const loadedCards = Object.values(branches).reduce(
      (sum, branch) => sum + Object.keys(branch.posts).length,
      0
    );
    const queue: string[] = [];
    const seen = new Set<string>();

    const enqueue = (id: string, depth: number) => {
      if (
        !id ||
        seen.has(id) ||
        autoQueuedRef.current.has(id) ||
        hiddenReplyIdsRef.current.has(id)
      ) {
        return;
      }
      const child = branches[id];
      if (child?.loading) return;
      if (!shouldAutoExpandConversation(loadedCards + queue.length, depth)) {
        return;
      }
      autoQueuedRef.current.add(id);
      queue.push(id);
    };

    const visit = (parentId: string, depth: number) => {
      if (seen.has(parentId)) return;
      seen.add(parentId);
      const branch = branches[parentId];
      if (!branch?.expanded || (!branch.bodiesLoaded && !branch.metasLoaded))
        return;

      if (expandNestedReplies) {
        const childIds = new Set<string>();
        for (const meta of mergeReplyMetas(
          branch.metas,
          branch.inheritedMetas
        )) {
          if (meta.identifier && meta.identifier !== parentId) {
            childIds.add(meta.identifier);
          }
        }
        for (const id of directPreviewIds(parentId)) {
          if (id !== parentId) childIds.add(id);
        }
        for (const id of childIds) {
          if (seen.has(id)) continue;
          const child = branches[id];
          const nextDepth = depth + 1;
          if (child?.expanded && (child.bodiesLoaded || child.metasLoaded)) {
            visit(id, nextDepth);
            continue;
          }
          enqueue(id, nextDepth);
        }
      }

      if (
        (expandNestedReplies || parentId === rootId) &&
        branch.hasMore &&
        !branch.loadingMore &&
        loadedCards + queue.length < CONVERSATION_AUTO_EXPAND_LIMIT
      ) {
        void loadMore(parentId);
      }
    };

    visit(rootId, 0);

    if (expandNestedReplies) {
      for (const [id, branch] of Object.entries(branches)) {
        if (
          id === rootId ||
          seen.has(id) ||
          autoQueuedRef.current.has(id) ||
          hiddenReplyIdsRef.current.has(id)
        ) {
          continue;
        }
        if (branch.expanded && (branch.bodiesLoaded || branch.metasLoaded)) {
          visit(id, 1);
          continue;
        }
        if (
          branch.expanded ||
          branch.metas.length > 0 ||
          branch.inheritedMetas.length > 0
        ) {
          enqueue(id, 1);
        }
      }
    }

    if (queue.length > 0) {
      void mapPool(queue, 6, (id) => expand(id, 'auto'));
    }

    if (
      !expandNestedReplies &&
      (rootBranch.bodiesLoaded || rootBranch.metasLoaded)
    ) {
      const warmIds = new Set<string>();
      for (const meta of mergeReplyMetas(
        rootBranch.metas,
        rootBranch.inheritedMetas
      )) {
        if (meta.identifier && meta.identifier !== rootId)
          warmIds.add(meta.identifier);
      }
      for (const id of directPreviewIds(rootId)) {
        if (id !== rootId) warmIds.add(id);
      }
      const warmQueue: string[] = [];
      for (const id of warmIds) {
        if (autoQueuedRef.current.has(id) || hiddenReplyIdsRef.current.has(id))
          continue;
        const child = branches[id];
        if (child?.expanded || child?.bodiesLoaded) continue;
        if (autoQueuedRef.current.size >= CONVERSATION_AUTO_EXPAND_LIMIT) break;
        autoQueuedRef.current.add(id);
        warmQueue.push(id);
      }
      if (warmQueue.length > 0) {
        void mapPool(warmQueue, 6, (id) => warmCollapsed(id, 1));
      }
    }
  }, [
    branches,
    enabled,
    expand,
    expandNestedReplies,
    loadMore,
    rootId,
    warmCollapsed,
  ]);

  const rootTopLevelIds = useMemo(() => {
    const root = branches[rootId] || emptyBranch(rootId);
    return new Set(
      mergeReplyMetas(root.metas, root.inheritedMetas)
        .map((meta) => meta.identifier)
        .filter((identifier): identifier is string => Boolean(identifier))
    );
  }, [branches, rootId]);

  const displayPosts = useCallback(
    (parentId: string) => {
      const branch = branches[parentId] || emptyBranch(parentId);
      const pins = pinnedPostsForParent(parentId);
      const pinPosts = new Map(
        pins
          .map((pin) => pin.post as unknown as PostData)
          .filter((post) => Boolean(post.qortalMetadata.identifier))
          .map((post) => [post.qortalMetadata.identifier, post])
      );
      const pinMetas: ReplyResourceMeta[] = [...pinPosts.values()].map(
        (post) => ({
          identifier: post.qortalMetadata.identifier,
          name: post.qortalMetadata.name,
          created: post.qortalMetadata.created,
          updated: post.qortalMetadata.updated,
        })
      );
      const retired = retiredOptimisticIds(optimisticReplies);
      const mergedMetas = mergeOptimisticResources(
        mergeReplyMetas(branch.metas, branch.inheritedMetas, pinMetas).filter(
          (meta) => !meta.identifier || !retired.has(meta.identifier)
        ),
        optimisticReplies,
        parentId
      );

      const seen = new Set<string>();
      const listed = excludeNestedSiblingMetas(mergedMetas)
        .map((meta) => {
          const identifier = meta.identifier;
          if (!identifier || seen.has(identifier)) return null;
          const post =
            branch.posts[identifier] ||
            pinPosts.get(identifier) ||
            (() => {
              const optimistic = optimisticReplies.find(
                (item) =>
                  item.parentId === parentId &&
                  (item.publishedId === identifier || item.id === identifier)
              );
              return optimistic
                ? (toOptimisticConversationPost(optimistic) as PostData)
                : null;
            })();
          if (
            !post ||
            !isConversationChildOf(
              post.data,
              parentId,
              rootId,
              rootTopLevelIds,
              identifier
            )
          ) {
            return null;
          }
          seen.add(identifier);
          return post;
        })
        .filter((post): post is PostData => Boolean(post))
        .filter((post) => !removedIds.has(post.qortalMetadata.identifier));
      return overlayRecognizedReplies(
        listed,
        parentId,
        optimisticReplies
      ).filter((post) => !removedIds.has(post.qortalMetadata.identifier));
    },
    [branches, optimisticReplies, removedIds, rootId, rootTopLevelIds]
  );

  const loadedCardCount = useMemo(
    () =>
      Object.values(branches).reduce(
        (sum, branch) => sum + Object.keys(branch.posts).length,
        0
      ),
    [branches]
  );

  const rootBranch = branches[rootId];
  const hasReadyReply =
    pinnedPostsForParent(rootId).length > 0 ||
    Object.keys(rootBranch?.posts || {}).length > 0;

  return {
    branches,
    displayPosts,
    expand,
    collapse,
    hiddenReplyIds,
    loadMore,
    prefetch,
    focus,
    isLoadingRoot: Boolean(
      enabled &&
        rootId &&
        !hasReadyReply &&
        (!rootBranch || (rootBranch.loading && !rootBranch.bodiesLoaded))
    ),
    loadedCardCount,
    epoch,
  };
}
