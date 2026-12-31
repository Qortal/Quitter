import { EnumCollisionStrength } from 'qapp-core';
import { cachedHashString, searchQdnResources } from './qdnResourceSearch';

type Lists = Parameters<typeof searchQdnResources>[0];
type IdentifierOperations = Parameters<typeof cachedHashString>[0];
// qapp-core's own objects, whose methods take its own param types.
type ListsLike = {
  fetchResourcesResultsOnly: (params: never) => Promise<unknown>;
};
type IdentifierOperationsLike = {
  hashString: (value: string, strength: never) => Promise<string | null>;
};

export type FollowResource = {
  name: string;
  identifier: string;
  created?: number;
  updated?: number;
};

/**
 * Every follow this name has published (metadata only). One search, shared
 * by the follow list kept in memory (useFollowsList) and the one kept on the
 * device (useFollowingStorage): at startup both asked for the same list.
 * `fresh` skips the cache, for right after a follow or unfollow.
 */
export async function fetchOwnFollowResources(
  lists: ListsLike,
  identifierOperations: IdentifierOperationsLike,
  name: string,
  options?: { fresh?: boolean }
): Promise<FollowResource[]> {
  const followHash = await cachedHashString(
    identifierOperations as unknown as IdentifierOperations,
    'follow',
    EnumCollisionStrength.HIGH
  );
  if (!followHash) throw new Error('Failed to create follow hash');
  const rows = await searchQdnResources(
    lists as unknown as Lists,
    {
      // Core matches identifiers containing this, so every follow of theirs.
      identifier: followHash,
      service: 'DOCUMENT',
      name,
      // Without it Core matches any name containing this one.
      exactMatchNames: true,
      limit: 0,
    },
    options
  );
  return rows.filter(
    (row) => Boolean(row) && typeof row.identifier === 'string'
  );
}
