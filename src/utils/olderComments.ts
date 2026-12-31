import { hashWordWithoutPublicSalt } from 'qapp-core';
import { searchCore, type SearchRow } from './qappData';

/**
 * Comments an app wrote in its own format before the Torq Standard, read so
 * an item's whole comment section shows in Torq. Torq answers them in `tqc1`
 * (docs/torq-standard-comments.md, section 14) and never writes the old
 * format.
 *
 * Q-Tube names a video's comments `qc_v1_qtube_{K}_base_{7}` and answers
 * `qc_v1_qtube_{K}_reply_{last 6 of the comment}_{7}`, all BLOG_COMMENT,
 * where K is 20 characters of an unsalted hash of the video's metadata
 * identifier. The body is plain text. Q-Tube shows one level; answers to
 * answers are placed under their comment here. Answers to a SuperLike use
 * the same names, with the last 6 characters of the SuperLike's identifier:
 * they are kept apart, for the comment panel to show under their SuperLike.
 */

/** Where an item's older comments are. */
export type OlderCommentsSource = {
  app: 'Q-Tube';
  /** The video's metadata DOCUMENT identifier. */
  metadataIdentifier: string;
  /** Who published the video: its SuperLikes are paid to them. */
  channel?: string;
};

export interface OlderComment {
  app: string;
  service: string;
  name: string;
  identifier: string;
  created: number;
  updated: number | null;
  replies: OlderComment[];
}

const QTUBE_COMMENT_BASE = 'qc_v1_qtube_';
const HASH_CHARS = 20;
const MAX_ROWS = 300;
const ROWS_TTL_MS = 60 * 1000;
const BODY_CONCURRENCY = 4;

/** An item's older comments: a tree, and the answers to its SuperLikes. */
export interface OlderThread {
  comments: OlderComment[];
  /**
   * Answers to a SuperLike, by the last 6 characters of its identifier
   * (superLikeTail), each with its own answers under it, oldest first.
   */
  toSuperLikes: Map<string, OlderComment[]>;
}

export const NO_OLDER_THREAD: OlderThread = {
  comments: [],
  toSuperLikes: new Map(),
};

/** How Q-Tube's answers name a SuperLike: its identifier's last 6 characters. */
export const superLikeTail = (identifier: string) => identifier.slice(-6);

const rowsCache = new Map<
  string,
  { at: number; value: Promise<OlderThread> }
>();
const textCache = new Map<string, Promise<string | null>>();

export async function qtubeCommentPrefix(
  metadataIdentifier: string
): Promise<string | null> {
  const hash = await hashWordWithoutPublicSalt(metadataIdentifier, HASH_CHARS);
  return hash ? `${QTUBE_COMMENT_BASE}${hash}_` : null;
}

/** Q-Tube's rows for one video as a tree, oldest first. */
export function threadQTubeRows(
  rows: SearchRow[],
  prefix: string
): OlderThread {
  const comments: OlderComment[] = rows
    .filter(
      (row) =>
        !!row.name &&
        typeof row.identifier === 'string' &&
        row.identifier.startsWith(prefix)
    )
    .map((row) => ({
      app: 'Q-Tube',
      service: 'BLOG_COMMENT',
      name: row.name as string,
      identifier: row.identifier as string,
      created: row.created || 0,
      updated: row.updated ?? null,
      replies: [],
    }))
    .sort((a, b) => a.created - b.created);
  const index = new Map(comments.map((comment, i) => [comment, i]));
  // Q-Tube finds a comment's answers by its last 6 characters; a comment
  // wins over an answer that ends the same way.
  const byTail = new Map<string, OlderComment>();
  for (const pass of ['base_', 'reply_']) {
    for (const comment of comments) {
      const rest = comment.identifier.slice(prefix.length);
      const tail = comment.identifier.slice(-6);
      if (rest.startsWith(pass) && !byTail.has(tail)) {
        byTail.set(tail, comment);
      }
    }
  }
  const top: OlderComment[] = [];
  const toSuperLikes = new Map<string, OlderComment[]>();
  for (const comment of comments) {
    const match = /^reply_(.{6})_/.exec(
      comment.identifier.slice(prefix.length)
    );
    const parent = match ? byTail.get(match[1]) : undefined;
    if (!match) {
      top.push(comment);
    } else if (!parent) {
      // No comment ends that way: it answers a SuperLike, which shares the
      // names. Q-Tube shows it with the SuperLike, never in the comments.
      const list = toSuperLikes.get(match[1]) || [];
      list.push(comment);
      toSuperLikes.set(match[1], list);
    } else if ((index.get(parent) ?? 0) < (index.get(comment) ?? 0)) {
      // Only under an earlier comment, so no answer can loop back.
      parent.replies.push(comment);
    }
  }
  return { comments: top, toSuperLikes };
}

