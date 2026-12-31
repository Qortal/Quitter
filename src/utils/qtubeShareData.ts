import { mapPool } from './mapPool';
import { fetchPublishJson, type FetchedPublish } from './fetchPublishJson';
import { cachedFetchPublish } from './qdnMemoryCache';
import { readQdnJson } from './qtubeLinks';
import {
  ownerAddress,
  superLikePayment,
  superLikeRowSignature,
} from './qtubeStats';
import { subscreenHash } from './subscreenHash';
import { FOR, FOR_SUPER_LIKE } from '../constants/qdn';
import { categories, subCategories } from '../constants/Categories';
import { titleRatingIdentifier } from './qtubeShareLinks';

/**
 * What the Q-Tube cards read from QDN, each kept a while so a feed full of
 * the same links asks once. A resource that is gone (deleted, a tombstone,
 * or not on the node) loads as `missing`; one the node couldn't answer for
 * as `error`.
 */

export type Loaded<T> =
  | { status: 'ok'; data: T }
  | { status: 'missing' }
  | { status: 'error' };

const KEEP_MS = 5 * 60 * 1000;
const MISS_KEEP_MS = 20 * 1000;
const MAX_KEPT = 400;

type Entry<T> = { at: number; keep: number; value: Promise<T> };

function cached<T>(
  store: Map<string, Entry<T>>,
  key: string,
  load: () => Promise<T>,
  keepFor: (value: T) => number = () => KEEP_MS
): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < hit.keep) return hit.value;
  const value = load();
  const entry: Entry<T> = { at: Date.now(), keep: KEEP_MS, value };
  store.delete(key);
  store.set(key, entry);
  if (store.size > MAX_KEPT) {
    const oldest = store.keys().next();
    if (!oldest.done) store.delete(oldest.value);
  }
  value.then(
    (result) => {
      entry.keep = keepFor(result);
    },
    () => store.delete(key)
  );
  return value;
}

const keepLoaded = (value: Loaded<unknown>) =>
  value.status === 'ok' ? KEEP_MS : MISS_KEEP_MS;

/** A body that says it was removed: "D", its base64, or a deleted flag. */
export function isTombstoneBody(value: unknown): boolean {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === 'D' || trimmed === 'RA==';
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as { deleted?: unknown; cleared?: unknown };
    return record.deleted === true || record.cleared === true;
  }
  return false;
}

