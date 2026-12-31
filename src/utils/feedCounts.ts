import { ENTITY_REPLY } from '../constants/qdn';
import type { ReplyResourceMeta } from '../hooks/replyThread';
import { primeReplyChildren } from './listReplyChildren';
import { onQdnCacheReset, primeQdnSearch } from './qdnResourceSearch';
import { qdnSearchTtlMs } from './qdnMemoryCache';
import { primeSuperLikeRows, superLikePostHash } from './superLikes';
import { TQC1_PREFIX, TQC1_SERVICE, type Tqc1Row } from './tqc1';
import { primeThreadRows } from './tqc1Qdn';
import { conversationThreadKey, rememberConversationRoot } from './tqc1Replies';

/**
 * Likes, reposts, replies and SuperLikes for every post in the loaded feed,
 * in four searches instead of four or more per post.
 *
 * Each of those identifiers carries the hash of the post it belongs to, and
 * none of them can be older than that post. So every reply, like and repost
 * made since the oldest loaded post holds the full answer for all of them:
 * the rows are grouped by that hash and stored where each card's own search
 * would look. The original of a repost is stored too once its card has read
 * it, if it is no older than the oldest loaded post; an older one still
 * searches for itself.
 */

export type FeedCountRow = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
  size?: number;
  /** SuperLikes are searched with their metadata, which holds the payment. */
  metadata?: { title?: string; description?: string } | null;
};

export type FeedCountItem = {
  name?: string;
  identifier?: string;
  created?: number;
};

export type FeedCountDeps = {
  /** `${app}-${POST}-${hash(ROOT)}-`: identifiers of top-level posts start with it. */
  postPrefix: string;
  /** `${app}-${REPLY}-` */
  replyPrefix: string;
  /** `${app}-${REPOST}-` */
  repostPrefix: string;
  /**
   * Identifiers of private group posts start with one of these. Their likes
   * and reposts are named as any post's; their replies are private, and
   * they have no SuperLikes, so those two are left to their cards.
   */
  groupPrefixes?: Array<string | null | undefined>;
  /** Identifier hash, the same one used to build like and parent identifiers. */
  hash: (value: string) => Promise<string | null | undefined>;
  /** One page of a Core resource search. */
  search: (params: Record<string, string>) => Promise<FeedCountRow[]>;
  now?: () => number;
};

const PAGE = 200;
const MAX_PAGES = 10;
/** New replies and likes are picked up at most this often. */
const REFRESH_MS = 30_000;
/**
 * How far back a refresh searches again. Core lists a publish only once it
 * has the transaction, a minute or more after the time it carries, so a reply
 * timed before the last search can turn up after it. A short overlap lost such
 * replies for good, and the batch kept handing their parents lists without them.
 */
export const LATE_ARRIVAL_MS = 10 * 60_000;
/** How long the cards' wait for a running batch may last. */
export const FEED_COUNT_WAIT_MS = 6_000;
/**
 * Cards let go per task once a batch is done. Every card on screen waits for
 * the same batch, and all of them rendering at once is one long task that
 * stalls scrolling.
 */
const RELEASE_PER_TASK = 4;

type Kind = 'reply' | 'like' | 'repost' | 'superlike';

const deleted = (row: FeedCountRow) => row.size === 32;
const rowTime = (row: FeedCountRow) => row.updated || row.created || 0;

type State = {
  rows: Record<Kind, Map<string, FeedCountRow>>;
  coveredFrom: number;
  coveredUntil: number;
  /**
   * Torq Standard comments, by name and identifier: every thread's, as other
   * apps comment too. A capped search covers less than the other kinds, so
   * comments keep their own floor; a failed one leaves them to each post.
   */
  comments: Map<string, FeedCountRow>;
  commentsFrom: number;
  commentsFailed: boolean;
};