async function loadQTube(metadataIdentifier: string): Promise<OlderThread> {
  const prefix = await qtubeCommentPrefix(metadataIdentifier);
  if (!prefix) return NO_OLDER_THREAD;
  const rows = await searchCore({
    service: 'BLOG_COMMENT',
    identifier: prefix,
    prefix: 'true',
    mode: 'ALL',
    includemetadata: 'false',
    reverse: 'false',
    limit: String(MAX_ROWS),
  });
  return threadQTubeRows(rows, prefix);
}

/** An item's older comments as a tree. Kept for a minute. */
export function loadOlderComments(
  source: OlderCommentsSource,
  options: { fresh?: boolean } = {}
): Promise<OlderThread> {
  const key = `${source.app}\u0000${source.metadataIdentifier}`;
  const hit = rowsCache.get(key);
  if (!options.fresh && hit && Date.now() - hit.at < ROWS_TTL_MS) {
    return hit.value;
  }
  const value = loadQTube(source.metadataIdentifier);
  rowsCache.set(key, { at: Date.now(), value });
  value.catch(() => rowsCache.delete(key));
  return value;
}

export function flattenOlder(comments: OlderComment[]): OlderComment[] {
  const out: OlderComment[] = [];
  const walk = (list: OlderComment[]) => {
    for (const comment of list) {
      out.push(comment);
      walk(comment.replies);
    }
  };
  walk(comments);
  return out;
}

/** Every older comment, answers to SuperLikes included. */
export const flattenOlderThread = (thread: OlderThread) => [
  ...flattenOlder(thread.comments),
  ...flattenOlder([...thread.toSuperLikes.values()].flat()),
];

/** Answers to SuperLikes count: the panel shows each one. */
export async function countOlderComments(
  source: OlderCommentsSource
): Promise<number> {
  return flattenOlderThread(await loadOlderComments(source)).length;
}

/** Plain text, or the `comment`/`text` of a JSON body. */
export function olderCommentText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        comment?: unknown;
        text?: unknown;
      };
      if (typeof parsed.comment === 'string') return parsed.comment.trim();
      if (typeof parsed.text === 'string') return parsed.text.trim();
    } catch {
      // Plain text that starts with a brace.
    }
  }
  return trimmed;
}

function fetchOlderText(comment: OlderComment): Promise<string | null> {
  const key = `${comment.service}|${comment.name}|${comment.identifier}|${comment.updated ?? comment.created}`;
  const hit = textCache.get(key);
  if (hit) return hit;
  const value = (async () => {
    const response = await fetch(
      `/arbitrary/${comment.service}/${encodeURIComponent(comment.name)}/${encodeURIComponent(comment.identifier)}`
    );
    if (!response.ok) return null;
    return olderCommentText(await response.text());
  })().catch(() => null);
  textCache.set(key, value);
  value.then((text) => {
    if (text === null) textCache.delete(key);
  });
  return value;
}

/** The texts of older comments, a few at a time; keyed `name|identifier`. */
export async function fetchOlderTexts(
  comments: OlderComment[]
): Promise<Map<string, string>> {
  const texts = new Map<string, string>();
  let next = 0;
  const worker = async () => {
    while (next < comments.length) {
      const comment = comments[next++];
      const text = await fetchOlderText(comment);
      if (text) texts.set(`${comment.name}|${comment.identifier}`, text);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(BODY_CONCURRENCY, comments.length) }, worker)
  );
  return texts;
}

export function resetOlderCommentsCache() {
  rowsCache.clear();
  textCache.clear();
}
