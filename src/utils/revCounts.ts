/**
 * Likes and replies for every Rev on the All Revs grid, in two searches
 * instead of two per Rev, as the feed counts its posts' (feedCounts.ts).
 *
 * A like's identifier is hash('like') + hash(Rev); a reply's starts with
 * that Rev's reply prefix, then has its own id and a version. Neither can be
 * older than its Rev, so everything liked or replied to since the oldest Rev
 * on the grid holds the answer for all of them. A Rev older than what the
 * pages reached searches for itself.
 */

export type RevCountRow = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
  size?: number;
};

export interface RevLiker {
  name: string;
  /** When they liked it. */
  at: number;
}

export interface RevCounts {
  likes: number;
  replies: number;
  /** Who liked it, newest first. */
  likers: RevLiker[];
}

export interface RevCountDeps {
  /** The identifier hash likes are named with. */
  hash: (value: string) => Promise<string | null | undefined>;
  /** Where every reply to any Rev starts: `${app}-${REV_REPLY}-`. */
  replyPrefix: string;
  /** Where one Rev's replies start: the prefix above, its own part, `-`. */
  revReplyPrefix: (revIdentifier: string) => Promise<string>;
  /** One page of a Core resource search. */
  search: (params: Record<string, string>) => Promise<RevCountRow[]>;
  now?: () => number;
}

const PAGE = 200;
const MAX_PAGES = 5;
/** A deleted resource is a 32-byte stand-in. */
const DELETED_SIZE = 32;
/** Revs last a week; one with no date yet is looked for that far back. */
const REV_LIFE_MS = 8 * 24 * 60 * 60_000;
/** Core can list a publish a little before the time its Rev carries. */
const SLACK_MS = 60_000;

const deleted = (row: RevCountRow) => row.size === DELETED_SIZE;

/** Every row under `identifier` since `after`, newest first, page by page. */
async function since(
  deps: RevCountDeps,
  identifier: string,
  after: number
): Promise<{ rows: RevCountRow[]; floor: number }> {
  const rows: RevCountRow[] = [];
  let before: number | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params: Record<string, string> = {
      mode: 'ALL',
      service: 'DOCUMENT',
      identifier,
      prefix: 'true',
      after: String(after),
      limit: String(PAGE),
      reverse: 'true',
      excludeblocked: 'true',
    };
    if (before !== undefined) params.before = String(before);
    const batch = await deps.search(params);
    rows.push(...batch);
    const oldest = batch[batch.length - 1]?.created;
    if (batch.length < PAGE || !oldest) return { rows, floor: after };
    // The next page repeats the oldest millisecond; rows are keyed below.
    if (oldest + 1 === before) return { rows, floor: oldest };
    before = oldest + 1;
  }
  // Out of pages: only what is newer than the last row is all here.
  return { rows, floor: before ?? after };
}

/** The Rev hash in a like's identifier, or null. */
function likedRev(identifier: string, likePrefix: string): string | null {
  if (!identifier.startsWith(likePrefix)) return null;
  const rest = identifier.slice(likePrefix.length);
  return rest.length === likePrefix.length ? rest : null;
}

/** The Rev's part of a reply's identifier, `${prefix}${rev}-${id}-v1`. */
function repliedRev(identifier: string, replyPrefix: string): string | null {
  if (!identifier.startsWith(replyPrefix)) return null;
  const parts = identifier.slice(replyPrefix.length).split('-');
  if (parts.length !== 3 || !parts[0] || !/^v\d+$/.test(parts[2])) {
    return null;
  }
  return parts[0];
}

/** The Rev's part of its own reply prefix. */
function revPart(prefix: string, replyPrefix: string): string | null {
  if (!prefix.startsWith(replyPrefix) || !prefix.endsWith('-')) return null;
  return prefix.slice(replyPrefix.length, -1) || null;
}

/** Who liked each Rev (one like a person, when), and each Rev's replies. */
function tally(
  likeRows: RevCountRow[],
  replyRows: RevCountRow[],
  likePrefix: string,
  replyPrefix: string
) {
  const likes = new Map<string, Map<string, number>>();
  const replies = new Map<string, Set<string>>();
  for (const row of likeRows) {
    const rev = likedRev(row.identifier || '', likePrefix);
    if (!rev || !row.name || deleted(row)) continue;
    const at = row.updated || row.created || 0;
    const byName = likes.get(rev) ?? new Map<string, number>();
    byName.set(row.name, Math.max(at, byName.get(row.name) ?? 0));
    likes.set(rev, byName);
  }
  for (const row of replyRows) {
    const rev = repliedRev(row.identifier || '', replyPrefix);
    if (!rev || !row.identifier || deleted(row)) continue;
    const set = replies.get(rev) ?? new Set<string>();
    set.add(row.identifier);
    replies.set(rev, set);
  }
  return { likes, replies };
}