let state: State = freshState();
let pending: Promise<void> | null = null;
/** What the last batch searched with, for posts stored one at a time. */
let setup: {
  prefixes: Record<Kind, string>;
  hash: FeedCountDeps['hash'];
} | null = null;
const turns: Array<() => void> = [];

/** Resolves in the next task that has room, a few callers per task. */
export function takeTurn(): Promise<void> {
  return new Promise((resolve) => {
    turns.push(resolve);
    if (turns.length === 1) setTimeout(releaseTurns, 0);
  });
}

function releaseTurns() {
  for (const resolve of turns.splice(0, RELEASE_PER_TASK)) resolve();
  if (turns.length) setTimeout(releaseTurns, 0);
}

function freshState(): State {
  return {
    rows: {
      reply: new Map(),
      like: new Map(),
      repost: new Map(),
      superlike: new Map(),
    },
    coveredFrom: Infinity,
    coveredUntil: 0,
    comments: new Map(),
    commentsFrom: Infinity,
    commentsFailed: false,
  };
}

/**
 * Forget the rows, as when the Home feed is dropped: kept, they cover every
 * post back to the oldest one ever loaded. A batch still running finishes
 * without storing anything.
 */
export function resetFeedCounts() {
  state = freshState();
  pending = null;
}

onQdnCacheReset(resetFeedCounts);

/** Resolves when the running batch is done, or after a short wait at most. */
export async function feedCountsReady(
  maxWaitMs = FEED_COUNT_WAIT_MS
): Promise<void> {
  if (!pending) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    pending,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, maxWaitMs);
    }),
  ]).finally(() => clearTimeout(timer));
  await takeTurn();
}

/**
 * The parent-post hash inside a built identifier: `${prefix}${hash}-${uid}-v1`
 * for a reply, `${prefix}${hash}-v1` for a repost (one per person, no uid).
 */
function builtParentHash(identifier: string, prefix: string): string | null {
  if (!identifier.startsWith(prefix)) return null;
  const parts = identifier.slice(prefix.length).split('-');
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts[0] || !/^v\d+$/.test(parts[parts.length - 1])) return null;
  return parts[0];
}

function likePostHash(identifier: string, likePrefix: string): string | null {
  if (!identifier.startsWith(likePrefix)) return null;
  const rest = identifier.slice(likePrefix.length);
  return rest.length === likePrefix.length ? rest : null;
}

/**
 * Rows keyed the way each card's own search returns them:
 * a reply by identifier (Core returns every publish; the newest counts),
 * a like and a repost by author and identifier (Core's LATEST mode).
 * A like's identifier is the same for everyone, so that is one per author.
 * Each SuperLike has an identifier of its own.
 */
function rowKey(kind: Kind, row: FeedCountRow): string {
  if (kind === 'reply') return row.identifier || '';
  return `${row.name || ''}\n${row.identifier || ''}`;
}

async function fetchKind(
  deps: FeedCountDeps,
  identifier: string,
  after: number,
  before?: number,
  withMetadata = false,
  service = 'DOCUMENT'
): Promise<{ rows: FeedCountRow[]; floor: number }> {
  const rows: FeedCountRow[] = [];
  let cursor = before;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params: Record<string, string> = {
      mode: 'ALL',
      service,
      identifier,
      prefix: 'true',
      after: String(after),
      limit: String(PAGE),
      reverse: 'true',
      excludeblocked: 'true',
    };
    if (withMetadata) params.includemetadata = 'true';
    if (cursor !== undefined) params.before = String(cursor);
    const batch = await deps.search(params);
    rows.push(...batch);
    if (batch.length < PAGE) return { rows, floor: after + 1 };
    const oldest = batch[batch.length - 1]?.created;
    if (!oldest) return { rows, floor: after + 1 };
    // Rows from the same millisecond can straddle two pages, so the next
    // page repeats that millisecond. The rows are keyed, so repeats merge.
    if (oldest + 1 === cursor) return { rows, floor: oldest + 1 };
    cursor = oldest + 1;
  }
  // Out of pages: only rows newer than the last one are all here.
  return { rows, floor: cursor ?? after + 1 };
}

