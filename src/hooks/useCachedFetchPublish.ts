import { useCallback } from 'react';
import { usePublish } from 'qapp-core';
import { cachedFetchPublish } from '../utils/qdnMemoryCache';

export function useCachedFetchPublish() {
  const { fetchPublish } = usePublish();
  return useCallback(
    (ref: { name: string; service: string; identifier: string }) =>
      cachedFetchPublish(fetchPublish, ref),
    [fetchPublish]
  );
}
