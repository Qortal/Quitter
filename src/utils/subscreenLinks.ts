import { isPlainQortalLink } from './plainQortalLinks';
import {
  decodeLinkPart,
  fetchQTubeMetadata,
  findQTubeLinks,
  isQTubeIdentifier,
  readQdnJson,
  toMetadataIdentifier,
  type QTubeVideoRef,
} from './qtubeLinks';

declare const qortalRequest: (params: {
  action: string;
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

export interface SubscreenTitleRef {
  name: string;
  identifier: string;
  service: string;
  episode?: number;
}

const SUBSCREEN_APP_RE =
  /qortal:\/\/(?:use-embed\/)?APP\/Subscreen\/(?:title|watch)\/([^/\s?#]+)\/([^/\s?#]+)\/([^/\s?#]+)/i;
const SUBSCREEN_LINK_RE =
  /qortal:\/\/(?:use-embed\/)?APP\/Subscreen\/(?:title|watch)\/[^\s]+/gi;

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function readEpisodeIndex(query: string): number | undefined {
  if (!query) {
    return undefined;
  }
  const raw = new URLSearchParams(query).get('episode');
  if (raw == null) {
    return undefined;
  }
  const episode = Number(raw);
  if (!Number.isFinite(episode) || episode < 0) {
    return undefined;
  }
  return Math.floor(episode);
}

function asVideoRef(value: unknown): {
  name: string;
  identifier: string;
  service: string;
} | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const video = value as {
    name?: unknown;
    identifier?: unknown;
    service?: unknown;
  };
  if (typeof video.name !== 'string' || !video.name.trim()) {
    return null;
  }
  if (typeof video.identifier !== 'string' || !video.identifier.trim()) {
    return null;
  }
  return {
    name: video.name.trim(),
    identifier: video.identifier.trim(),
    service:
      typeof video.service === 'string' && video.service.trim()
        ? video.service.trim()
        : 'VIDEO',
  };
}

export function parseSubscreenLink(url: string): SubscreenTitleRef | null {
  const trimmed = url.trim().replace(/[.,;:!?)\]]+$/, '');
  const queryIndex = trimmed.indexOf('?');
  const base = queryIndex === -1 ? trimmed : trimmed.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : trimmed.slice(queryIndex + 1);
  const match = base.match(SUBSCREEN_APP_RE);
  if (!match) {
    return null;
  }

  return {
    service: decodeLinkPart(match[1]).toUpperCase(),
    name: decodeLinkPart(match[2]),
    identifier: decodeLinkPart(match[3]),
    episode: readEpisodeIndex(query),
  };
}

export function findSubscreenLinks(
  text: string
): Array<{ url: string; ref: SubscreenTitleRef }> {
  const found: Array<{ url: string; ref: SubscreenTitleRef }> = [];
  const matches = text.match(SUBSCREEN_LINK_RE) || [];

  for (const raw of matches) {
    const url = raw.replace(/[.,;:!?)\]]+$/, '');
    const after = text[text.indexOf(url) + url.length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const ref = parseSubscreenLink(url);
    if (ref) {
      found.push({ url, ref });
    }
  }

  return found;
}

async function fetchDocument(
  name: string,
  service: string,
  identifier: string
): Promise<Record<string, unknown> | null> {
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service,
      identifier,
    });
    return readQdnJson(response);
  } catch {
    return null;
  }
}

async function resolveVideoDocument(
  video: {
    name: string;
    identifier: string;
    service: string;
  }
): Promise<QTubeVideoRef | null> {
  return fetchQTubeMetadata({
    name: video.name,
    identifier: toMetadataIdentifier(
      video.identifier,
      video.service.toUpperCase() === 'VIDEO'
    ),
    service: 'DOCUMENT',
  });
}

