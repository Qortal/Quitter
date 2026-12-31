import { useEffect, useRef, useState } from 'react';

import { PostData } from '../components/Post';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { isNameBlocked } from '../utils/blockedNames';
import { primeFeedCountsForPost } from '../utils/feedCounts';
import type { Service } from 'qapp-core';

const ORIGINAL_LOOKUP_MS = 8000;

export type OriginalPostLookup = {
  post: PostData | null;
  pending: boolean;
};

/**
 * Original post behind a repost. A blocked or missing original must not stay pending,
 * or the feed keeps a loading card after Core has already refused the read.
 */
export function useOriginalPostData(post: PostData): OriginalPostLookup {
  const [originalPostData, setOriginalPostData] = useState<PostData | null>(null);
  const [pending, setPending] = useState(false);
  const fetchPublish = useCachedFetchPublish();
  const fetchPublishRef = useRef(fetchPublish);
  fetchPublishRef.current = fetchPublish;
  const repost = post.data?.repostMetadata;

  useEffect(() => {
    if (!repost) {
      setPending(false);
      setOriginalPostData(null);
      return;
    }

    if (isNameBlocked(repost.originalPostName)) {
      setPending(false);
      setOriginalPostData(null);
      return;
    }

    let isMounted = true;
    setPending(true);
    const timer = window.setTimeout(() => {
      if (isMounted) setPending(false);
    }, ORIGINAL_LOOKUP_MS);

    const fetchOriginalPost = async () => {
      try {
        const response = await fetchPublishRef.current({
          name: repost.originalPostName,
          service: repost.originalPostService,
          identifier: repost.originalPostIdentifier,
        });

        if (!isMounted) return;
        if (response?.hasResource && response?.resource?.data) {
          // The feed's batch may hold its likes and replies already: stored
          // before the card shows, its searches needn't run.
          const created = response.resource.qortalMetadata?.created;
          if (typeof created === 'number') {
            await primeFeedCountsForPost(
              repost.originalPostIdentifier,
              created
            );
            if (!isMounted) return;
          }
          setOriginalPostData({
            qortalMetadata: {
              name: repost.originalPostName,
              identifier: repost.originalPostIdentifier,
              service: repost.originalPostService as Service,
              created: response.resource.qortalMetadata?.created || Date.now(),
            } as PostData['qortalMetadata'],
            data: response.resource.data,
          });
        } else {
          setOriginalPostData(null);
        }
      } catch (error) {
        console.error('Error fetching original post data:', error);
        if (isMounted) setOriginalPostData(null);
      } finally {
        window.clearTimeout(timer);
        if (isMounted) setPending(false);
      }
    };

    void fetchOriginalPost();
    return () => {
      isMounted = false;
      window.clearTimeout(timer);
    };
  }, [
    repost?.originalPostIdentifier,
    repost?.originalPostName,
    repost?.originalPostService,
  ]);

  if (!repost) return { post, pending: false };
  return { post: originalPostData, pending };
}