function groupOf(
  kind: Kind,
  identifier: string,
  prefixes: Record<Kind, string>
): string | null {
  if (kind === 'like') return likePostHash(identifier, prefixes.like);
  if (kind === 'superlike') {
    return superLikePostHash(identifier, prefixes.superlike);
  }
  return builtParentHash(identifier, prefixes[kind]);
}

function remember(
  current: State,
  kind: Kind,
  rows: FeedCountRow[],
  prefixes: Record<Kind, string>
) {
  const store = current.rows[kind];
  for (const row of rows) {
    const identifier = row.identifier || '';
    const group = groupOf(kind, identifier, prefixes);
    if (!group) continue;
    const key = rowKey(kind, row);
    // A reply that was later deleted drops out of its parent's own search
    // before its versions are compared, so skip deleted reply rows here too.
    if (kind === 'reply' && deleted(row)) continue;
    const existing = store.get(key);
    if (!existing || rowTime(row) >= rowTime(existing)) store.set(key, row);
  }
}

/** Rows by the hash of the post they belong to; only one post's with `only`. */
function groups(
  current: State,
  kind: Kind,
  prefixes: Record<Kind, string>,
  only?: string
) {
  const byParent = new Map<string, FeedCountRow[]>();
  for (const row of current.rows[kind].values()) {
    if (kind !== 'reply' && deleted(row)) continue;
    const identifier = row.identifier || '';
    const group = groupOf(kind, identifier, prefixes);
    if (!group || (only && group !== only)) continue;
    const list = byParent.get(group);
    if (list) list.push(row);
    else byParent.set(group, [row]);
  }
  return byParent;
}

/** Store one post's rows where its card's searches look. */
function primePost(
  identifier: string,
  hash: string,
  groupPost: boolean,
  found: Record<Kind, Map<string, FeedCountRow[]>>,
  prefixes: Record<Kind, string>,
  expires: number
) {
  if (!groupPost) {
    primeReplyChildren(
      ENTITY_REPLY,
      identifier,
      (found.reply.get(hash) || []) as ReplyResourceMeta[],
      expires
    );
  }
  primeQdnSearch(
    {
      identifier: `${prefixes.like}${hash}`,
      service: 'DOCUMENT',
      limit: 0,
      mode: 'LATEST',
    },
    found.like.get(hash) || []
  );
  primeQdnSearch(
    {
      service: 'DOCUMENT',
      identifier: `${prefixes.repost}${hash}-`,
      prefix: true,
      limit: 0,
      mode: 'LATEST',
    },
    found.repost.get(hash) || []
  );
  if (!groupPost) {
    primeSuperLikeRows(identifier, found.superlike.get(hash) || [], expires);
  }
}

