import { useEffect, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import { PostData } from '../components/Post';
import {
  pinnedPostsByUserAtom,
  type PinnedPostRef,
} from '../state/global/pins';
import { fetchPinnedPost } from '../utils/pinQdn';
import { rememberAncestryNode } from '../utils/replyAncestry';
import { afterStartup } from '../utils/startupSettled';
import { useCachedFetchPublish } from './useCachedFetchPublish';

export function usePinnedPostRef(userName?: string | null): {
  pin: PinnedPostRef | null;
  isLoading: boolean;
} {
  const { identifierOperations } = useGlobal();
  const [entries, setEntries] = useAtom(pinnedPostsByUserAtom);
  const entry = userName ? entries[userName] : undefined;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!userName || !identifierOperations || entry?.fetched) return;

      const pin = await fetchPinnedPost(userName, identifierOperations);
      if (cancelled) return;

      setEntries((prev) => {
        if (prev[userName]?.fetched) return prev;
        return {
          ...prev,
          [userName]: { pin, fetched: true },
        };
      });
    };

    // Your own pin is looked up on every open; it waits until the open's
    // first page of posts is in. A profile opened later asks at once.
    const cancelLoad = afterStartup(() => void load());

    return () => {
      cancelled = true;
      cancelLoad();
    };
  }, [userName, identifierOperations, entry?.fetched, setEntries]);

  return {
    pin: entry?.pin ?? null,
    isLoading: Boolean(userName) && !entry?.fetched,
  };
}

export function usePinnedPost(userName?: string): {
  pin: PinnedPostRef | null;
  post: PostData | null;
  isLoading: boolean;
} {
  const { pin, isLoading: isLoadingRef } = usePinnedPostRef(userName);
  const fetchPublish = useCachedFetchPublish();
  const [post, setPost] = useState<PostData | null>(null);
  const [isLoadingPost, setIsLoadingPost] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadPost = async () => {
      if (!pin) {
        setPost(null);
        setIsLoadingPost(false);
        return;
      }

      setIsLoadingPost(true);
      try {
        const response = await fetchPublish({
          name: pin.postName,
          service: 'DOCUMENT',
          identifier: pin.postIdentifier,
        });

        if (cancelled) return;

        if (response?.hasResource && response?.resource?.data) {
          const loaded: PostData = {
            qortalMetadata: {
              name: pin.postName,
              identifier: pin.postIdentifier,
              service: 'DOCUMENT',
              created:
                response.resource.qortalMetadata?.created || Date.now(),
              updated: response.resource.qortalMetadata?.updated,
            } as PostData['qortalMetadata'],
            data: response.resource.data,
          };
          rememberAncestryNode({
            name: pin.postName,
            identifier: pin.postIdentifier,
            data: response.resource.data,
            resource: response.resource,
          });
          setPost(loaded);
        } else {
          setPost(null);
        }
      } catch (error) {
        console.error('Error fetching pinned post:', error);
        if (!cancelled) setPost(null);
      } finally {
        if (!cancelled) setIsLoadingPost(false);
      }
    };

    loadPost();

    return () => {
      cancelled = true;
    };
  }, [pin?.postIdentifier, pin?.postName, fetchPublish]);

  return {
    pin,
    post,
    isLoading: isLoadingRef || isLoadingPost,
  };
}

export function useIsPostPinned(postIdentifier?: string, userName?: string) {
  const entries = useAtomValue(pinnedPostsByUserAtom);
  if (!postIdentifier || !userName) return false;
  return entries[userName]?.pin?.postIdentifier === postIdentifier;
}
