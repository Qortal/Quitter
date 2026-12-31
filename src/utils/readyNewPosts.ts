import { fetchQdnResource } from './qdnMemoryCache';

export type NewPostMetadata = {
  name?: string;
  service?: string;
  identifier?: string;
  size?: number;
  created?: number;
};

export type ReadyFeedPost = {
  qortalMetadata: NewPostMetadata;
  data: unknown;
};

const FETCH_AT_ONCE = 4;

/**
 * Load post bodies before the new-posts pill is shown.
 * A missing or deleted resource is left out so a tap never waits on a fetch.
 */
export async function fetchReadyNewPosts(
  resources: NewPostMetadata[]
): Promise<ReadyFeedPost[]> {
  const candidates = resources.filter(
    (item) => item?.name && item?.identifier && item.size !== 32
  );
  const ready: Array<ReadyFeedPost | undefined> = new Array(candidates.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < candidates.length) {
      const index = cursor;
      cursor += 1;
      const item = candidates[index];
      try {
        const data = await fetchQdnResource({
          name: item.name,
          service: item.service || 'DOCUMENT',
          identifier: item.identifier,
        });
        if (!data || typeof data !== 'object') continue;
        ready[index] = { qortalMetadata: item, data };
      } catch {
        // Try again on the next poll. The pill stays hidden for this post.
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(FETCH_AT_ONCE, candidates.length) }, () =>
      worker()
    )
  );
  return ready.filter((item): item is ReadyFeedPost => Boolean(item));
}