async function run(items: FeedCountItem[], deps: FeedCountDeps) {
  // A reset while this runs leaves its rows out of the new state.
  const current = state;
  const now = (deps.now ?? Date.now)();
  const groupPrefixes = (deps.groupPrefixes ?? []).filter(
    (prefix): prefix is string => Boolean(prefix)
  );
  const isGroupPost = (identifier: string) =>
    groupPrefixes.some((prefix) => identifier.startsWith(prefix));
  const posts = items.filter(
    (item): item is Required<FeedCountItem> =>
      typeof item?.identifier === 'string' &&
      typeof item?.name === 'string' &&
      typeof item?.created === 'number' &&
      (item.identifier.startsWith(deps.postPrefix) ||
        item.identifier.startsWith(deps.replyPrefix) ||
        isGroupPost(item.identifier))
  );
  if (posts.length === 0) return;
  // Posts that start a conversation: comments on them are replies too.
  const isFirstPost = (identifier: string) =>
    identifier.startsWith(deps.postPrefix) && !isGroupPost(identifier);
  for (const post of posts) {
    if (isFirstPost(post.identifier)) {
      rememberConversationRoot(post.name, post.identifier);
    }
  }
  const [likePrefix, superLikePrefix] = await Promise.all([
    deps.hash('like'),
    deps.hash('superlike'),
  ]);
  if (!likePrefix || !superLikePrefix) return;
  const prefixes: Record<Kind, string> = {
    reply: deps.replyPrefix,
    like: likePrefix,
    repost: deps.repostPrefix,
    superlike: superLikePrefix,
  };
  setup = { prefixes, hash: deps.hash };

  const from = Math.min(...posts.map((post) => post.created));
  const ranges: Array<{ after: number; before?: number }> = [];
  if (current.coveredFrom === Infinity) {
    ranges.push({ after: from - 1 });
  } else {
    if (from < current.coveredFrom) {
      ranges.push({ after: from - 1, before: current.coveredFrom + 1 });
    }
    if (now - current.coveredUntil >= REFRESH_MS) {
      ranges.push({ after: current.coveredUntil - LATE_ARRIVAL_MS });
    }
  }
  let coveredFrom =
    current.coveredFrom === Infinity
      ? from
      : Math.min(current.coveredFrom, from);
  // Comments missing from an earlier capped search stay missing.
  let commentsFrom =
    current.coveredFrom === Infinity
      ? from
      : current.commentsFrom > current.coveredFrom
        ? current.commentsFrom
        : Math.min(current.commentsFrom, from);
  let commentsFailed = current.commentsFailed;
  for (const range of ranges) {
    const [results, comments] = await Promise.all([
      Promise.all(
        (Object.keys(prefixes) as Kind[]).map(async (kind) => ({
          kind,
          ...(await fetchKind(
            deps,
            prefixes[kind],
            range.after,
            range.before,
            kind === 'superlike'
          )),
        }))
      ),
      commentsFailed
        ? Promise.resolve(null)
        : fetchKind(
            deps,
            TQC1_PREFIX,
            range.after,
            range.before,
            true,
            TQC1_SERVICE
          ).catch(() => null),
    ]);
    for (const result of results) {
      remember(current, result.kind, result.rows, prefixes);
      // A capped range covers only what is newer than its last row.
      if (result.floor > range.after + 1) {
        coveredFrom = Math.max(coveredFrom, result.floor);
      }
    }
    if (!comments) {
      commentsFailed = true;
    } else {
      rememberComments(current, comments.rows);
      if (comments.floor > range.after + 1) {
        commentsFrom = Math.max(commentsFrom, comments.floor);
      }
    }
  }
  if (current !== state) return;
  if (ranges.length > 0) {
    current.coveredFrom = coveredFrom;
    current.coveredUntil = now;
    current.commentsFrom = Math.max(commentsFrom, coveredFrom);
    current.commentsFailed = commentsFailed;
  }

  const found: Record<Kind, Map<string, FeedCountRow[]>> = {
    reply: groups(current, 'reply', prefixes),
    like: groups(current, 'like', prefixes),
    repost: groups(current, 'repost', prefixes),
    superlike: groups(current, 'superlike', prefixes),
  };
  // Cache lifetime is wall-clock time, whatever clock the ranges used.
  const expires = Date.now() + qdnSearchTtlMs();

  // Posts on the feed, and every reply found: a reply can have replies too.
  // Oldest first, so a reply's parent is stored, and joins its
  // conversation, before the reply's own replies.
  const parents = new Map<
    string,
    { created: number; groupPost: boolean; firstPostBy?: string }
  >();
  for (const post of posts) {
    parents.set(post.identifier, {
      created: post.created,
      groupPost: isGroupPost(post.identifier),
      ...(isFirstPost(post.identifier) ? { firstPostBy: post.name } : {}),
    });
  }
  const replies = [...current.rows.reply.values()].sort(
    (a, b) => (a.created || 0) - (b.created || 0)
  );
  for (const row of replies) {
    if (row.identifier && typeof row.created === 'number') {
      parents.set(row.identifier, { created: row.created, groupPost: false });
    }
  }
  const threads = commentThreads(current);

  for (const [identifier, { created, groupPost, firstPostBy }] of parents) {
    // Outside the searched time: older replies may be missing, and a post
    // newer than the last search has had nothing searched at all.
    if (created < current.coveredFrom || created > current.coveredUntil) {
      continue;
    }
    const hash = await deps.hash(identifier);
    if (!hash) continue;
    if (
      firstPostBy &&
      !current.commentsFailed &&
      created >= current.commentsFrom
    ) {
      const S = await conversationThreadKey({ name: firstPostBy, identifier });
      primeThreadRows(S, threads.get(S) || [], expires);
    }
    primePost(identifier, hash, groupPost, found, prefixes, expires);
  }
}

