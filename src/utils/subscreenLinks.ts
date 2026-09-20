import {
  decodeLinkPart,
  fetchQTubeMetadata,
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
