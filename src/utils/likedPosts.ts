import { ENTITY_POST, ENTITY_REPLY, ENTITY_ROOT } from '../constants/qdn';

/** qapp-core collision strength HIGH. Kept local so this module does not load qapp-core. */
const HIGH_COLLISION = 14;
import type { OptimisticLike } from '../state/global/likes';
import { buildCreatorSearchUrl, readRankResource } from './creatorRanks';
import { cachedHashString, cachedSearchPrefix } from './qdnResourceSearch';

const CATALOG_TTL_MS = 10 * 60 * 1000;
const HASH_CHUNK = 48;

export type LikedPostRef = {
  name: string;
  identifier: string;
  likedAt: number;
};

type CatalogPost = {
  name: string;
  identifier: string;
};

type Catalog = {
  byHash: Map<string, CatalogPost>;
  byIdentifier: Map<string, CatalogPost>;
  at: number;
};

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

let catalogCache: Catalog | null = null;
let catalogInflight: Promise<Catalog> | null = null;

const emptyCatalog = (): Catalog => ({
  byHash: new Map(),
  byIdentifier: new Map(),
  at: 0,
});

export function resetLikedPostCatalog() {
  catalogCache = null;
  catalogInflight = null;
}

export function currentLikedCatalog(): Map<string, CatalogPost> {
  return catalogCache?.byIdentifier ?? new Map();
}

/**
 * A like identifier is hash('like') + hash(post identifier). Both pieces are
 * the same length, and the hash cannot be reversed, so the post id has to be
 * found by hashing known posts and replies.
 */
export function likeHashSuffix(
  identifier: string,
  likePrefix: string
): string | null {
  if (!likePrefix || !identifier.startsWith(likePrefix)) return null;
  const suffix = identifier.slice(likePrefix.length);
  if (suffix.length !== likePrefix.length) return null;
  return suffix;
}

export function buildUserLikeSearchUrl(
  likePrefix: string,
  name: string
): string {
  const params = new URLSearchParams({
    service: 'DOCUMENT',
    identifier: likePrefix,
    name,
    exactmatchnames: 'true',
    prefix: 'true',
    limit: '0',
    offset: '0',
    reverse: 'true',
    mode: 'ALL',
    excludeblocked: 'true',
  });
  return `/arbitrary/resources/search?${params.toString()}`;
}