/** Every publish of a comment is listed; the newest counts. */
function rememberComments(current: State, rows: FeedCountRow[]) {
  for (const row of rows) {
    if (!row.name || !row.identifier?.startsWith(TQC1_PREFIX)) continue;
    const key = `${row.name.toLowerCase()}\n${row.identifier}`;
    const existing = current.comments.get(key);
    if (!existing || rowTime(row) >= rowTime(existing)) {
      current.comments.set(key, row);
    }
  }
}

/** Comment rows by thread key, deleted ones too: answers hang off them. */
function commentThreads(current: State): Map<string, Tqc1Row[]> {
  const threads = new Map<string, Tqc1Row[]>();
  for (const row of current.comments.values()) {
    const S = /^tqc1-([0-9a-f]{16})-/.exec(row.identifier || '')?.[1];
    if (!S || !row.name || !row.identifier) continue;
    const list = threads.get(S);
    const comment = row as Tqc1Row;
    if (list) list.push(comment);
    else threads.set(S, [comment]);
  }
  return threads;
}

/**
 * Store what the batch already holds for one post the feed doesn't list,
 * such as the original of a repost, if the batch searched its time.
 */
export async function primeFeedCountsForPost(
  identifier: string,
  created: number
): Promise<void> {
  const current = state;
  const known = setup;
  if (!known || !identifier || !Number.isFinite(created)) return;
  if (created < current.coveredFrom || created > current.coveredUntil) return;
  try {
    const hash = await known.hash(identifier);
    if (!hash || current !== state) return;
    const found: Record<Kind, Map<string, FeedCountRow[]>> = {
      reply: groups(current, 'reply', known.prefixes, hash),
      like: groups(current, 'like', known.prefixes, hash),
      repost: groups(current, 'repost', known.prefixes, hash),
      superlike: groups(current, 'superlike', known.prefixes, hash),
    };
    const expires = Date.now() + qdnSearchTtlMs();
    primePost(identifier, hash, false, found, known.prefixes, expires);
  } catch {
    // Its card searches for itself.
  }
}

/**
 * Fetch what the loaded feed posts need and store it for their cards.
 * Calls queue behind each other; a failed batch leaves the cards to search.
 */
export function primeFeedCounts(
  items: FeedCountItem[],
  deps: FeedCountDeps
): Promise<void> {
  const previous = pending ?? Promise.resolve();
  const task: Promise<void> = previous
    .then(() => run(items, deps))
    .catch((error) => {
      console.error('Feed counts batch failed:', error);
    })
    .finally(() => {
      if (pending === task) pending = null;
    });
  pending = task;
  return task;
}

/** A Core resource search over plain HTTP, as qapp-core already reads post bodies. */
export async function searchResourcesOverHttp(
  params: Record<string, string>
): Promise<FeedCountRow[]> {
  const response = await fetch(
    `/arbitrary/resources/search?${new URLSearchParams(params).toString()}`
  );
  if (!response.ok)
    throw new Error(`Resource search failed: ${response.status}`);
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as FeedCountRow[]) : [];
}
