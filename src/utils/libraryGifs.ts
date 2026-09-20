export const LIBRARY_GIF_PREFIX = 'gif-';
export const LIBRARY_GIF_SERVICE = 'IMAGE';
export const GIFS_APP_NAME = 'GIFs';
export const GIFS_APP_LINK = 'qortal://APP/GIFs/';
export const GIFS_MODERATION_ID = 'gifs_moderation';

const CATALOG_LIMIT = 100;
const CATALOG_TTL_MS = 5 * 60 * 1000;
const WORD_MAX = 20;
const JUNK_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'and',
  'or',
  'to',
  'in',
  'on',
  'at',
  'for',
  'with',
  'from',
  'by',
  'is',
  'it',
  'this',
  'that',
  'img',
  'image',
  'images',
  'gif',
  'gifs',
  'video',
  'pic',
  'picture',
  'photo',
  'download',
  'untitled',
  'screenshot',
  'screen',
  'shot',
  'file',
  'new',
  'copy',
  'final',
  'edited',
  'export',
  'sticker',
  'media',
  'www',
  'http',
  'https',
  'com',
  'net',
  'org',
  'src',
  'dsc',
  'dcim',
  'whatsapp',
  'telegram',
  'tenor',
  'giphy',
  'imgur',
]);

const GIF_EMBED_RE = /qortal:\/\/use-embed\/IMAGE\?[^\s<>"']+/gi;

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

export type LibraryGif = {
  description?: string;
  identifier: string;
  name: string;
  service: string;
};

export type PostLibraryGif = {
  identifier: string;
  libraryGif: true;
  mimeType: 'image/gif';
  name: string;
  service: 'IMAGE';
  timestamp: number;
  description?: string;
};

export type LibraryGifEmbed = {
  url: string;
  gif: LibraryGif;
};

type QdnSearchRow = {
  description?: string;
  filename?: string;
  identifier?: string;
  metadata?: { description?: string; title?: string };
  name?: string;
  service?: string;
  title?: string;
};

type GifModeration = {
  blockedNames: string[];
  hidden: { identifier?: string; name?: string }[];
};

let catalog: LibraryGif[] | null = null;
let catalogFetchedAt = 0;
let catalogPromise: Promise<LibraryGif[]> | null = null;

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function encodeQdnSeg(value: string): string {
  const raw = String(value ?? '');
  try {
    return encodeURIComponent(decodeURIComponent(raw));
  } catch {
    return encodeURIComponent(raw);
  }
}

export function libraryGifKey(gif: { identifier: string; name: string }): string {
  return `${gif.name}::${gif.identifier}`;
}

export function isLibraryGifIdentifier(identifier?: string): boolean {
  return String(identifier || '').startsWith(LIBRARY_GIF_PREFIX);
}

export function isLibraryGifImage(image?: {
  identifier?: string;
  libraryGif?: boolean;
  name?: string;
  service?: string;
}): boolean {
  return Boolean(
    image?.name &&
      (image.libraryGif === true ||
        (image.service === LIBRARY_GIF_SERVICE &&
          isLibraryGifIdentifier(image.identifier)))
  );
}

export function libraryGifResourceUrl(
  gif: { identifier: string; name: string },
  async = false
): string {
  const path = `/arbitrary/${LIBRARY_GIF_SERVICE}/${encodeQdnSeg(gif.name)}/${encodeQdnSeg(gif.identifier)}`;
  return `${path}${async ? '?async=true' : ''}`;
}

export function toPostLibraryGif(gif: LibraryGif): PostLibraryGif {
  return {
    identifier: gif.identifier,
    libraryGif: true,
    mimeType: 'image/gif',
    name: gif.name,
    service: LIBRARY_GIF_SERVICE,
    timestamp: Date.now(),
    ...(gif.description ? { description: gif.description } : {}),
  };
}

export function buildLibraryGifEmbed(
  gif: { identifier: string; name: string; timestamp?: number }
): string {
  const params = new URLSearchParams({
    name: gif.name,
    identifier: gif.identifier,
    service: LIBRARY_GIF_SERVICE,
    mimeType: 'image/gif',
    timestamp: String(gif.timestamp || Date.now()),
  });
  return `qortal://use-embed/IMAGE?${params.toString()}`;
}

export function parseLibraryGifEmbed(url: string): LibraryGif | null {
  const raw = stripTrailingPunctuation(String(url || '').trim());
  const match = raw.match(/^qortal:\/\/use-embed\/IMAGE\?(.+)$/i);
  if (!match) return null;
  const params = new URLSearchParams(match[1]);
  const name = (params.get('name') || '').trim();
  const identifier = (params.get('identifier') || '').trim();
  const service = (params.get('service') || LIBRARY_GIF_SERVICE).toUpperCase();
  if (!name || service !== LIBRARY_GIF_SERVICE || !isLibraryGifIdentifier(identifier)) {
    return null;
  }
  return {
    identifier,
    name,
    service: LIBRARY_GIF_SERVICE,
  };
}

export function findLibraryGifEmbeds(text: string): LibraryGifEmbed[] {
  const seen = new Set<string>();
  const found: LibraryGifEmbed[] = [];
  const matches = String(text || '').match(GIF_EMBED_RE) || [];
  for (const raw of matches) {
    const url = stripTrailingPunctuation(raw);
    const gif = parseLibraryGifEmbed(url);
    if (!gif) continue;
    const key = libraryGifKey(gif);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ url, gif });
  }
  return found;
}

