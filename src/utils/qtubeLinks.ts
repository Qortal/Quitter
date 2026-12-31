import { QTUBE_VIDEO_BASE } from '../constants/qdn';
import {
  QTUBE_APP_PATTERN,
  SUBWIRE_EPISODE_ID_PREFIX,
  qtubeAppOf,
  type QTubeAppName,
} from './qtubeApps';

declare const qortalRequest: (params: {
  action: string;
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

export interface QTubeVideoRef {
  name: string;
  identifier: string;
  service: 'DOCUMENT';
}

export interface QTubeChannelLink {
  url: string;
  name: string;
}

/**
 * The pages that show a video: its own, and the same video as a music video,
 * a podcast or a song of Music.
 */
const VIDEO_PAGE = '(?:(?:(?:music|podcasts)\\/)?video|music\\/song)';
const VIDEO_PATH = `APP\\/(?:${QTUBE_APP_PATTERN})\\/${VIDEO_PAGE}\\/`;
// A moment is sometimes added with & and no ? before it: not part of the id.
const NAME_AND_ID = '([^/\\s?#]+)\\/([^/\\s?#&]+)';
const QTUBE_APP_RE = new RegExp(`qortal:\\/\\/${VIDEO_PATH}${NAME_AND_ID}`, 'i');
const QTUBE_APP_START_RE = new RegExp(`^qortal:\\/\\/${VIDEO_PATH}`, 'i');
const QTUBE_WEB_RE = new RegExp(
  `(?:https?:\\/\\/[^\\s/]+\\/(?:render\\/)?)?${VIDEO_PATH}${NAME_AND_ID}`,
  'i'
);
const SONG_PAGE_RE = /\/music\/song\//i;
const QTUBE_RESOURCE_RE =
  /qortal:\/\/(?:use-embed\/)?(VIDEO|DOCUMENT)\/([^/\s?#]+)\/([^/\s?#]+)/i;
const QTUBE_EMBED_QUERY_RE = /^qortal:\/\/use-embed\/VIDEO\?(.+)$/i;
const QTUBE_LINK_RE = new RegExp(
  [
    `https?:\\/\\/[^\\s<>"']+\\/(?:render\\/)?${VIDEO_PATH}[^\\s<>"']+`,
    `\\/(?:render\\/)?${VIDEO_PATH}[^\\s<>"']+`,
    `qortal:\\/\\/(?:${VIDEO_PATH}[^\\s]+|(?:use-embed\\/)?(?:VIDEO|DOCUMENT)(?:\\/[^\\s]+|\\?[^\\s]+))`,
  ].join('|'),
  'gi'
);
const QTUBE_ID_RE = /^(qtube_vid_|MYTEST3_vid_|MYTEST_vid_)/i;
const QTUBE_CHANNEL_RE = new RegExp(
  `^qortal:\\/\\/APP\\/(?:${QTUBE_APP_PATTERN})\\/channel\\/([^/?#\\s]+)(?:\\/[^\\s?#]*)?(?:[?#][^\\s]*)?$`,
  'i'
);
const QTUBE_CHANNEL_FIND_RE = new RegExp(
  `qortal:\\/\\/APP\\/(?:${QTUBE_APP_PATTERN})\\/channel\\/[^\\s<>"']+`,
  'gi'
);

export function decodeLinkPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isQTubeIdentifier(identifier: string): boolean {
  return QTUBE_ID_RE.test(identifier.replace(/_metadata$/i, ''));
}

export function toMetadataIdentifier(
  identifier: string,
  fromVideoService: boolean
) {
  if (identifier.endsWith('_metadata')) {
    return identifier;
  }
  if (fromVideoService || isQTubeIdentifier(identifier)) {
    return `${identifier}_metadata`;
  }
  return identifier;
}

export function readQdnJson(
  response: unknown
): Record<string, unknown> | null {
  if (!response) {
    return null;
  }
  if (typeof response === 'object') {
    return response as Record<string, unknown>;
  }
  if (typeof response !== 'string') {
    return null;
  }
  try {
    const parsed = JSON.parse(response);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try base64 next.
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(escape(atob(response))));
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

function videoRef(name: string, identifier: string, fromVideo = false): QTubeVideoRef {
  return {
    name: decodeLinkPart(name).trim(),
    identifier: toMetadataIdentifier(decodeLinkPart(identifier), fromVideo),
    service: 'DOCUMENT',
  };
}

/** `app` is the one it opens in: the one a card's own link names. */
export function buildQTubeAppLink(
  ref: QTubeVideoRef,
  app: QTubeAppName = 'Q-Tube'
): string {
  return `qortal://APP/${app}/video/${encodeURIComponent(ref.name)}/${encodeURIComponent(ref.identifier)}`;
}

/**
 * The link a pasted Q-Tube video is kept as, and opened with: an APP link
 * exactly as written, with its `?t=` and the rest; any other form of the
 * link rebuilt as one, keeping what came after its `?`.
 */
export function qtubeVideoAppLink(url: string, ref: QTubeVideoRef): string {
  const trimmed = url.trim();
  if (QTUBE_APP_START_RE.test(trimmed)) {
    // Only what follows a ? is a query: `…&t=90` would open no video.
    return trimmed.includes('?') ? trimmed : trimmed.replace('&', '?');
  }
  const queryAt = trimmed.indexOf('?');
  // A use-embed link's query names the video; it isn't a moment to keep.
  const query =
    queryAt === -1 || /^qortal:\/\/use-embed\/VIDEO\?/i.test(trimmed)
      ? ''
      : trimmed.slice(queryAt);
  return `${buildQTubeAppLink(ref, qtubeAppOf(trimmed))}${query}`;
}

export function parseQTubeChannelLink(
  input: string | null | undefined
): QTubeChannelLink | null {
  const url = String(input || '')
    .trim()
    .replace(/[.,;:!?)\]]+$/, '');
  const match = url.match(QTUBE_CHANNEL_RE);
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  if (!name) return null;
  return { url, name };
}

export function findQTubeChannelLinks(text: string): QTubeChannelLink[] {
  const found: QTubeChannelLink[] = [];
  const seen = new Set<string>();
  const matches = text.match(QTUBE_CHANNEL_FIND_RE) || [];

  for (const raw of matches) {
    const parsed = parseQTubeChannelLink(raw);
    if (!parsed) continue;
    const key = parsed.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(parsed);
  }

  return found;
}

export function isQTubeChannelLink(url: string): boolean {
  return parseQTubeChannelLink(url) !== null;
}

/** A song that is a sound file, and a SubWire episode of only sound, are no videos. */
function isVideoPage(url: string, identifier: string): boolean {
  const id = decodeLinkPart(identifier);
  if (id.startsWith(SUBWIRE_EPISODE_ID_PREFIX)) return false;
  return !SONG_PAGE_RE.test(url) || isQTubeIdentifier(id);
}

export function parseQTubeLink(url: string): QTubeVideoRef | null {
  const trimmed = url.trim().replace(/[.,;:!?)\]]+$/, '');

  const appMatch = trimmed.match(QTUBE_APP_RE);
  if (appMatch) {
    return isVideoPage(trimmed, appMatch[2])
      ? videoRef(appMatch[1], appMatch[2])
      : null;
  }

  const resourceMatch = trimmed.match(QTUBE_RESOURCE_RE);
  if (resourceMatch) {
    const service = resourceMatch[1].toUpperCase();
    const name = resourceMatch[2];
    const identifier = resourceMatch[3];
    if (service === 'DOCUMENT' && !isQTubeIdentifier(identifier)) {
      return null;
    }
    return videoRef(name, identifier, service === 'VIDEO');
  }

  const embedQuery = trimmed.match(QTUBE_EMBED_QUERY_RE);
  if (embedQuery) {
    const params = new URLSearchParams(embedQuery[1]);
    const name = (params.get('name') || '').trim();
    const identifier = (params.get('identifier') || '').trim();
    if (name && identifier) {
      return videoRef(name, identifier, true);
    }
  }

  const webMatch = trimmed.match(QTUBE_WEB_RE);
  if (webMatch && isVideoPage(trimmed, webMatch[2])) {
    return videoRef(webMatch[1], webMatch[2]);
  }

  return null;
}

export function findQTubeLinks(
  text: string
): Array<{ url: string; ref: QTubeVideoRef }> {
  const found: Array<{ url: string; ref: QTubeVideoRef }> = [];
  const matches = text.match(QTUBE_LINK_RE) || [];

  for (const raw of matches) {
    const url = raw.replace(/[.,;:!?)\]]+$/, '');
    const after = text[text.indexOf(url) + url.length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const ref = parseQTubeLink(url);
    if (ref) {
      found.push({ url, ref });
    }
  }

  return found;
}

