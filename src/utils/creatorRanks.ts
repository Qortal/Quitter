export const CREATOR_LIST_LIMIT = 40;

export type CreatorSort =
  | 'posts'
  | 'likes'
  | 'follows'
  | 'replies'
  | 'reposts';

export type CreatorRank = {
  name: string;
  posts: number;
  likes: number;
  follows: number;
  replies: number;
  reposts: number;
};

export const CREATOR_SORTS: Array<{ id: CreatorSort; label: string }> = [
  { id: 'follows', label: 'Most followers' },
  { id: 'posts', label: 'Most posts' },
  { id: 'likes', label: 'Most liked' },
  { id: 'replies', label: 'Most discussed' },
  { id: 'reposts', label: 'Most reposted' },
];

/**
 * One metadata search for every resource under a prefix.
 * Core omits the SQL LIMIT when limit is 0, so this is the full set,
 * not a recent page. Mode ALL is required: LATEST keeps only the newest
 * document per name, which would drop older posts and likes.
 */
export function buildCreatorSearchUrl(
  identifierPrefix: string,
  offset: number = 0,
  limit: number = 0
): string {
  const params = new URLSearchParams({
    service: 'DOCUMENT',
    identifier: identifierPrefix,
    prefix: 'true',
    limit: String(limit),
    offset: String(offset),
    reverse: 'true',
    mode: 'ALL',
    excludeblocked: 'true',
  });
  return `/arbitrary/resources/search?${params.toString()}`;
}

/** Same lookup the profile uses: every publish of hash('follow') + hash(name). */
export function buildFollowerSearchUrl(identifier: string): string {
  const params = new URLSearchParams({
    service: 'DOCUMENT',
    identifier,
    prefix: 'false',
    limit: '0',
    reverse: 'true',
    mode: 'ALL',
    excludeblocked: 'true',
  });
  return `/arbitrary/resources/search?${params.toString()}`;
}

export function countFollowerResources(resources: unknown): number {
  if (!Array.isArray(resources)) return 0;
  const names = new Set<string>();
  for (const resource of resources) {
    if (!resource || typeof resource !== 'object') continue;
    const item = resource as {
      name?: unknown;
      size?: unknown;
      qortalMetadata?: { name?: unknown; size?: unknown };
    };
    const size = item.size ?? item.qortalMetadata?.size;
    if (size === 32) continue;
    const name =
      typeof item.name === 'string'
        ? item.name.trim()
        : typeof item.qortalMetadata?.name === 'string'
          ? item.qortalMetadata.name.trim()
          : '';
    if (name) names.add(name);
  }
  return names.size;
}

export async function collectFollowerCounts(
  followPrefix: string,
  nameHashes: Map<string, string>,
  searchFollowers: (identifier: string) => Promise<unknown>,
  concurrency: number
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const entries = [...nameHashes.entries()].filter(([, hash]) => hash);
  if (!followPrefix || entries.length === 0) return counts;

  let next = 0;
  const workers = Math.min(Math.max(1, concurrency), entries.length);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < entries.length) {
        const index = next;
        next += 1;
        const [name, hash] = entries[index];
        try {
          const data = await searchFollowers(followPrefix + hash);
          counts.set(name, countFollowerResources(data));
        } catch {
          counts.set(name, 0);
        }
      }
    })
  );
  return counts;
}

export function readRankResource(
  value: unknown
): { name: string; identifier: string } | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as {
    name?: unknown;
    identifier?: unknown;
    qortalMetadata?: { name?: unknown; identifier?: unknown };
  };
  const name = item.name ?? item.qortalMetadata?.name;
  const identifier = item.identifier ?? item.qortalMetadata?.identifier;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (typeof identifier !== 'string' || !identifier) return null;
  return { name: name.trim(), identifier };
}

/** Parent hash sits in the third segment of a qapp-core identifier. */
export function parentSegment(identifier: string): string | null {
  const parts = identifier.split('-');
  if (parts.length < 4) return null;
  return parts[2] || null;
}