export async function fetchSubscreenPlayable(
  ref: SubscreenTitleRef
): Promise<QTubeVideoRef | null> {
  if (isQTubeIdentifier(ref.identifier) || ref.service === 'VIDEO') {
    const fromVideo = await fetchQTubeMetadata({
      name: ref.name,
      identifier: toMetadataIdentifier(ref.identifier, ref.service === 'VIDEO'),
      service: 'DOCUMENT',
    });
    if (fromVideo) {
      return fromVideo;
    }
  }

  const services =
    ref.service === 'PLAYLIST'
      ? ['PLAYLIST', 'DOCUMENT']
      : ref.service === 'VIDEO'
        ? ['DOCUMENT', 'VIDEO']
        : unique([ref.service || 'DOCUMENT', 'DOCUMENT', 'PLAYLIST']);
  const identifiers = unique([
    ref.identifier,
    ref.identifier.endsWith('_metadata')
      ? ref.identifier.replace(/_metadata$/, '')
      : `${ref.identifier}_metadata`,
  ]);

  for (const service of services) {
    for (const identifier of identifiers) {
      const data = await fetchDocument(ref.name, service, identifier);
      if (!data) {
        continue;
      }

      if (data.videoReference) {
        return {
          name: ref.name,
          identifier,
          service: 'DOCUMENT',
        };
      }

      const videos = Array.isArray(data.videos) ? data.videos : [];
      if (videos.length === 0) {
        continue;
      }
      const episode = Math.min(ref.episode ?? 0, videos.length - 1);
      const video = asVideoRef(videos[episode]);
      if (!video) {
        continue;
      }
      const resolved = await resolveVideoDocument(video);
      if (resolved) {
        return resolved;
      }
    }
  }

  return null;
}