function asTime(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function readLikeResource(value: unknown): {
  name: string;
  identifier: string;
  likedAt: number;
  removed: boolean;
} | null {
  const row = readRankResource(value);
  if (!row || !value || typeof value !== 'object') return null;
  const item = value as {
    created?: unknown;
    updated?: unknown;
    size?: unknown;
    qortalMetadata?: {
      created?: unknown;
      updated?: unknown;
      size?: unknown;
    };
  };
  const size = item.size ?? item.qortalMetadata?.size;
  const likedAt =
    asTime(item.updated) ||
    asTime(item.qortalMetadata?.updated) ||
    asTime(item.created) ||
    asTime(item.qortalMetadata?.created);
  return { ...row, likedAt, removed: size === 32 };
}

export function matchLikedPosts(
  likes: unknown[],
  likePrefix: string,
  byHash: Map<string, CatalogPost>,
  userName?: string
): LikedPostRef[] {
  const best = new Map<string, LikedPostRef>();
  const removedAt = new Map<string, number>();
  likes.forEach((like, index) => {
    const row = readLikeResource(like);
    if (!row) return;
    if (userName && row.name !== userName) return;
    const suffix = likeHashSuffix(row.identifier, likePrefix);
    if (!suffix) return;
    const post = byHash.get(suffix);
    if (!post) return;
    const likedAt = row.likedAt > 0 ? row.likedAt : likes.length - index;
    if (row.removed) {
      const previous = removedAt.get(post.identifier) ?? -1;
      if (likedAt >= previous) removedAt.set(post.identifier, likedAt);
      const current = best.get(post.identifier);
      if (current && likedAt >= current.likedAt) best.delete(post.identifier);
      return;
    }
    const removed = removedAt.get(post.identifier);
    if (removed !== undefined && removed >= likedAt) return;
    const current = best.get(post.identifier);
    if (current && current.likedAt >= likedAt) return;
    best.set(post.identifier, {
      name: post.name,
      identifier: post.identifier,
      likedAt,
    });
  });
  return [...best.values()].sort(
    (a, b) => b.likedAt - a.likedAt || a.identifier.localeCompare(b.identifier)
  );
}

export function applyOptimisticLikedPosts(
  posts: LikedPostRef[],
  userName: string,
  optimistic: OptimisticLike[],
  catalog: Map<string, CatalogPost>
): LikedPostRef[] {
  const removed = new Set(
    optimistic
      .filter((item) => item.userName === userName && !item.liked)
      .map((item) => item.postId)
  );
  const next = posts.filter((post) => !removed.has(post.identifier));
  const seen = new Set(next.map((post) => post.identifier));
  const now = Date.now();
  for (const item of optimistic) {
    if (item.userName !== userName || !item.liked || seen.has(item.postId)) {
      continue;
    }
    const known = catalog.get(item.postId);
    if (!known) continue;
    next.push({
      name: known.name,
      identifier: known.identifier,
      likedAt: now,
    });
    seen.add(item.postId);
  }
  return next.sort(
    (a, b) => b.likedAt - a.likedAt || a.identifier.localeCompare(b.identifier)
  );
}

async function fetchResources(
  url: string,
  fetcher: typeof fetch
): Promise<unknown[]> {
  const response = await fetcher(url);
  if (!response?.ok) {
    throw new Error('Liked posts search failed');
  }
  const data = await response.json();
  return Array.isArray(data) ? data : [];
}

async function hashCatalog(
  identifierOperations: IdentifierOperations,
  rows: CatalogPost[]
): Promise<Catalog> {
  const byHash = new Map<string, CatalogPost>();
  const byIdentifier = new Map<string, CatalogPost>();
  for (let index = 0; index < rows.length; index += HASH_CHUNK) {
    const slice = rows.slice(index, index + HASH_CHUNK);
    const hashed = await Promise.all(
      slice.map(async (row) => {
        const hash = await cachedHashString(
          identifierOperations,
          row.identifier,
          HIGH_COLLISION
        );
        return [hash || '', row] as const;
      })
    );
    for (const [hash, row] of hashed) {
      byIdentifier.set(row.identifier, row);
      if (hash) byHash.set(hash, row);
    }
  }
  return { byHash, byIdentifier, at: Date.now() };
}

async function buildCatalog(
  identifierOperations: IdentifierOperations,
  fetcher: typeof fetch
): Promise<Catalog> {
  const [postPrefix, replyPrefix] = await Promise.all([
    cachedSearchPrefix(identifierOperations, ENTITY_POST, ENTITY_ROOT),
    cachedSearchPrefix(identifierOperations, ENTITY_REPLY, ''),
  ]);
  if (!postPrefix) {
    throw new Error('Could not build post search prefixes');
  }
  const [posts, replies] = await Promise.all([
    fetchResources(buildCreatorSearchUrl(postPrefix), fetcher),
    replyPrefix
      ? fetchResources(buildCreatorSearchUrl(replyPrefix), fetcher)
      : Promise.resolve([]),
  ]);
  const rows = new Map<string, CatalogPost>();
  for (const item of [...posts, ...replies]) {
    const row = readRankResource(item);
    if (!row) continue;
    rows.set(row.identifier, row);
  }
  const catalog = await hashCatalog(identifierOperations, [...rows.values()]);
  catalogCache = catalog;
  return catalog;
}

async function getCatalog(
  identifierOperations: IdentifierOperations,
  fetcher: typeof fetch,
  force: boolean
): Promise<Catalog> {
  if (!force && catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) {
    return catalogCache;
  }
  if (!force && catalogInflight) return catalogInflight;
  const run = buildCatalog(identifierOperations, fetcher);
  if (force) return run;
  catalogInflight = run.finally(() => {
    catalogInflight = null;
  });
  return catalogInflight;
}

export async function loadLikedPostRefs(input: {
  userName: string;
  identifierOperations: IdentifierOperations;
  fetcher?: typeof fetch;
  optimisticPostIds?: string[];
}): Promise<LikedPostRef[]> {
  const fetcher = input.fetcher ?? fetch;
  const likePrefix = await cachedHashString(
    input.identifierOperations,
    'like',
    HIGH_COLLISION
  );
  if (!likePrefix) {
    throw new Error('Could not build like search prefix');
  }

  const likes = await fetchResources(
    buildUserLikeSearchUrl(likePrefix, input.userName),
    fetcher
  );
  const optimisticPostIds = input.optimisticPostIds ?? [];
  if (likes.length === 0 && optimisticPostIds.length === 0) return [];

  const missingOptimistic = optimisticPostIds.some(
    (identifier) => !catalogCache?.byIdentifier.has(identifier)
  );
  const catalog = await getCatalog(
    input.identifierOperations,
    fetcher,
    missingOptimistic && Boolean(catalogCache)
  );
  return matchLikedPosts(likes, likePrefix, catalog.byHash, input.userName);
}
