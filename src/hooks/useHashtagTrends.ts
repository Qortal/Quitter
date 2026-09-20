import { useEffect, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { ENTITY_POST, ENTITY_REPLY, ENTITY_REPOST, ENTITY_ROOT } from '../constants/qdn';
import {
  countHashtagsFromResources,
  fetchHashtagResourcesPaged,
  type HashtagTrend,
} from '../utils/hashtagTrends';

export function useHashtagTrends() {
  const { identifierOperations } = useGlobal();
  const [trends, setTrends] = useState<HashtagTrend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const fetchTrendingData = async () => {
      if (!identifierOperations?.buildSearchPrefix) {
        return;
      }

      try {
        setIsLoading(true);
        setError(null);

        const prefixes = (
          await Promise.all([
            identifierOperations.buildSearchPrefix(ENTITY_POST, ENTITY_ROOT),
            identifierOperations.buildSearchPrefix(ENTITY_REPLY, ''),
            identifierOperations.buildSearchPrefix(ENTITY_REPOST, ''),
          ])
        ).filter((prefix): prefix is string => !!prefix);

        if (!isMounted) return;

        await fetchHashtagResourcesPaged(prefixes, (resources) => {
          if (!isMounted) return;
          setTrends(countHashtagsFromResources(resources));
          setIsLoading(false);
        });

        if (isMounted) {
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error fetching trending data:', err);
        if (isMounted) {
          setError('Failed to load trending topics');
          setTrends([]);
          setIsLoading(false);
        }
      }
    };

    fetchTrendingData();

    const interval = setInterval(fetchTrendingData, 15 * 60 * 1000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [identifierOperations.buildSearchPrefix]);

  return { trends, isLoading, error };
}
