import { useCallback } from 'react';
import { cachedFetchPublish } from '../utils/qdnMemoryCache';
import { fetchPublishJson, type PublishRef } from '../utils/fetchPublishJson';

/** A post and its metadata, downloaded as plain JSON and kept a while. */
export function useCachedFetchPublish() {
  return useCallback(
    (ref: PublishRef) => cachedFetchPublish(fetchPublishJson, ref),
    []
  );
}
