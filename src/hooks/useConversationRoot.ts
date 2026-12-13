import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PostData } from '../components/Post';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { includingHiddenPublishers } from '../utils/hiddenFeed';
import {
  ancestryToPost,
  peekOpenedAncestry,
  peekReplyAncestry,
  pinAncestryReplies,
  walkReplyAncestry,
  type AncestryNode,
  type ReplyAncestry,
} from '../utils/replyAncestry';
import { isTqc1Reply, rememberConversationRoot } from '../utils/tqc1Replies';

function warmAncestry(postName: string, postId: string): ReplyAncestry | null {
  const peeked = peekReplyAncestry(postName, postId);
  if (peeked) pinAncestryReplies(peeked);
  return peeked;
}

function sameRoot(current: ReplyAncestry, next: ReplyAncestry) {
  return current.root.identifier === next.root.identifier;
}

/** A reply whose parent has not loaded yet. It is not a different conversation. */
function isUnresolvedReply(next: ReplyAncestry) {
  return next.chain.length === 1 && next.focusId === next.root.identifier;
}

function withFocus(current: ReplyAncestry, next: ReplyAncestry): ReplyAncestry {
  pinAncestryReplies(next);
  return {
    ...current,
    focusId: next.focusId,
    expandParentIds: [
      ...new Set([...current.expandParentIds, ...next.expandParentIds]),
    ],
    chain:
      next.chain.length > current.chain.length ? next.chain : current.chain,
  };
}

function adopt(
  current: ReplyAncestry | null,
  next: ReplyAncestry | null
): ReplyAncestry | null {
  if (!next) return current;
  pinAncestryReplies(next);
  if (!current) return next;
  if (sameRoot(current, next)) return withFocus(current, next);
  if (isUnresolvedReply(next)) return current;
  return next;
}

export interface UseConversationRootResult {
  /** The post the URL asked for, even after ancestors resolve. */
  opened: PostData | null;
  root: PostData | null;
  /** What the opened post answers, from the first post down to its parent. */
  ancestors: PostData[];
  rootId: string;
  rootName: string;
  focusId: string | null;
  expandParentIds: string[];
  isLoading: boolean;
  hasResource: boolean | null;
  /** Load the post again after a failed fetch. */
  retry: () => void;
}

function ancestorsOf(
  postId: string,
  ancestry: ReplyAncestry | null
): PostData[] {
  if (!ancestry || !postId) return [];
  const at = ancestry.chain.findIndex((node) => node.identifier === postId);
  if (at <= 0) return [];
  return ancestry.chain
    .slice(0, at)
    .map((node) => ancestryToPost(node) as unknown as PostData);
}

function openedPostFrom(
  postId: string,
  ...candidates: Array<ReplyAncestry | null | undefined>
): PostData | null {
  if (!postId) return null;
  for (const ancestry of candidates) {
    if (!ancestry) continue;
    for (let index = ancestry.chain.length - 1; index >= 0; index -= 1) {
      const node: AncestryNode | undefined = ancestry.chain[index];
      if (node?.identifier === postId) {
        return ancestryToPost(node) as unknown as PostData;
      }
    }
  }
  return null;
}

