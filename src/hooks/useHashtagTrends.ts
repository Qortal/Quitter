import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPOST,
  ENTITY_REV,
  ENTITY_ROOT,
} from '../constants/qdn';
import { isMobileGoClient } from '../utils/qdnMemoryCache';
import { afterStartup } from '../utils/startupSettled';
import {
  HASHTAG_TREND_CACHE_MS,
  HASHTAG_TREND_MAX_PAGES,
  invalidateHashtagTrendCache,
  loadHashtagTrends,
  peekHashtagTrends,
  peekLastHashtagTrends,
  subscribeHashtagTrends,
  type HashtagTrend,
  type HashtagTrendSource,
} from '../utils/hashtagTrends';

/**
 * The trends found last (kept on this device) show at once. They're fetched
 * again once they're 15 minutes old, after the open's first page is in.
 */
export function useHashtagTrends() {
  const { identifierOperations } = useGlobal();
  const initial = peekLastHashtagTrends();
  const [trends, setTrends] = useState<HashtagTrend[]>(initial ?? []);
  const [isLoading, setIsLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const unsubscribe = subscribeHashtagTrends((next) => {
      if (!isMounted) return;
      setTrends(next);
      setIsLoading(false);
    });

    const fetchTrendingData = async () => {
      if (!identifierOperations?.buildSearchPrefix) {
        return;
      }

      const fresh = peekHashtagTrends();
      if (fresh) {
        if (isMounted) {
          setTrends(fresh);
          setIsLoading(false);
          setError(null);
        }
        return;
      }

      try {
        if (isMounted) setError(null);
        const mobile = isMobileGoClient();
        const prefixes = (
          await Promise.all(
            mobile
              ? [identifierOperations.buildSearchPrefix(ENTITY_POST, ENTITY_ROOT)]
              : [
                  identifierOperations.buildSearchPrefix(ENTITY_POST, ENTITY_ROOT),
                  identifierOperations.buildSearchPrefix(ENTITY_REPLY, ''),
                  identifierOperations.buildSearchPrefix(ENTITY_REPOST, ''),
                ]
          )
        ).filter((prefix): prefix is string => !!prefix);
        // Revs carry their #tags after `rv1;…`, so they're found anywhere.
        const revPrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REV,
          ENTITY_ROOT
        );
        const sources: HashtagTrendSource[] = revPrefix
          ? [...prefixes, { identifier: revPrefix, tagsAnywhere: true }]
          : prefixes;

        if (!isMounted) return;
        const next = await loadHashtagTrends(
          sources,
          fetch,
          mobile ? 2 : HASHTAG_TREND_MAX_PAGES
        );
        if (isMounted) {
          setTrends(next);
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error fetching trending data:', err);
        if (!isMounted) return;
        // The last trends found stay up rather than an error.
        const last = peekLastHashtagTrends();
        if (last) {
          setTrends(last);
        } else {
          setError('Failed to load trending topics');
          setTrends([]);
        }
        setIsLoading(false);
      }
    };

    const cancelFirst = afterStartup(() => void fetchTrendingData());
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      invalidateHashtagTrendCache();
      void fetchTrendingData();
    }, HASHTAG_TREND_CACHE_MS);

    return () => {
      isMounted = false;
      cancelFirst();
      unsubscribe();
      clearInterval(interval);
    };
  }, [identifierOperations.buildSearchPrefix]);

  return { trends, isLoading, error };
}