export function isLibraryGifEmbedUrl(url: string): boolean {
  return parseLibraryGifEmbed(url) !== null;
}

function cleanWord(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, WORD_MAX);
}

function isUsefulWord(word: string): boolean {
  return Boolean(word) && word.length >= 2 && !/^\d+$/.test(word) && !JUNK_WORDS.has(word);
}

export function tagsOf(gif: { description?: string }): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  String(gif.description || '')
    .split(/[^a-zA-Z0-9]+/)
    .map(cleanWord)
    .filter(isUsefulWord)
    .forEach((word) => {
      if (seen.has(word)) return;
      seen.add(word);
      tags.push(word);
    });
  return tags;
}

export function filterLibraryGifs(
  gifs: LibraryGif[],
  query = '',
  tag = ''
): LibraryGif[] {
  const words = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const needle = String(tag || '').toLowerCase();
  return gifs.filter((gif) => {
    const tags = tagsOf(gif);
    if (needle && !tags.includes(needle)) return false;
    if (!words.length) return true;
    const hay = `${gif.description || ''} ${gif.name} ${tags.join(' ')}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

export function gifTagCounts(
  gifs: LibraryGif[],
  limit = 16
): { count: number; tag: string }[] {
  const counts = new Map<string, number>();
  gifs.forEach((gif) => {
    tagsOf(gif).forEach((tag) => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    });
  });
  return [...counts.entries()]
    .map(([tag, count]) => ({ count, tag }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, limit);
}

function descriptionOf(row: QdnSearchRow): string {
  return (
    row?.metadata?.description ||
    row?.description ||
    row?.metadata?.title ||
    row?.title ||
    row?.filename ||
    ''
  );
}

function mapSearchRows(rows: unknown): LibraryGif[] {
  return (Array.isArray(rows) ? rows : [])
    .filter(
      (row: QdnSearchRow) =>
        Boolean(row?.name) && isLibraryGifIdentifier(String(row.identifier || ''))
    )
    .map((row: QdnSearchRow) => ({
      description: descriptionOf(row),
      identifier: String(row.identifier),
      name: String(row.name),
      service: row.service || LIBRARY_GIF_SERVICE,
    }));
}

function isModerated(gif: LibraryGif, moderation: GifModeration): boolean {
  const name = gif.name.toLowerCase();
  if (moderation.blockedNames.some((item) => String(item).toLowerCase() === name)) {
    return true;
  }
  return moderation.hidden.some(
    (row) => row?.name === gif.name && row?.identifier === gif.identifier
  );
}

async function loadGifModeration(): Promise<GifModeration> {
  try {
    if (typeof qortalRequest === 'function') {
      const data = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        service: 'DOCUMENT',
        name: GIFS_APP_NAME,
        identifier: GIFS_MODERATION_ID,
      });
      if (data && typeof data === 'object') {
        const row = data as GifModeration;
        return {
          blockedNames: Array.isArray(row.blockedNames) ? row.blockedNames : [],
          hidden: Array.isArray(row.hidden) ? row.hidden : [],
        };
      }
    }
  } catch {
    /* fall through to HTTP */
  }

  try {
    const response = await fetch(
      `/arbitrary/DOCUMENT/${encodeQdnSeg(GIFS_APP_NAME)}/${encodeQdnSeg(GIFS_MODERATION_ID)}`
    );
    if (!response.ok) return { blockedNames: [], hidden: [] };
    const data = await response.json();
    return {
      blockedNames: Array.isArray(data?.blockedNames) ? data.blockedNames : [],
      hidden: Array.isArray(data?.hidden) ? data.hidden : [],
    };
  } catch {
    return { blockedNames: [], hidden: [] };
  }
}

async function searchGifCatalog(): Promise<unknown> {
  if (typeof qortalRequest === 'function') {
    return qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: LIBRARY_GIF_SERVICE,
      identifier: LIBRARY_GIF_PREFIX,
      prefix: true,
      mode: 'ALL',
      includeMetadata: true,
      limit: CATALOG_LIMIT,
      reverse: true,
      excludeBlocked: true,
    });
  }

  const params = new URLSearchParams({
    excludeblocked: 'true',
    identifier: LIBRARY_GIF_PREFIX,
    includemetadata: 'true',
    limit: String(CATALOG_LIMIT),
    mode: 'ALL',
    prefix: 'true',
    reverse: 'true',
    service: LIBRARY_GIF_SERVICE,
  });
  const response = await fetch(`/arbitrary/resources/search?${params}`);
  if (!response.ok) throw new Error('Could not load GIFs');
  return response.json();
}

async function fetchLibraryGifCatalog(): Promise<LibraryGif[]> {
  const [rows, moderation] = await Promise.all([
    searchGifCatalog(),
    loadGifModeration(),
  ]);
  return mapSearchRows(rows).filter((gif) => !isModerated(gif, moderation));
}

export function resetLibraryGifCatalog() {
  catalog = null;
  catalogFetchedAt = 0;
  catalogPromise = null;
}

export function getLibraryGifCatalog(force = false): Promise<LibraryGif[]> {
  if (!force && catalog && Date.now() - catalogFetchedAt < CATALOG_TTL_MS) {
    return Promise.resolve(catalog);
  }
  if (!force && catalogPromise) return catalogPromise;
  catalogPromise = fetchLibraryGifCatalog()
    .then((rows) => {
      catalog = rows;
      catalogFetchedAt = Date.now();
      return rows;
    })
    .finally(() => {
      catalogPromise = null;
    });
  return catalogPromise;
}

export function normalizePostLibraryGif(value: unknown): PostLibraryGif | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const name = String(row.name || '').trim();
  const identifier = String(row.identifier || '').trim();
  if (!name || !isLibraryGifIdentifier(identifier)) return null;
  return {
    identifier,
    libraryGif: true,
    mimeType: 'image/gif',
    name,
    service: LIBRARY_GIF_SERVICE,
    timestamp: typeof row.timestamp === 'number' ? row.timestamp : Date.now(),
    ...(typeof row.description === 'string' && row.description
      ? { description: row.description }
      : {}),
  };
}

export function collectPostLibraryGifs(...sources: unknown[]): PostLibraryGif[] {
  const seen = new Set<string>();
  const gifs: PostLibraryGif[] = [];
  for (const source of sources) {
    const list = Array.isArray(source) ? source : [];
    for (const item of list) {
      const gif = normalizePostLibraryGif(item);
      if (!gif) continue;
      const key = libraryGifKey(gif);
      if (seen.has(key)) continue;
      seen.add(key);
      gifs.push(gif);
    }
  }
  return gifs;
}

export function collectLibraryGifsFromMedia(
  media?: Array<{ type?: string; libraryGif?: unknown }> | null
): PostLibraryGif[] {
  return collectPostLibraryGifs(
    (media || [])
      .filter((item) => item?.type === 'gif')
      .map((item) => item.libraryGif)
  );
}

export function createLibraryGifAttachment(gif: LibraryGif) {
  return {
    type: 'gif' as const,
    file: new File([], `${gif.identifier}.gif`, { type: 'image/gif' }),
    preview: libraryGifResourceUrl(gif),
    libraryGif: toPostLibraryGif(gif),
    sourceUrl: buildLibraryGifEmbed(gif),
  };
}

export function gifsFromPostSources(options: {
  gifs?: unknown;
  text?: string;
} = {}): PostLibraryGif[] {
  const fromField = collectPostLibraryGifs(options.gifs);
  const fromText = findLibraryGifEmbeds(options.text || '').map(({ gif, url }) => {
    const parsed = parseLibraryGifEmbed(url);
    return toPostLibraryGif(parsed || gif);
  });
  return collectPostLibraryGifs(fromField, fromText);
}
