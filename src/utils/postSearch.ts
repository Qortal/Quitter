import { chunkFollowedNames } from './homeFeedSources';
import type { QdnSearchParams } from './qdnResourceSearch';
import {
  DESCRIPTION_MAX_BYTES,
  START_BYTES,
  pickKeywords,
  startOf,
} from './tqc1';

/**
 * Word search for posts. Core can't look inside a post's file: it only
 * searches names, identifiers, titles and descriptions. So a public post's
 * description carries the start of its text after its marks, and a search
 * looks for one word there ("contains", case ignored) and checks the rest
 * against each post it brings back.
 */

const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).length;

/** With less room than this after the marks, the text is left out. */
const MIN_TEXT_BYTES = 24;
/** A search looks for its longest word; shorter words find too much. */
const MIN_SEARCH_WORD = 2;
const MAX_SEARCH_WORDS = 6;

/**
 * A post's text as search sees it: one line, without links or `~`. A `~`
 * would let a text pass for a mark (a mention, a reply or a hashtag), and
 * links are long and nobody searches for them.
 */
export function searchableText(text: unknown): string {
  return String(text ?? '')
    .replace(/\b(?:https?|qortal):\/\/\S+/gi, ' ')
    .replace(/@\{([^}]*)\}/g, '@$1')
    .replace(/~/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A public post's description: its marks first (hashtags, mentions, the
 * reply mark), never cut, then a line break and its text. A text that
 * doesn't fit keeps its start and adds keywords from the rest, as Torq
 * Standard comments do (`~+~`, `~k:…~`).
 */
export function withSearchText(marks: string, text: unknown): string {
  const body = searchableText(text);
  if (!body) return marks;
  const room = DESCRIPTION_MAX_BYTES - byteLength(marks) - (marks ? 1 : 0);
  if (room < MIN_TEXT_BYTES) return marks;
  if (byteLength(body) <= room) return marks ? `${marks}\n${body}` : body;

  const head = marks ? `${marks},~+~` : '~+~';
  const cutRoom = DESCRIPTION_MAX_BYTES - byteLength(head) - 1;
  if (cutRoom < MIN_TEXT_BYTES) return marks;
  const start = startOf(body, Math.min(START_BYTES, Math.floor(cutRoom * 0.7)));
  // Five bytes for ",~k:" and the closing "~".
  const keywords = pickKeywords(
    body,
    `${head}\n${start}`,
    cutRoom - byteLength(start) - 5
  );
  if (!keywords) return `${head}\n${startOf(body, cutRoom)}`;
  return `${head},~k:${keywords}~\n${start}`;
}

export type FeedSearchTarget =
  | { kind: 'hashtag'; tag: string }
  | { kind: 'person'; name: string }
  | { kind: 'words'; query: string; words: string[] };

/**
 * What the feed's search box was asked for: `#tag` opens the hashtag,
 * `@name` looks for the person, anything else searches posts for words.
 */
export function feedSearchTarget(raw: string): FeedSearchTarget | null {
  const query = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!query) return null;
  const tag = /^#([\p{L}\p{N}_]+)$/u.exec(query);
  if (tag) return { kind: 'hashtag', tag: tag[1] };
  if (query.startsWith('@')) {
    const name = query
      .replace(/^@+/, '')
      .replace(/^\{(.*)\}$/, '$1')
      .trim();
    return name ? { kind: 'person', name } : null;
  }
  const words = searchWords(query);
  return words.length ? { kind: 'words', query, words } : null;
}

/**
 * The words to look for: lower case, longest first. A word inside another
 * one is dropped, since matching is "contains".
 */
export function searchWords(query: string): string[] {
  const all = String(query ?? '')
    .toLowerCase()
    .replace(/[~,]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const unique = [...new Set(all)];
  const kept = unique.filter(
    (word) => !unique.some((other) => other !== word && other.includes(word))
  );
  kept.sort((a, b) => [...b].length - [...a].length);
  if (!kept.length || [...kept[0]].length < MIN_SEARCH_WORD) return [];
  return kept.slice(0, MAX_SEARCH_WORDS);
}

/** Everything a post's card shows as its words, for checking a search hit. */
function postWords(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const post = data as Record<string, unknown>;
  return [post.text, post.richText, post.richTextAfter]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .replace(/<[^>]*>/g, ' ')
    .toLowerCase();
}

/**
 * Search finds the longest word anywhere in the description, marks
 * included (a name's hash can hold it by chance). A post shows when its
 * words hold every word searched for. A post not loaded yet passes.
 */
export function postMatchesWords(data: unknown, words: string[]): boolean {
  if (!words.length || data == null) return true;
  const text = postWords(data);
  return words.every((word) => text.includes(word));
}

/** One list name per search and feed, so each keeps its own pages. */
export function postSearchListName(
  feed: 'all' | 'following',
  words: string[]
): string {
  const key = words
    .join('-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '')
    .slice(0, 60);
  return `feed-search-${feed}-${key || 'q'}`;
}

/**
 * The searches behind a word search: posts and replies, from everyone or
 * from the people followed (25 names a search, as Home does). Leave
 * `prefix` off: with it, Core wants the description to START with the word.
 * Without it the identifier is matched as "contains", which a family
 * prefix still pins down.
 */
export function postWordSearches(input: {
  feed: 'all' | 'following';
  words: string[];
  postPrefix: string;
  replyPrefix: string;
  followingNames?: string[] | null;
}): QdnSearchParams[] {
  const word = input.words[0];
  if (!word) return [];
  // Hub adds the value to the address as it is: encode it once here.
  const description = encodeURIComponent(word);
  const base = (identifier: string): QdnSearchParams => ({
    service: 'DOCUMENT',
    identifier,
    description,
    limit: 20,
    reverse: true,
    mode: 'ALL',
  });
  const families = [input.postPrefix, input.replyPrefix].filter(Boolean);
  if (input.feed === 'all') return families.map(base);
  const searches: QdnSearchParams[] = [];
  for (const names of chunkFollowedNames(input.followingNames ?? [])) {
    for (const identifier of families) {
      searches.push({ ...base(identifier), names, exactMatchNames: true });
    }
  }
  return searches;
}