export async function loadRevCounts(
  revs: Array<{ identifier: string; created: number }>,
  deps: RevCountDeps
): Promise<Record<string, RevCounts>> {
  if (!revs.length) return {};
  const now = (deps.now ?? Date.now)();
  const [likePrefix, hashes, replyParts] = await Promise.all([
    deps.hash('like'),
    Promise.all(revs.map((rev) => deps.hash(rev.identifier))),
    Promise.all(
      revs.map(async (rev) =>
        revPart(await deps.revReplyPrefix(rev.identifier), deps.replyPrefix)
      )
    ),
  ]);
  if (!likePrefix) throw new Error('Could not name the likes');
  const dated = revs.map((rev) => rev.created).filter((time) => time > 0);
  const after =
    (dated.length === revs.length ? Math.min(...dated) : now - REV_LIFE_MS) -
    SLACK_MS;

  const [likePages, replyPages] = await Promise.all([
    since(deps, likePrefix, after),
    since(deps, deps.replyPrefix, after),
  ]);
  const found = tally(
    likePages.rows,
    replyPages.rows,
    likePrefix,
    deps.replyPrefix
  );

  // A Rev from before what the pages reached looks for its own.
  const floor = Math.max(likePages.floor, replyPages.floor);
  await Promise.all(
    revs.map(async (rev, index) => {
      const hash = hashes[index];
      const part = replyParts[index];
      if (!hash || !part || floor <= after) return;
      if (rev.created > 0 && rev.created - SLACK_MS >= floor) return;
      const [likeRows, replyRows] = await Promise.all([
        deps.search({
          mode: 'LATEST',
          service: 'DOCUMENT',
          identifier: likePrefix + hash,
          limit: '0',
          excludeblocked: 'true',
        }),
        deps.search({
          mode: 'ALL',
          service: 'DOCUMENT',
          identifier: `${deps.replyPrefix}${part}-`,
          prefix: 'true',
          limit: '0',
          excludeblocked: 'true',
        }),
      ]);
      const own = tally(likeRows, replyRows, likePrefix, deps.replyPrefix);
      found.likes.set(hash, own.likes.get(hash) ?? new Map());
      found.replies.set(part, own.replies.get(part) ?? new Set());
    })
  );

  const counts: Record<string, RevCounts> = {};
  revs.forEach((rev, index) => {
    const hash = hashes[index];
    const part = replyParts[index];
    if (!hash || !part) return;
    const likers = [...(found.likes.get(hash) ?? new Map<string, number>())]
      .map(([name, at]) => ({ name, at }))
      .sort((a, b) => b.at - a.at);
    counts[rev.identifier] = {
      likes: likers.length,
      replies: found.replies.get(part)?.size ?? 0,
      likers,
    };
  });
  return counts;
}

/**
 * The counts with the signed-in person's own likes as this device shows
 * them: one just given or taken back (from the grid, or while watching)
 * counts at once, before a search could find it. `shown` is keyed by Rev.
 */
export function withShownLikes(
  counts: Record<string, RevCounts>,
  shown: Record<string, { userName: string; liked: boolean }>,
  me: string | null | undefined,
  now = Date.now()
): Record<string, RevCounts> {
  if (!me) return counts;
  let changed: Record<string, RevCounts> | null = null;
  for (const [identifier, entry] of Object.entries(counts)) {
    const like = shown[identifier];
    if (!like || like.userName !== me) continue;
    const had = entry.likers.some((liker) => liker.name === me);
    if (like.liked === had) continue;
    changed ??= { ...counts };
    changed[identifier] = like.liked
      ? {
          ...entry,
          likes: entry.likes + 1,
          likers: [{ name: me, at: now }, ...entry.likers],
        }
      : {
          ...entry,
          likes: Math.max(0, entry.likes - 1),
          likers: entry.likers.filter((liker) => liker.name !== me),
        };
  }
  return changed ?? counts;
}