export interface SubscreenTitleDetails {
  title: string;
  description: string;
  poster?: string;
  category: number;
  subcategory?: number;
  duration?: number;
  episodeCount: number;
  /** The resource that holds these details, whichever form the link took. */
  source?: { service: string; identifier: string };
  video?: {
    name: string;
    identifier: string;
    service: string;
    filename?: string;
  };
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readCount(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return undefined;
  return number > 100_000 ? number / 1000 : number;
}

export function plainSubscreenDescription(value: string): string {
  return value
    .replace(/^\*\*category:[^*]*\*\*/i, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatSubscreenRuntime(seconds?: number): string {
  if (!seconds) return '';
  const normalized = seconds > 100_000 ? seconds / 1000 : seconds;
  const total = Math.round(normalized);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${total % 60}s`;
}

const MOVIE_GENRES: Record<number, string> = {
  101: 'Action & Adventure',
  102: 'Comedy',
  103: 'Drama',
  104: 'Fantasy & Science Fiction',
  105: 'Horror & Thriller',
  106: 'Documentaries',
  107: 'Animated',
  108: 'Family & Kids',
  109: 'Romance',
  110: 'Mystery & Crime',
  111: 'Historical & War',
  112: 'Musicals & Music Films',
  113: 'Indie Films',
  114: 'International Films',
  115: 'Biographies & True Stories',
  116: 'Other',
  199: 'Other',
};

const SERIES_GENRES: Record<number, string> = {
  201: 'Dramas',
  202: 'Comedies',
  203: 'Reality & Competition',
  204: 'Documentaries & Docuseries',
  205: 'Sci-Fi & Fantasy',
  206: 'Crime & Mystery',
  207: 'Animated Series',
  208: 'Kids & Family',
  209: 'Historical & Period Pieces',
  210: 'Action & Adventure',
  211: 'Horror & Thriller',
  212: 'Romance',
  213: 'Anthologies',
  214: 'International Series',
  215: 'Miniseries',
  216: 'Other',
  299: 'Other',
};

export function subscreenKindLabel(category?: number, subcategory?: number): string {
  const kind = category === 2 ? 'Series' : category === 1 ? 'Movies' : '';
  const genre =
    category === 2
      ? SERIES_GENRES[subcategory || 0]
      : category === 1
        ? MOVIE_GENRES[subcategory || 0]
        : '';
  return [kind, genre].filter(Boolean).join(' · ');
}

function videoFromUnknown(value: unknown): SubscreenTitleDetails['video'] | undefined {
  const video = asVideoRef(value);
  if (!video) return undefined;
  const filename =
    value && typeof value === 'object' && typeof (value as { filename?: unknown }).filename === 'string'
      ? (value as { filename: string }).filename
      : undefined;
  return { ...video, filename };
}

export async function fetchSubscreenTitle(
  ref: SubscreenTitleRef
): Promise<SubscreenTitleDetails | null> {
  const services =
    ref.service === 'PLAYLIST'
      ? ['PLAYLIST', 'DOCUMENT']
      : unique([ref.service || 'DOCUMENT', 'DOCUMENT']);
  const identifiers = unique([
    ref.identifier,
    ref.identifier.endsWith('_metadata')
      ? ref.identifier.replace(/_metadata$/, '')
      : `${ref.identifier}_metadata`,
  ]);

  for (const service of services) {
    for (const identifier of identifiers) {
      const data = await fetchDocument(ref.name, service, identifier);
      if (!data) continue;
      const title = readText(data.title);
      if (!title && !data.videoReference && !Array.isArray(data.videos)) continue;
      const videos = Array.isArray(data.videos) ? data.videos : [];
      const episode = Math.min(ref.episode ?? 0, Math.max(videos.length - 1, 0));
      const video = videoFromUnknown(data.videoReference) || videoFromUnknown(videos[episode]);
      const episodeDuration = videos.reduce<number | undefined>((found, item) => {
        if (found) return found;
        if (!item || typeof item !== 'object') return undefined;
        return readCount((item as { duration?: unknown }).duration);
      }, undefined);
      const duration = readCount(data.duration) || episodeDuration;
      return {
        title: title || 'Subscreen',
        description: plainSubscreenDescription(
          readText(data.fullDescription) || readText(data.description) || readText(data.htmlDescription)
        ),
        poster: readText(data.videoImage) || readText(data.image) || undefined,
        category: Number(data.category) || 0,
        subcategory:
          data.subcategory === undefined ? undefined : Number(data.subcategory) || undefined,
        duration,
        episodeCount: videos.length,
        source: { service, identifier },
        video,
      };
    }
  }
  return null;
}

export function subscreenCardForVideo(
  text: string,
  video: { name?: string; identifier?: string },
  options: { plainLinks?: string[]; videoCount?: number } = {}
): { url: string; ref: SubscreenTitleRef } | null {
  const links = findSubscreenLinks(text).filter(
    (item) => !isPlainQortalLink(item.url, options.plainLinks)
  );
  if (!links.length || !video.name || !video.identifier) return null;
  const videoId = video.identifier.replace(/_metadata$/, '');
  const direct = links.find((item) => {
    const itemId = item.ref.identifier.replace(/_metadata$/, '');
    return item.ref.name === video.name && itemId === videoId;
  });
  if (direct) return direct;
  // An older post's one Subscreen title with its one video (an episode of a
  // series). A Q-Tube link of the video itself means it was linked as such,
  // and the title beside it is a card of its own.
  const linkedAsVideo = findQTubeLinks(text).some(
    (item) =>
      item.ref.name === video.name &&
      item.ref.identifier.replace(/_metadata$/, '') === videoId
  );
  if (!linkedAsVideo && options.videoCount === 1 && links.length === 1) {
    return links[0];
  }
  return null;
}

/**
 * The Subscreen links an older post attached as its videos: up to Torq 2.0.1
 * a pasted Subscreen title became the post's video. They show with that video,
 * not as cards of their own as Subscreen links do now.
 */
export function subscreenVideoLinks(
  text: string,
  videos:
    | Array<{ name?: string; identifier?: string; source?: string } | null | undefined>
    | null
    | undefined,
  options: { plainLinks?: string[] } = {}
): string[] {
  const attached = (videos || []).filter(
    (video): video is { name: string; identifier: string; source?: string } =>
      Boolean(video?.name && video.identifier) && video?.source !== 'rev'
  );
  if (!attached.length || !text.includes('Subscreen')) return [];
  const urls = attached
    .map(
      (video) =>
        subscreenCardForVideo(text, video, {
          plainLinks: options.plainLinks,
          videoCount: attached.length,
        })?.url
    )
    .filter((url): url is string => Boolean(url));
  return unique(urls);
}