/** The link a post gives a video by, as written: `?t=` and all. */
export function findQTubeVideoLink(
  text: string,
  video: { name?: string; identifier?: string }
): string | undefined {
  if (!video.name || !video.identifier) return undefined;
  const id = video.identifier.replace(/_metadata$/, '');
  const found = findQTubeLinks(text).find(
    (item) =>
      item.ref.name === video.name &&
      item.ref.identifier.replace(/_metadata$/, '') === id
  );
  return found ? qtubeVideoAppLink(found.url, found.ref) : undefined;
}

export function removeUrlFromText(text: string, url: string): string {
  return text
    .split(url)
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function readVideoMetadata(
  response: unknown
): { videoReference?: unknown } | null {
  const parsed = readQdnJson(response);
  if (!parsed) return null;
  if (parsed.videoReference) return parsed;
  if (parsed.video && typeof parsed.video === 'object') {
    return { videoReference: parsed.video };
  }
  return null;
}

export async function fetchQTubeMetadata(
  ref: QTubeVideoRef
): Promise<QTubeVideoRef | null> {
  const candidates = [ref.identifier];
  if (!ref.identifier.endsWith('_metadata')) {
    candidates.push(`${ref.identifier}_metadata`);
  } else if (ref.identifier.endsWith('_metadata')) {
    candidates.push(ref.identifier.replace(/_metadata$/, ''));
  }

  for (const identifier of candidates) {
    try {
      const response = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name: ref.name,
        service: 'DOCUMENT',
        identifier,
      });
      if (readVideoMetadata(response)?.videoReference) {
        return { ...ref, identifier };
      }
    } catch {
      // Try the next identifier shape.
    }
  }

  return null;
}

export function qTubeAttachmentKey(
  ref: Pick<QTubeVideoRef, 'name' | 'identifier'>
): string {
  const identifier = ref.identifier.replace(/_metadata$/i, '');
  return `${ref.name}:${identifier}`.toLowerCase();
}

export function isQTubeVideoBase(identifier: string): boolean {
  return identifier.startsWith(QTUBE_VIDEO_BASE) || isQTubeIdentifier(identifier);
}