/** A QDN resource read as JSON. */
export async function loadQdnJson(
  service: string,
  name: string,
  identifier: string
): Promise<Loaded<Record<string, unknown>>> {
  let fetched: FetchedPublish;
  try {
    fetched = await cachedFetchPublish(fetchPublishJson, {
      service,
      name,
      identifier,
    });
  } catch {
    return { status: 'error' };
  }
  if (fetched.hasResource === false) return { status: 'missing' };
  if (!fetched.resource) return { status: 'error' };
  const raw = fetched.resource.data;
  if (isTombstoneBody(raw)) return { status: 'missing' };
  const data = readQdnJson(raw);
  if (!data || isTombstoneBody(data)) return { status: 'missing' };
  return { status: 'ok', data };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function positive(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/** HTML from QDN as plain text: tags out, entities read, never rendered. */
export function plainText(html: string): string {
  if (!html) return '';
  const withBreaks = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n');
  let decoded: string;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
    decoded = doc.body.textContent || '';
  } else {
    decoded = withBreaks
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  return decoded
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The plain description of a Q-Tube document: its text, else its HTML as text. */
export function descriptionOf(data: Record<string, unknown>): string {
  const plain = text(data.fullDescription) || text(data.description);
  const html = text(data.htmlDescription);
  // Q-Tube cuts `description` short; the HTML holds all of it.
  if (html && (!plain || plainText(html).length > plain.length)) {
    return plainText(html);
  }
  return plainText(plain);
}

/** A picture from QDN that Torq can show: a data URL, or a QDN path. */
function picture(value: unknown): string | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  if (/^data:image\//i.test(raw)) return raw;
  if (/^\/arbitrary\//.test(raw)) return raw;
  return undefined;
}

export function categoryName(category?: number): string {
  return categories.find((item) => item.id === category)?.name || '';
}

export function genreName(category?: number, subcategory?: number): string {
  if (!category || !subcategory) return '';
  const list = (
    subCategories as Record<number, { id: number; name: string }[]>
  )[category];
  return list?.find((item) => item.id === subcategory)?.name || '';
}

export interface QTubeVideoDoc {
  title: string;
  description: string;
  poster?: string;
  category?: number;
  subcategory?: number;
  /** Seconds. */
  duration?: number;
  /** Lines of the picture, such as 1080. */
  quality?: number;
  year?: number;
  videoReference?: { name: string; service: string; identifier: string };
  filename?: string;
}

function videoReferenceOf(
  value: unknown
): QTubeVideoDoc['videoReference'] | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const ref = value as {
    name?: unknown;
    service?: unknown;
    identifier?: unknown;
  };
  const name = text(ref.name);
  const identifier = text(ref.identifier);
  if (!name || !identifier) return undefined;
  return { name, identifier, service: text(ref.service) || 'VIDEO' };
}

export function readQTubeVideoDoc(
  data: Record<string, unknown>
): QTubeVideoDoc | null {
  const videoReference = videoReferenceOf(data.videoReference);
  const title = text(data.title) || text(data.filename);
  if (!title && !videoReference) return null;
  const duration = positive(data.duration);
  return {
    title: title || 'Q-Tube video',
    description: descriptionOf(data),
    poster: picture(data.videoImage),
    category: positive(data.category),
    subcategory: positive(data.subcategory),
    duration: duration && duration > 100_000 ? duration / 1000 : duration,
    quality: positive(data.quality),
    year: positive(data.year),
    videoReference,
    filename: text(data.filename) || undefined,
  };
}

const videoDocs = new Map<string, Entry<Loaded<QTubeVideoDoc>>>();

/** A Q-Tube video's metadata document. */
export function loadQTubeVideoDoc(
  name: string,
  identifier: string
): Promise<Loaded<QTubeVideoDoc>> {
  return cached(
    videoDocs,
    `${name.toLowerCase()}\u0000${identifier}`,
    async () => {
      const loaded = await loadQdnJson('DOCUMENT', name, identifier);
      if (loaded.status !== 'ok') return loaded;
      const doc = readQTubeVideoDoc(loaded.data);
      return doc ? { status: 'ok', data: doc } : { status: 'missing' };
    },
    keepLoaded
  );
}

export interface QTubeSong {
  name: string;
  service: string;
  identifier: string;
  title: string;
  artist: string;
  /** Its picture, which may not be there. */
  cover?: string;
}

const SONG_SERVICES = ['AUDIO', 'FILE'];

const thumbnailPath = (service: string, name: string, identifier: string) =>
  `/arbitrary/${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;

/** The songs of a playlist: other people's text, so checked field by field. */
function readSongs(value: unknown): QTubeSong[] {
  return (Array.isArray(value) ? value : []).flatMap((item): QTubeSong[] => {
    if (!item || typeof item !== 'object') return [];
    const song = item as Record<string, unknown>;
    const name = text(song.name);
    const identifier = text(song.identifier);
    const service = text(song.service).toUpperCase();
    if (!name || !identifier || !SONG_SERVICES.includes(service)) return [];
    const made = (song.cover ?? {}) as Record<string, unknown>;
    const madeName = text(made.name);
    const madeId = text(made.identifier);
    const madeService = text(made.service).toUpperCase();
    // Ear-Bump and Q-Music publish a song's picture under the song's own id.
    const cover =
      service === 'AUDIO' && song.source !== 'qshare'
        ? thumbnailPath('THUMBNAIL', name, identifier)
        : madeName && madeId && ['THUMBNAIL', 'FILE'].includes(madeService)
          ? thumbnailPath(madeService, madeName, madeId)
          : undefined;
    return [
      {
        name,
        service,
        identifier,
        title: text(song.title) || 'Song',
        artist: text(song.artist),
        ...(cover ? { cover } : {}),
      },
    ];
  });
}

/** "12 songs · 3 videos", without the one it has none of. */
export function playlistCount(
  playlist: Pick<QTubePlaylistDoc, 'videos' | 'songs'>
): string {
  const count = (value: number, one: string) =>
    value ? `${value} ${value === 1 ? one : `${one}s`}` : '';
  return [
    count(playlist.songs.length, 'song'),
    count(playlist.videos.length, 'video'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface QTubePlaylistDoc {
  title: string;
  description: string;
  image?: string;
  videos: Array<{ name: string; service: string; identifier: string }>;
  /** Songs the new Q-Tube keeps beside the videos; older ones have none. */
  songs: QTubeSong[];
  category?: number;
  subcategory?: number;
}

export function readQTubePlaylist(
  data: Record<string, unknown>
): QTubePlaylistDoc | null {
  const videos = (Array.isArray(data.videos) ? data.videos : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const video = item as {
        name?: unknown;
        service?: unknown;
        identifier?: unknown;
      };
      const name = text(video.name);
      const identifier = text(video.identifier);
      return name && identifier
        ? { name, identifier, service: text(video.service) || 'DOCUMENT' }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
  const songs = readSongs(data.songs);
  const title = text(data.title);
  if (!title && videos.length === 0 && songs.length === 0) return null;
  return {
    title: title || 'Playlist',
    description: descriptionOf(data),
    image: picture(data.image),
    videos,
    songs,
    category: positive(data.category),
    subcategory: positive(data.subcategory),
  };
}

const playlists = new Map<string, Entry<Loaded<QTubePlaylistDoc>>>();

/** A Q-Tube PLAYLIST resource: a series, a collection or a playlist. */
export function loadQTubePlaylist(
  name: string,
  identifier: string
): Promise<Loaded<QTubePlaylistDoc>> {
  return cached(
    playlists,
    `${name.toLowerCase()}\u0000${identifier}`,
    async () => {
      const loaded = await loadQdnJson('PLAYLIST', name, identifier);
      if (loaded.status !== 'ok') return loaded;
      const playlist = readQTubePlaylist(loaded.data);
      return playlist
        ? { status: 'ok', data: playlist }
        : { status: 'missing' };
    },
    keepLoaded
  );
}

/** A playlist video's own document: the metadata one for a VIDEO entry. */
export function playlistVideoDoc(video: {
  name: string;
  service: string;
  identifier: string;
}): Promise<Loaded<QTubeVideoDoc>> {
  const identifier =
    video.service.toUpperCase() === 'VIDEO' &&
    !video.identifier.endsWith('_metadata')
      ? `${video.identifier}_metadata`
      : video.identifier;
  return loadQTubeVideoDoc(video.name, identifier);
}

/* Search ------------------------------------------------------------------ */

export type SearchRow = {
  name?: string;
  identifier?: string;
  service?: string;
  created?: number;
  updated?: number;
  size?: number;
  metadata?: { title?: string; description?: string } | null;
};

async function search(params: Record<string, string>): Promise<SearchRow[]> {
  const query = new URLSearchParams({ excludeblocked: 'true', ...params });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) throw new Error('Search failed');
  const data = await response.json();
  return Array.isArray(data) ? (data as SearchRow[]) : [];
}

const rowTime = (row: SearchRow) => Number(row.updated ?? row.created) || 0;
const sameName = (a: string | undefined, b: string) =>
  (a || '').trim().toLowerCase() === b.trim().toLowerCase();

const writtenNames = new Map<string, Entry<string>>();

/**
 * A name as it was registered: Torq Standard subjects keep names in lower
 * case. The name as given when the node doesn't know it.
 */
export function writtenName(name: string): Promise<string> {
  const trimmed = name.trim();
  return cached(writtenNames, trimmed.toLowerCase(), async () => {
    try {
      const response = await fetch(`/names/${encodeURIComponent(trimmed)}`);
      if (!response.ok) return trimmed;
      const data = (await response.json()) as { name?: unknown };
      return typeof data.name === 'string' && sameName(data.name, trimmed)
        ? data.name
        : trimmed;
    } catch {
      return trimmed;
    }
  });
}

/* Ratings ----------------------------------------------------------------- */

/** Subscreen counts a rating this small as withdrawn. */
const TOMBSTONE_MAX_BYTES = 32;

export interface TitleRating {
  average: number;
  count: number;
}

/** The trailing `score:N[ cleared]` Subscreen writes after the title. */
function ratingTail(description: string): string {
  const at = description.lastIndexOf(' score:');
  return at >= 0 ? description.slice(at + 1) : description;
}

/**
 * A rating row as Subscreen reads it: its score, `cleared` when withdrawn
 * (a tombstone, `cleared`, or score 0), or undefined when only its body says.
 */
export function ratingFromRow(row: SearchRow): number | 'cleared' | undefined {
  const size = Number(row.size) || 0;
  if (size > 0 && size <= TOMBSTONE_MAX_BYTES) return 'cleared';
  const tail = ratingTail(row.metadata?.description || '');
  if (/^score:0(?![\d.])|\bcleared\s*$/i.test(tail)) return 'cleared';
  const match = tail.match(/^score:(\d+(?:\.\d+)?)/i);
  const score = match ? Number(match[1]) : NaN;
  return score >= 1 && score <= 10 ? score : undefined;
}

export function ratingFromBody(body: unknown): number | 'cleared' | undefined {
  if (isTombstoneBody(body)) return 'cleared';
  const data = readQdnJson(body);
  if (!data) return undefined;
  if (isTombstoneBody(data)) return 'cleared';
  const score = Number(data.score);
  if (data.score !== undefined && score === 0) return 'cleared';
  return score >= 1 && score <= 10 ? score : undefined;
}

/** One score per name, its newest; withdrawn ones left out. */
export function newestRatingRows(
  rows: SearchRow[],
  identifier: string
): SearchRow[] {
  const newest = new Map<string, SearchRow>();
  for (const row of rows) {
    if (row.identifier !== identifier || !row.name) continue;
    const key = row.name.trim().toLowerCase();
    const current = newest.get(key);
    if (!current || rowTime(row) > rowTime(current)) newest.set(key, row);
  }
  return [...newest.values()];
}

export function summarizeRatings(scores: number[]): TitleRating {
  const count = scores.length;
  return {
    count,
    average: count ? scores.reduce((sum, score) => sum + score, 0) / count : 0,
  };
}

const ratings = new Map<string, Entry<TitleRating>>();

/**
 * Subscreen's rating of a title: DOCUMENT `subscreen_rating_{hash}`, one per
 * person under any name, the newest per name, 1 to 10.
 */
export function loadTitleRating(ref: {
  service: string;
  name: string;
  identifier: string;
}): Promise<TitleRating> {
  const identifier = titleRatingIdentifier(ref);
  return cached(ratings, identifier, async () => {
    const rows = await search({
      service: 'DOCUMENT',
      identifier,
      prefix: 'true',
      mode: 'ALL',
      includemetadata: 'true',
      limit: '500',
      reverse: 'true',
    }).catch(() => [] as SearchRow[]);
    const scores: number[] = [];
    const needBody: SearchRow[] = [];
    for (const row of newestRatingRows(rows, identifier)) {
      const score = ratingFromRow(row);
      if (score === 'cleared') continue;
      if (typeof score === 'number') scores.push(score);
      else needBody.push(row);
    }
    const fromBodies = await mapPool(needBody, 5, async (row) => {
      const loaded = await loadQdnJson(
        'DOCUMENT',
        row.name as string,
        identifier
      );
      return loaded.status === 'ok' ? ratingFromBody(loaded.data) : undefined;
    });
    for (const score of fromBodies) {
      if (typeof score === 'number') scores.push(score);
    }
    return summarizeRatings(scores);
  });
}

/* Channels ---------------------------------------------------------------- */

/** Below this, a video or playlist document holds nothing: it was removed. */
const EMPTY_MAX_BYTES = 64;

export interface ChannelInfo {
  /** The registered name, as written. */
  name: string;
  /** When the name was registered, in ms. */
  registered?: number;
  /** The channel description as plain text; '' when none or removed. */
  description: string;
}

const channelInfos = new Map<string, Entry<Loaded<ChannelInfo>>>();

/** A channel's name record and its description. */
export function loadChannelInfo(name: string): Promise<Loaded<ChannelInfo>> {
  return cached(
    channelInfos,
    name.toLowerCase(),
    async () => {
      let registered: number | undefined;
      let written = name;
      try {
        const response = await fetch(`/names/${encodeURIComponent(name)}`);
        if (response.status === 404) return { status: 'missing' } as const;
        if (response.ok) {
          const data = (await response.json()) as {
            name?: unknown;
            registered?: unknown;
          };
          registered = positive(data.registered);
          if (typeof data.name === 'string' && sameName(data.name, name)) {
            written = data.name;
          }
        }
      } catch {
        // The card still shows the name.
      }
      const loaded = await loadQdnJson(
        'DOCUMENT',
        name,
        'qtube_channel_description'
      );
      const description =
        loaded.status === 'ok' ? descriptionOf(loaded.data) : '';
      return {
        status: 'ok' as const,
        data: { name: written, registered, description },
      };
    },
    keepLoaded
  );
}

export interface ChannelItems {
  count: number;
  /** The newest, at most three. */
  newest: Array<{ name: string; identifier: string; created: number }>;
}

const channelLists = new Map<string, Entry<ChannelItems>>();

function channelList(
  name: string,
  service: 'DOCUMENT' | 'PLAYLIST',
  prefix: string,
  keep: (identifier: string) => boolean
): Promise<ChannelItems> {
  return cached(
    channelLists,
    `${service}\u0000${name.toLowerCase()}`,
    async () => {
      const rows = await search({
        service,
        identifier: prefix,
        prefix: 'true',
        name,
        exactmatchnames: 'true',
        mode: 'ALL',
        limit: '0',
        reverse: 'true',
      });
      const items = rows
        .filter(
          (row) =>
            sameName(row.name, name) &&
            typeof row.identifier === 'string' &&
            row.identifier.startsWith(prefix) &&
            keep(row.identifier) &&
            Number(row.size) > EMPTY_MAX_BYTES
        )
        .sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0));
      return {
        count: items.length,
        newest: items.slice(0, 3).map((row) => ({
          name: row.name as string,
          identifier: row.identifier as string,
          created: Number(row.created) || 0,
        })),
      };
    }
  );
}

/** A channel's videos: its `qtube_vid_…_metadata` documents. */
export function loadChannelVideos(name: string): Promise<ChannelItems> {
  return channelList(name, 'DOCUMENT', 'qtube_vid_', (identifier) =>
    identifier.endsWith('_metadata')
  );
}

/** A channel's playlists: its `qtube_playlist_` PLAYLIST resources. */
export function loadChannelPlaylists(name: string): Promise<ChannelItems> {
  return channelList(name, 'PLAYLIST', 'qtube_playlist_', () => true);
}

export interface ChannelSuperLikes {
  count: number;
  qort: number;
}

const channelSuperLikes = new Map<string, Entry<ChannelSuperLikes>>();

/** The search for every SuperLike sent to a channel. */
export function channelSuperLikeSearch(name: string): Record<string, string> {
  // No prefix=true: with it, Core reads the description as "starts with"
  // too, and nothing is found.
  return {
    service: 'BLOG_COMMENT',
    identifier: 'qtube_superlike_',
    description: `${FOR}:${name}_${FOR_SUPER_LIKE}`,
    mode: 'ALL',
    includemetadata: 'true',
    limit: '0',
    reverse: 'true',
  };
}

/** Every SuperLike a channel was sent, each payment checked as on a video card. */
export function loadChannelSuperLikes(
  name: string
): Promise<ChannelSuperLikes> {
  return cached(channelSuperLikes, name.toLowerCase(), async () => {
    const rows = (await search(channelSuperLikeSearch(name))).filter(
      (row) =>
        typeof row.identifier === 'string' &&
        row.identifier.startsWith('qtube_superlike_')
    );
    if (!rows.length) return { count: 0, qort: 0 };
    const signatures = await mapPool(rows, 6, superLikeRowSignature);
    const seen = new Set<string>();
    const checks: Array<{ signature: string; created?: number }> = [];
    rows.forEach((row, index) => {
      const signature = signatures[index];
      if (!signature || seen.has(signature)) return;
      seen.add(signature);
      checks.push({ signature, created: row.created });
    });
    const recipient = await ownerAddress(name);
    const amounts = await mapPool(checks, 6, (check) =>
      superLikePayment(check.signature, recipient, check.created)
    );
    let count = 0;
    let qort = 0;
    for (const amount of amounts) {
      if (amount == null) continue;
      count += 1;
      qort += amount;
    }
    return { count, qort };
  });
}

/* People ------------------------------------------------------------------ */

/** How Subscreen compares names: case, outer and repeated spaces aside. */
export function normalizePersonName(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** A person's profile page: `subscreen_person_profile_{hash of the name}`. */
export function personProfileIdentifier(name: string): string {
  return `subscreen_person_profile_${subscreenHash(normalizePersonName(name))}`;
}

export interface PersonInfo {
  displayName: string;
  bio: string;
  /** A Qortal name whose avatar is the person's photo. */
  avatarName?: string;
  /** A photo the person's document gives. */
  photo?: string;
}

/** The registered name, when a Qortal name is the same as this one. */
async function registeredName(name: string): Promise<string | undefined> {
  try {
    const response = await fetch(`/names/${encodeURIComponent(name.trim())}`);
    if (!response.ok) return undefined;
    const data = (await response.json()) as { name?: unknown };
    return typeof data.name === 'string' &&
      normalizePersonName(data.name) === normalizePersonName(name)
      ? data.name
      : undefined;
  } catch {
    return undefined;
  }
}

function personFromBody(data: Record<string, unknown>) {
  return {
    displayName: text(data.displayName).slice(0, 80),
    bio: plainText(text(data.bio)).slice(0, 2000),
    photo: picture(data.photo),
  };
}

const people = new Map<string, Entry<Loaded<PersonInfo>>>();

/** A person from /people/{name}: their profile page, and their photo. */
export function loadPersonByName(name: string): Promise<Loaded<PersonInfo>> {
  return cached(
    people,
    `people\u0000${normalizePersonName(name)}`,
    async () => {
      const identifier = personProfileIdentifier(name);
      const [avatarName, rows] = await Promise.all([
        registeredName(name),
        search({
          service: 'DOCUMENT',
          identifier,
          prefix: 'true',
          mode: 'ALL',
          includemetadata: 'true',
          limit: '50',
          reverse: 'true',
        }).catch(() => [] as SearchRow[]),
      ]);
      const pages = rows
        .filter(
          (row) =>
            row.identifier === identifier &&
            Boolean(row.name) &&
            !(Number(row.size) > 0 && Number(row.size) <= TOMBSTONE_MAX_BYTES)
        )
        .sort((a, b) => rowTime(b) - rowTime(a));
      // Their own page first, when the person has a Qortal name.
      const own = pages.find(
        (row) =>
          normalizePersonName(row.name || '') === normalizePersonName(name)
      );
      const ordered = own
        ? [own, ...pages.filter((row) => row !== own)]
        : pages;
      let bio = '';
      let displayName = '';
      for (const row of ordered.slice(0, 3)) {
        const loaded = await loadQdnJson(
          'DOCUMENT',
          row.name as string,
          identifier
        );
        if (loaded.status !== 'ok') continue;
        const person = personFromBody(loaded.data);
        bio = person.bio;
        displayName = person.displayName;
        break;
      }
      return {
        status: 'ok' as const,
        data: {
          displayName: displayName || name.trim().replace(/\s+/g, ' '),
          bio,
          ...(avatarName ? { avatarName } : {}),
        },
      };
    },
    keepLoaded
  );
}

/** A person from an older /person/{publisher}/{identifier} link. */
export function loadPersonDoc(
  publisher: string,
  identifier: string
): Promise<Loaded<PersonInfo>> {
  return cached(
    people,
    `doc\u0000${publisher.toLowerCase()}\u0000${identifier}`,
    async () => {
      const loaded = await loadQdnJson('DOCUMENT', publisher, identifier);
      if (loaded.status !== 'ok') return loaded;
      const person = personFromBody(loaded.data);
      if (!person.displayName) return { status: 'missing' } as const;
      const avatarName = person.photo
        ? undefined
        : await registeredName(person.displayName);
      return {
        status: 'ok' as const,
        data: {
          displayName: person.displayName,
          bio: person.bio,
          ...(person.photo ? { photo: person.photo } : {}),
          ...(avatarName ? { avatarName } : {}),
        },
      };
    },
    keepLoaded
  );
}

/** Tests: forget everything read. */
export function resetQTubeShareData() {
  videoDocs.clear();
  playlists.clear();
  ratings.clear();
  channelInfos.clear();
  channelLists.clear();
  channelSuperLikes.clear();
  people.clear();
  writtenNames.clear();
}