export function useConversationRoot(
  postName: string,
  postId: string
): UseConversationRootResult {
  const fetchPublish = useCachedFetchPublish();
  const resourceKey = `${postName}::${postId}`;
  const [trackedKey, setTrackedKey] = useState(resourceKey);
  const [ancestry, setAncestry] = useState<ReplyAncestry | null>(
    () => peekOpenedAncestry(postName, postId) || warmAncestry(postName, postId)
  );
  const [opened, setOpened] = useState<PostData | null>(() =>
    openedPostFrom(
      postId,
      peekOpenedAncestry(postName, postId) || warmAncestry(postName, postId)
    )
  );
  const [hasResource, setHasResource] = useState<boolean | null>(() =>
    peekOpenedAncestry(postName, postId) ? true : null
  );
  const [isLoading, setIsLoading] = useState(
    () => Boolean(postName && postId) && !peekOpenedAncestry(postName, postId)
  );
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const ancestryRef = useRef(ancestry);
  ancestryRef.current = ancestry;

  if (trackedKey !== resourceKey) {
    setTrackedKey(resourceKey);
    const peeked =
      peekOpenedAncestry(postName, postId) || warmAncestry(postName, postId);
    const next = adopt(ancestry, peeked);
    if (next !== ancestry) setAncestry(next);
    const openedPost = openedPostFrom(postId, peeked, next);
    setOpened(openedPost);
    if (openedPost) {
      setHasResource(true);
      setIsLoading(false);
    } else if (next || peeked) {
      setHasResource(true);
      setIsLoading(true);
    } else {
      setHasResource(null);
      setIsLoading(Boolean(postName && postId));
    }
  }

  useEffect(() => {
    const peeked =
      peekOpenedAncestry(postName, postId) || warmAncestry(postName, postId);
    const complete = peekReplyAncestry(postName, postId);
    const known = complete || peeked;
    if (known) {
      setAncestry((current) => adopt(current, known));
      const openedPost = openedPostFrom(postId, known);
      if (openedPost) setOpened(openedPost);
      setHasResource(true);
      setIsLoading(false);
    }
    if (complete) return;

    let isMounted = true;
    if (!known && !ancestryRef.current) {
      setIsLoading(true);
      setAncestry(null);
      setHasResource(null);
    }

    const load = async () => {
      if (!postName || !postId) {
        if (isMounted) {
          setHasResource(false);
          setIsLoading(false);
        }
        return;
      }

      try {
        const walked = await walkReplyAncestry(
          { name: postName, identifier: postId },
          (ref) => includingHiddenPublishers(() => fetchPublish(ref)),
          {
            onProgress: (partial) => {
              if (!isMounted) return;
              setHasResource(true);
              setAncestry((current) => adopt(current, partial));
              const openedPost = openedPostFrom(postId, partial);
              if (openedPost) setOpened(openedPost);
              setIsLoading(false);
            },
          }
        );
        if (!isMounted) return;
        if (!walked) {
          if (!ancestryRef.current) {
            setHasResource(false);
            setAncestry(null);
            setOpened(null);
          }
        } else {
          setHasResource(true);
          setAncestry((current) => adopt(current, walked));
          const openedPost = openedPostFrom(postId, walked);
          if (openedPost) setOpened(openedPost);
        }
      } catch (error) {
        console.error('Error resolving conversation root:', error);
        if (isMounted && !ancestryRef.current) {
          setHasResource(null);
          setAncestry(null);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    void load();
    return () => {
      isMounted = false;
    };
  }, [attempt, fetchPublish, postId, postName]);

  const root = ancestry
    ? (ancestryToPost(ancestry.root) as unknown as PostData)
    : null;
  const ancestors = useMemo(
    () => ancestorsOf(postId, ancestry),
    [ancestry, postId]
  );
  // Its Torq Standard comments are replies in this conversation.
  const rootData = root?.data as
    | { location?: unknown; groupId?: unknown }
    | undefined;
  if (
    root &&
    rootData &&
    !rootData.location &&
    !rootData.groupId &&
    !isTqc1Reply(root.qortalMetadata.identifier)
  ) {
    rememberConversationRoot(
      root.qortalMetadata.name,
      root.qortalMetadata.identifier
    );
  }

  return {
    opened,
    root,
    ancestors,
    rootId: root?.qortalMetadata.identifier || postId,
    rootName: root?.qortalMetadata.name || postName,
    focusId: ancestry?.focusId || null,
    expandParentIds: ancestry?.expandParentIds || (postId ? [postId] : []),
    isLoading,
    hasResource,
    retry,
  };
}
