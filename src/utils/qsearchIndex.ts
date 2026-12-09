import { hashWordWithoutPublicSalt } from 'qapp-core';
import { TORQ_APP_NAME } from './quitterCompat';
import {
  extractHashtagsFromText,
  getResourceDescription,
} from './hashtagTrends';

/**
 * Entries that let Q-Search find Torq and its hashtag pages.
 *
 * Q-Search looks words up in Core's index: small JSON files whose
 * identifiers start with `idx-`, each a list of `{t, n, c, l}` (word, name,
 * category, qortal:// link). Every node reads them into memory about every
 * ten minutes, and `/arbitrary/indices?terms=` ranks the links: the first
 * word in a file counts most, and each publisher has one vote. For each hit
 * Q-Search shows the title and description of a METADATA resource that the
 * link's name (`n`) published.
 *
 * The format and identifiers are qapp-core's index dialog's, which Q-Tube
 * uses, so Q-Search reads these like any other entry. The Torq name
 * publishes them from Settings; nobody else's Torq does anything.
 */

/** qapp-core's IndexCategory.PUBLIC_PAGE_OTHER. */
export const QSEARCH_CATEGORY_PAGE = 5;
/** What Q-Search's own dialog allows. */
export const QSEARCH_TITLE_MAX = 50;
export const QSEARCH_DESCRIPTION_MAX = 120;
/**
 * Raw JSON up to this size rides inside the transaction (Core's
 * MAX_DATA_SIZE is 256 bytes after AES). Bigger files work too, but every
 * node then has to fetch them from QDN.
 */
export const QSEARCH_ON_CHAIN_MAX_BYTES = 239;
/**
 * Each entry is two publishes, and Core holds at most 25 unconfirmed
 * transactions per account, so one approval sends at most this many.
 */
export const QSEARCH_ENTRIES_PER_BATCH = 10;
/** Kept the same, so publishing an entry again replaces it. */
const INDEX_SUFFIX = 'torq';

export const TORQ_APP_LINK = `qortal://APP/${TORQ_APP_NAME}`;

export const TORQ_APP_ENTRY_DEFAULTS = {
  terms: ['torq', 'social', 'quitter', 'posts'],
  title: 'Torq',
  description:
    'Social posts on Qortal: follow people, reply, like, share Revs and explore hashtags.',
};

export interface QSearchIndexRow {
  t: string;
  n: string;
  c: number;
  l: string;
}

export interface QSearchEntry {
  link: string;
  indexIdentifier: string;
  rows: QSearchIndexRow[];
  metadataIdentifier: string;
  metadata: { title: string; description: string };
}

export interface QSearchEntryInput {
  link: string;
  terms: string[];
  title: string;
  description: string;
}

/** A word as Q-Search reads a query: single spaces, trimmed, lower case. */
export function normalizeQSearchTerm(term: string): string {
  return term
    .replace(/\s{2,}/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

function normalizeTag(tag: string): string {
  return normalizeQSearchTerm(tag).replace(/^#+/, '');
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Hub adds its own `?theme=…` to a link's path, so a hashtag goes in the
 * path; the `hashtag/:tag` route opens its page.
 */
export function torqHashtagLink(tag: string): string {
  return `${TORQ_APP_LINK}/hashtag/${encodeURIComponent(normalizeTag(tag))}`;
}

export function hashtagEntryInput(tag: string): QSearchEntryInput {
  const clean = normalizeTag(tag);
  return {
    link: torqHashtagLink(clean),
    terms: [clean],
    title: `#${clean} on Torq`,
    description: `Posts tagged #${clean} on Torq, newest first.`,
  };
}

export async function buildQSearchEntry(
  input: QSearchEntryInput,
  name: string = TORQ_APP_NAME
): Promise<QSearchEntry> {
  const terms = [
    ...new Set(input.terms.map(normalizeQSearchTerm).filter(Boolean)),
  ];
  const [root, link, metadataIdentifier] = await Promise.all([
    hashWordWithoutPublicSalt(TORQ_APP_NAME, 20),
    hashWordWithoutPublicSalt(input.link, 20),
    hashWordWithoutPublicSalt(name + input.link, 20),
  ]);
  return {
    link: input.link,
    indexIdentifier: `idx-${root}-${link}-${INDEX_SUFFIX}`,
    rows: terms.map((t) => ({
      t,
      n: name,
      c: QSEARCH_CATEGORY_PAGE,
      l: input.link,
    })),
    metadataIdentifier,
    metadata: {
      title: clip(input.title, QSEARCH_TITLE_MAX),
      description: clip(input.description, QSEARCH_DESCRIPTION_MAX),
    },
  };
}

/** Where the Torq name's own index files start: `/arbitrary/indices/{name}/{this}`. */
export async function torqIndexPrefix(): Promise<string> {
  return `idx-${await hashWordWithoutPublicSalt(TORQ_APP_NAME, 20)}-`;
}

export function indexBytes(entry: QSearchEntry): number {
  return new TextEncoder().encode(JSON.stringify(entry.rows)).length;
}

function jsonToBase64(value: unknown): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(JSON.stringify(value))) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** The entry's two publishes: its index file and its title and description. */
export function qsearchResources(
  entry: QSearchEntry,
  name: string = TORQ_APP_NAME
) {
  return [
    {
      name,
      service: 'JSON' as const,
      identifier: entry.indexIdentifier,
      data64: jsonToBase64(entry.rows),
    },
    {
      name,
      service: 'METADATA' as const,
      identifier: entry.metadataIdentifier,
      data64: jsonToBase64(entry.metadata),
    },
  ];
}

export interface HashtagCandidate {
  tag: string;
  posts: number;
  people: number;
  /** When it was last used (ms), from the newest post's creation. */
  lastUsed: number;
}

/**
 * Hashtags more than one person uses, most people first. One person's
 * posts aren't much of a topic, however many there are.
 */
export function rankHashtagCandidates(
  resources: unknown[]
): HashtagCandidate[] {
  const byTag = new Map<
    string,
    { posts: number; names: Set<string>; lastUsed: number }
  >();
  for (const resource of resources) {
    const item = resource as { name?: unknown; created?: unknown } | null;
    const name = typeof item?.name === 'string' ? item.name : '';
    if (!name) continue;
    const created = Number(item?.created) || 0;
    for (const topic of extractHashtagsFromText(
      getResourceDescription(resource)
    )) {
      const tag = topic.replace(/^#/, '');
      const known = byTag.get(tag) ?? {
        posts: 0,
        names: new Set<string>(),
        lastUsed: 0,
      };
      known.posts += 1;
      known.names.add(name);
      known.lastUsed = Math.max(known.lastUsed, created);
      byTag.set(tag, known);
    }
  }
  return [...byTag]
    .map(([tag, { posts, names, lastUsed }]) => ({
      tag,
      posts,
      people: names.size,
      lastUsed,
    }))
    .filter((candidate) => candidate.people >= 2)
    .sort(
      (a, b) =>
        b.people - a.people ||
        b.posts - a.posts ||
        b.lastUsed - a.lastUsed ||
        a.tag.localeCompare(b.tag)
    );
}

/** Ticked to start with: at least three people, in at least three posts. */
export function isSuggestedHashtag(candidate: HashtagCandidate): boolean {
  return candidate.people >= 3 && candidate.posts >= 3;
}
