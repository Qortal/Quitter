export const MENTION_SEARCH_LIMIT_PREFIX = 40;
export const MENTION_SEARCH_LIMIT_CONTAINS = 80;
export const MENTION_DISPLAY_LIMIT = 40;
/** Braille blank used in some Qortal names: "⠀" */
export const NAME_CANCEL_MARK = '\u2800';

export function nameHasCancelMark(name: string): boolean {
  return name.includes(NAME_CANCEL_MARK);
}

const MENTION_QUERY_REGEX = /(?:^|[\s])@(?!\{)([^\n@{}]*)$/;

export function extractMentionQuery(textBeforeCursor: string): string | null {
  const match = textBeforeCursor.match(MENTION_QUERY_REGEX);
  if (!match) return null;

  const raw = match[1];
  if (/\s{2,}/.test(raw)) return null;

  return raw;
}

/**
 * The rest of the word the caret sits in, when "@" goes in front of a word
 * already written ("@|Q-Blog"): the list looks the whole word up, and a pick
 * takes its place. `query` is what `extractMentionQuery` found before the
 * caret; once it ends in a space the name being typed is no longer that
 * word. Punctuation that ends a sentence stays out ("@Q-Blog?").
 */
export function mentionWordAfterCaret(
  query: string,
  textAfterCaret: string
): string {
  if (/\s$/.test(query)) return '';
  const word = textAfterCaret.match(/^[^\s@{}]*/)?.[0] ?? '';
  return word.replace(/[.,!?;:)\]"'’”]+$/u, '');
}

/**
 * The #tag the caret is in, from its "#" to the end of the word: one being
 * typed, or a "#" put in front of a word already written ("#|bitcoin").
 * Tags are letters, digits and "_", as Torq reads them in posts.
 */
export function hashtagAtCaret(
  text: string,
  caret: number
): { start: number; end: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = before.match(/(?:^|\s)#(\w*)$/);
  if (!match) return null;
  const tail = text.slice(caret).match(/^\w*/)?.[0] ?? '';
  const start = caret - match[1].length - 1;
  return { start, end: caret + tail.length, query: match[1] + tail };
}

/**
 * Whether the "@" before the caret starts a name picked from the list,
 * followed by a space. A plain picked name reads like a search going on
 * (`@Q-Tube ` asks for "Q-Tube "), so without this the list would open
 * again after each pick, and again with each word typed after it.
 */
export function afterPickedMention(
  textBeforeCaret: string,
  picked: Iterable<string>
): boolean {
  const typed = textBeforeCaret.slice(textBeforeCaret.lastIndexOf('@'));
  for (const token of picked) {
    if (typed.startsWith(`${token} `)) return true;
  }
  return false;
}

export function parseNameSearchResults(response: unknown): string[] {
  if (!Array.isArray(response)) return [];

  const names: string[] = [];
  response.forEach((entry) => {
    if (typeof entry === 'string' && entry.trim()) {
      names.push(entry);
      return;
    }
    if (entry && typeof entry === 'object' && 'name' in entry) {
      const name = (entry as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) {
        names.push(name);
      }
    }
  });
  return names;
}

export function matchingFollowedNames(
  followedNames: string[],
  query: string
): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...followedNames];
  return followedNames.filter((name) => name.toLowerCase().includes(needle));
}

export function rankMentionSuggestions(
  names: string[],
  query: string,
  followedNames: string[] = []
): string[] {
  const needle = query.trim().toLowerCase();
  const followedSet = new Set(
    followedNames.map((name) => name.toLowerCase()).filter(Boolean)
  );
  const unique = new Map<string, string>();

  names.forEach((name) => {
    if (!name?.trim()) return;
    const key = name.toLowerCase();
    if (!unique.has(key)) unique.set(key, name);
  });

  return [...unique.values()]
    .map((name) => {
      const lower = name.toLowerCase();
      let score = 0;
      if (needle) {
        if (lower === needle) score += 1000;
        else if (lower.startsWith(needle)) score += 500;
        else if (lower.includes(needle)) score += 200;
      } else {
        score += 100;
      }
      if (followedSet.has(lower)) score += 50;
      return { name, score, length: name.length };
    })
    .filter((item) => !needle || item.score >= 200)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.length !== b.length) return a.length - b.length;
      return a.name.localeCompare(b.name);
    })
    .slice(0, MENTION_DISPLAY_LIMIT)
    .map((item) => item.name);
}

export function splitNameHighlight(
  name: string,
  query: string
): Array<{ text: string; match: boolean }> {
  const needle = query.trim();
  if (!needle) return [{ text: name, match: false }];

  const lower = name.toLowerCase();
  const matchText = needle.toLowerCase();
  const parts: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;

  while (cursor < name.length) {
    const found = lower.indexOf(matchText, cursor);
    if (found === -1) {
      parts.push({ text: name.slice(cursor), match: false });
      break;
    }
    if (found > cursor) {
      parts.push({ text: name.slice(cursor, found), match: false });
    }
    parts.push({
      text: name.slice(found, found + matchText.length),
      match: true,
    });
    cursor = found + matchText.length;
  }

  return parts;
}

/**
 * The suggestion Enter takes: the first that holds what is typed. A list can
 * still show the names for a letter less, so its first row may not.
 */
export function suggestionForEnter(
  suggestions: string[],
  query: string
): string | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  return (
    suggestions.find((name) => name.toLowerCase().includes(needle)) ?? null
  );
}

export type QortalAvatarService = 'THUMBNAIL' | 'IMAGE';

export function qortalAvatarUrl(
  name: string,
  service: QortalAvatarService = 'THUMBNAIL',
  options: { async?: boolean } = {}
): string {
  const query = options.async === false ? '' : '?async=true';
  return `/arbitrary/${service}/${encodeURIComponent(name)}/qortal_avatar${query}`;
}

export function qortalAvatarViewerSources(name: string): string[] {
  return [
    qortalAvatarUrl(name, 'THUMBNAIL'),
    qortalAvatarUrl(name, 'THUMBNAIL', { async: false }),
    qortalAvatarUrl(name, 'IMAGE', { async: false }),
    qortalAvatarUrl(name, 'IMAGE'),
  ];
}

async function searchNames(
  query: string,
  prefix: boolean,
  limit: number
): Promise<string[]> {
  const response = await qortalRequest({
    action: 'SEARCH_NAMES',
    query,
    limit,
    offset: 0,
    prefix,
  });
  return parseNameSearchResults(response);
}

export async function fetchMentionNameSuggestions(
  query: string,
  followedNames: string[] = []
): Promise<string[]> {
  const trimmed = query.trim();
  const followedMatches = matchingFollowedNames(followedNames, trimmed);

  if (!trimmed) {
    return rankMentionSuggestions(followedMatches, '', followedNames);
  }

  const settled = await Promise.allSettled([
    searchNames(trimmed, true, MENTION_SEARCH_LIMIT_PREFIX),
    searchNames(trimmed, false, MENTION_SEARCH_LIMIT_CONTAINS),
  ]);

  const remoteNames = settled.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : []
  );

  return rankMentionSuggestions(
    [...followedMatches, ...remoteNames],
    trimmed,
    followedNames
  );
}
