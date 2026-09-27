import { useEffect, useState } from 'react';
import { EnumCollisionStrength, useGlobal } from 'qapp-core';
import { ENTITY_POST, ENTITY_REPLY, ENTITY_REPOST, ENTITY_ROOT } from '../constants/qdn';
import { cachedHashString, cachedSearchPrefix } from '../utils/qdnResourceSearch';
import {
  aggregateCreatorRanks,
  buildCreatorSearchUrl,
  followerCountsForNames,
  readRankResource,
  type CreatorRank,
} from '../utils/creatorRanks';

const CREATOR_CACHE_MS = 10 * 60 * 1000;

type IdentifierOperations = {
  hashString: (
    value: string,
    strength: unknown
  ) => Promise<string | null | undefined>;
  buildSearchPrefix: (
    entityType: string,
    parentId: string
  ) => Promise<string | null | undefined>;
};

let cachedCreators: { creators: CreatorRank[]; at: number } | null = null;
let creatorInflight: Promise<CreatorRank[]> | null = null;

export function resetCreatorRankCache() {
  cachedCreators = null;
  creatorInflight = null;
}

export function peekCreatorRanks(): CreatorRank[] | null {
  if (!cachedCreators) return null;
  if (Date.now() - cachedCreators.at > CREATOR_CACHE_MS) return null;
  return cachedCreators.creators;
}

async function fetchAllResources(
  prefix: string,
  fetcher: typeof fetch
): Promise<unknown[]> {
  const response = await fetcher(buildCreatorSearchUrl(prefix));
  if (!response?.ok) {
    throw new Error('Creator search failed');
  }
  const data = await response.json();
  return Array.isArray(data) ? data : [];
}

async function hashValues(
  identifierOperations: IdentifierOperations,
  values: string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(values.filter(Boolean))];
  const entries = await Promise.all(
    unique.map(async (value) => {
      const hash = await cachedHashString(
        identifierOperations,
        value,
        EnumCollisionStrength.HIGH
      );
      return [value, hash || ''] as const;
    })
  );
  return new Map(entries.filter(([, hash]) => hash));
}

export async function loadCreatorRanks(
  identifierOperations: IdentifierOperations,
  fetcher: typeof fetch = fetch
): Promise<CreatorRank[]> {
  const fresh = fetcher === fetch ? peekCreatorRanks() : null;
  if (fresh) return fresh;
  if (creatorInflight && fetcher === fetch) return creatorInflight;

  const run = async () => {
    const [postPrefix, replyPrefix, repostPrefix, likePrefix, followPrefix] =
      await Promise.all([
        cachedSearchPrefix(identifierOperations, ENTITY_POST, ENTITY_ROOT),
        cachedSearchPrefix(identifierOperations, ENTITY_REPLY, ''),
        cachedSearchPrefix(identifierOperations, ENTITY_REPOST, ''),
        cachedHashString(
          identifierOperations,
          'like',
          EnumCollisionStrength.HIGH
        ),
        cachedHashString(
          identifierOperations,
          'follow',
          EnumCollisionStrength.HIGH
        ),
      ]);

    if (!postPrefix || !likePrefix || !followPrefix) {
      throw new Error('Could not build creator search prefixes');
    }

    const [posts, replies, reposts, likes, follows] = await Promise.all([
      fetchAllResources(postPrefix, fetcher),
      replyPrefix
        ? fetchAllResources(replyPrefix, fetcher)
        : Promise.resolve([]),
      repostPrefix
        ? fetchAllResources(repostPrefix, fetcher)
        : Promise.resolve([]),
      fetchAllResources(likePrefix, fetcher),
      fetchAllResources(followPrefix, fetcher),
    ]);

    const postIds = posts
      .map((item) => readRankResource(item)?.identifier)
      .filter((id): id is string => !!id);
    const replyIds = replies
      .map((item) => readRankResource(item)?.identifier)
      .filter((id): id is string => !!id);
    const names = posts
      .map((item) => readRankResource(item)?.name)
      .filter((name): name is string => !!name);

    const [postHashes, replyHashes, nameHashes] = await Promise.all([
      hashValues(identifierOperations, postIds),
      hashValues(identifierOperations, replyIds),
      hashValues(identifierOperations, names),
    ]);
    const followerCounts = followerCountsForNames(
      followPrefix,
      nameHashes,
      follows
    );

    return aggregateCreatorRanks({
      posts,
      replies,
      reposts,
      likes,
      follows: [],
      followerCounts,
      postHashes,
      replyHashes,
      nameHashes,
      likePrefix,
      followPrefix,
    });
  };

  if (fetcher !== fetch) return run();

  creatorInflight = run()
    .then((creators) => {
      cachedCreators = { creators, at: Date.now() };
      return creators;
    })
    .finally(() => {
      creatorInflight = null;
    });

  return creatorInflight;
}

export function useCreatorRanks(enabled: boolean) {
  const { identifierOperations } = useGlobal();
  const initial = peekCreatorRanks();
  const [creators, setCreators] = useState<CreatorRank[]>(initial ?? []);
  const [isLoading, setIsLoading] = useState(enabled && !initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !identifierOperations?.hashString) return;
    let mounted = true;
    const cached = peekCreatorRanks();
    if (cached) {
      setCreators(cached);
      setIsLoading(false);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);
    loadCreatorRanks(identifierOperations, fetch)
      .then((next) => {
        if (!mounted) return;
        setCreators(next);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error('Error ranking creators:', err);
        if (!mounted) return;
        setCreators([]);
        setError('Could not load top creators');
        setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [enabled, identifierOperations]);

  return { creators, isLoading, error };
}