function blankRank(name: string): CreatorRank {
  return {
    name,
    posts: 0,
    likes: 0,
    follows: 0,
    replies: 0,
    reposts: 0,
  };
}

function exactSuffix(identifier: string, prefix: string): string | null {
  if (!prefix || !identifier.startsWith(prefix)) return null;
  const suffix = identifier.slice(prefix.length);
  if (suffix.length !== prefix.length) return null;
  return suffix;
}

function eachUniqueResource(
  resources: unknown[],
  visit: (row: { name: string; identifier: string }) => void
) {
  const seen = new Set<string>();
  for (const resource of resources) {
    const row = readRankResource(resource);
    if (!row) continue;
    // Likes share one identifier across people, so the key includes the publisher.
    const key = `${row.name}\n${row.identifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    visit(row);
  }
}

/** Followers for names we already know, from one prefix search of every follow. */
export function followerCountsForNames(
  followPrefix: string,
  nameHashes: Map<string, string>,
  resources: unknown[]
): Map<string, number> {
  const nameByHash = new Map<string, string>();
  nameHashes.forEach((hash, name) => {
    if (hash) nameByHash.set(hash, name);
  });
  const followers = new Map<string, Set<string>>();
  for (const resource of resources) {
    if (!resource || typeof resource !== 'object') continue;
    const item = resource as {
      size?: unknown;
      qortalMetadata?: { size?: unknown };
    };
    const size = item.size ?? item.qortalMetadata?.size;
    if (size === 32) continue;
    const row = readRankResource(resource);
    if (!row) continue;
    const creator = nameByHash.get(exactSuffix(row.identifier, followPrefix) || '');
    if (!creator) continue;
    const names = followers.get(creator) ?? new Set<string>();
    names.add(row.name);
    followers.set(creator, names);
  }
  const counts = new Map<string, number>();
  followers.forEach((names, creator) => counts.set(creator, names.size));
  return counts;
}

export function aggregateCreatorRanks(input: {
  posts: unknown[];
  replies: unknown[];
  reposts: unknown[];
  likes: unknown[];
  follows: unknown[];
  followerCounts?: Map<string, number>;
  postHashes: Map<string, string>;
  replyHashes?: Map<string, string>;
  nameHashes: Map<string, string>;
  likePrefix: string;
  followPrefix: string;
}): CreatorRank[] {
  const byName = new Map<string, CreatorRank>();
  const ensure = (name: string) => {
    const existing = byName.get(name);
    if (existing) return existing;
    const created = blankRank(name);
    byName.set(name, created);
    return created;
  };

  const authorByPostHash = new Map<string, string>();

  eachUniqueResource(input.posts, (post) => {
    ensure(post.name).posts += 1;
    const hash = input.postHashes.get(post.identifier);
    if (hash) authorByPostHash.set(hash, post.name);
  });

  const parentByReplyHash = new Map<string, string>();
  if (input.replyHashes) {
    eachUniqueResource(input.replies, (row) => {
      const hash = input.replyHashes?.get(row.identifier);
      const parent = parentSegment(row.identifier);
      if (hash && parent) parentByReplyHash.set(hash, parent);
    });
  }

  const authorForParent = (parent: string | null): string | undefined => {
    const seen = new Set<string>();
    let current = parent;
    while (current && !seen.has(current)) {
      seen.add(current);
      const author = authorByPostHash.get(current);
      if (author) return author;
      current = parentByReplyHash.get(current) ?? null;
    }
    return undefined;
  };

  const creditParent = (
    resources: unknown[],
    field: 'replies' | 'reposts'
  ) => {
    eachUniqueResource(resources, (row) => {
      const author = authorForParent(parentSegment(row.identifier));
      if (!author) return;
      ensure(author)[field] += 1;
    });
  };

  creditParent(input.replies, 'replies');
  creditParent(input.reposts, 'reposts');

  eachUniqueResource(input.likes, (row) => {
    const author = authorByPostHash.get(
      exactSuffix(row.identifier, input.likePrefix) || ''
    );
    if (!author) return;
    ensure(author).likes += 1;
  });

  const nameByHash = new Map<string, string>();
  input.nameHashes.forEach((hash, name) => {
    if (hash) nameByHash.set(hash, name);
  });

  if (input.followerCounts) {
    for (const [name, count] of input.followerCounts) {
      if (!name || count <= 0) continue;
      ensure(name).follows = count;
    }
  } else {
    for (const resource of input.follows) {
      const row = readRankResource(resource);
      if (!row) continue;
      const name = nameByHash.get(
        exactSuffix(row.identifier, input.followPrefix) || ''
      );
      if (!name) continue;
      ensure(name).follows += 1;
    }
  }

  return [...byName.values()];
}

export function creatorSortValue(
  creator: CreatorRank,
  sort: CreatorSort
): number {
  return creator[sort];
}

export function sortCreators(
  creators: CreatorRank[],
  sort: CreatorSort,
  limit = CREATOR_LIST_LIMIT
): CreatorRank[] {
  return [...creators]
    .filter((creator) =>
      sort === 'follows'
        ? creator.follows > 0 || creator.posts > 0
        : creatorSortValue(creator, sort) > 0
    )
    .sort((a, b) => {
      const diff = creatorSortValue(b, sort) - creatorSortValue(a, sort);
      if (diff) return diff;
      if (b.posts !== a.posts) return b.posts - a.posts;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

export type CreatorMatch = {
  creator: CreatorRank;
  /** Their place in the ranking, or null when it leaves them out. */
  rank: number | null;
};

/**
 * Creators with the query in their name: one named exactly that first,
 * then in ranking order, then the rest by the sort's count.
 */
export function searchCreators(
  creators: CreatorRank[],
  sort: CreatorSort,
  query: string,
  limit = CREATOR_LIST_LIMIT
): CreatorMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const ranked = sortCreators(creators, sort, Infinity);
  const rankOf = new Map(
    ranked.map((creator, index) => [creator.name.toLowerCase(), index + 1])
  );
  const exact = (match: CreatorMatch) =>
    match.creator.name.toLowerCase() === needle ? 1 : 0;
  return creators
    .filter((creator) => creator.name.toLowerCase().includes(needle))
    .map((creator) => ({
      creator,
      rank: rankOf.get(creator.name.toLowerCase()) ?? null,
    }))
    .sort((a, b) => {
      const first = exact(b) - exact(a);
      if (first) return first;
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
      if (a.rank !== null) return -1;
      if (b.rank !== null) return 1;
      const diff =
        creatorSortValue(b.creator, sort) - creatorSortValue(a.creator, sort);
      return diff || a.creator.name.localeCompare(b.creator.name);
    })
    .slice(0, limit);
}

/** Names a name search found that aren't creators, with the query in them. */
export function otherPeople(
  names: string[],
  creators: CreatorRank[],
  query: string,
  limit = 20
): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const taken = new Set(creators.map((creator) => creator.name.toLowerCase()));
  const people: string[] = [];
  for (const name of names) {
    const key = name.trim().toLowerCase();
    if (!key || taken.has(key) || !key.includes(needle)) continue;
    taken.add(key);
    people.push(name.trim());
    if (people.length >= limit) break;
  }
  return people;
}

/** Creators ordered by followers, then by how much they have published. */
export function rankCreators(
  creators: CreatorRank[],
  limit = CREATOR_LIST_LIMIT
): CreatorRank[] {
  return sortCreators(creators, 'follows', limit);
}

function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function creatorStatLabel(creator: CreatorRank): string {
  return [
    countLabel(creator.follows, 'follower'),
    countLabel(creator.posts, 'post'),
    countLabel(creator.likes, 'like'),
    countLabel(creator.replies, 'reply', 'replies'),
    countLabel(creator.reposts, 'repost'),
  ].join(' · ');
}
