import { decodeLinkPart, isQTubeIdentifier } from './qtubeLinks';
import { subscreenTitleHash } from './subscreenHash';
import { tqc1Subjects } from './tqc1';

/**
 * Everything Q-Tube shares, and the /title/ links Subscreen shares with it:
 *
 * - film:      qortal://APP/{Q-Tube|Subscreen}/title/DOCUMENT/{name}/{qtube_vid_…_metadata}
 * - series:    …/title/PLAYLIST/{name}/{identifier}[?episode=N]
 * - tv-series: …/title/PLAYLIST/subscreen/subscreen_series_{key}[?episode=N&title=…&from=SERVICE/name/identifier]
 *              (put together from several publications; not a QDN resource)
 * - playlist:  qortal://APP/Q-Tube/playlist/{name}/{identifier}[?i=N]
 * - channel:   qortal://APP/Q-Tube/channel/{name}[?tab=playlists]
 * - person:    qortal://APP/Q-Tube/people/{person's name}, or the older
 *              qortal://APP/Q-Tube/person/{publisher}/{identifier}
 *
 * A video (/video/) is in qtubeLinks; its moment (?t=) is read here.
 */

export type QTubeShareApp = 'Q-Tube' | 'Subscreen';

export interface QTubeResourceRef {
  service: 'DOCUMENT' | 'PLAYLIST';
  name: string;
  identifier: string;
}

export type QTubeShareLink =
  | {
      kind: 'film';
      app: QTubeShareApp;
      url: string;
      name: string;
      identifier: string;
    }
  | {
      kind: 'series';
      app: QTubeShareApp;
      url: string;
      name: string;
      identifier: string;
      episode?: number;
    }
  | {
      kind: 'tv-series';
      app: QTubeShareApp;
      url: string;
      /** `subscreen_series_{key}`, as in the link. */
      identifier: string;
      episode?: number;
      /** The show's name, when the link gives it. */
      title?: string;
      /** The playlist or video that holds the poster, when the link gives one. */
      from?: QTubeResourceRef;
    }
  | {
      kind: 'playlist';
      app: 'Q-Tube';
      url: string;
      name: string;
      identifier: string;
      index?: number;
    }
  | {
      kind: 'channel';
      app: 'Q-Tube';
      url: string;
      name: string;
      tab?: 'playlists';
    }
  | {
      kind: 'person';
      app: 'Q-Tube';
      url: string;
      /** The person's name, from /people/. */
      person?: string;
      /** The person's document, from an older /person/ link. */
      doc?: { name: string; identifier: string };
    };

export const SUBSCREEN_SERIES_BASE = 'subscreen_series_';
/** The name a grouped series' /title/ link is written under. */
const SERIES_PUBLISHER = 'subscreen';

const APP_RE = /^qortal:\/\/APP\/(Q-?Tube|Subscreen)\/(.*)$/i;
const FIND_RE = /qortal:\/\/APP\/(?:Q-?Tube|Subscreen)\/[^\s<>"']+/gi;

function stripTrailing(url: string): string {
  return url.trim().replace(/[.,;:!?)\]]+$/, '');
}

function wholeNumber(raw: string | null): number | undefined {
  if (raw == null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

/** `PLAYLIST/name/identifier`, as `from` carries it (already decoded once). */
export function parseFromRef(raw: string | null): QTubeResourceRef | undefined {
  if (!raw) return undefined;
  const parts = raw.split('/');
  if (parts.length < 3) return undefined;
  const service = parts[0].trim().toUpperCase();
  const name = decodeLinkPart(parts[1]).trim();
  const identifier = decodeLinkPart(parts.slice(2).join('/')).trim();
  if (service !== 'PLAYLIST' && service !== 'DOCUMENT') return undefined;
  // Only Q-Tube's own resources hold a poster Torq knows how to read.
  if (!name || !/^qtube_/i.test(identifier)) return undefined;
  return { service, name, identifier };
}

function appName(raw: string): QTubeShareApp {
  return /^subscreen$/i.test(raw) ? 'Subscreen' : 'Q-Tube';
}

/** One of the links above, or null for any other Q-Tube page (or a video). */
export function parseQTubeShareLink(
  input: string | null | undefined
): QTubeShareLink | null {
  const url = stripTrailing(String(input || ''));
  const match = url.match(APP_RE);
  if (!match) return null;
  const app = appName(match[1]);
  const rest = match[2];
  const queryAt = rest.search(/[?#]/);
  const path = (queryAt === -1 ? rest : rest.slice(0, queryAt)).replace(
    /\/+$/,
    ''
  );
  const query = new URLSearchParams(
    queryAt === -1 ? '' : rest.slice(queryAt + 1).replace(/#.*$/, '')
  );
  const parts = path.split('/');
  const page = (parts[0] || '').toLowerCase();

  if (page === 'title') {
    const service = (parts[1] || '').toUpperCase();
    const name = decodeLinkPart(parts[2] || '').trim();
    const identifier = decodeLinkPart(parts.slice(3).join('/')).trim();
    if (!name || !identifier) return null;
    if (service === 'DOCUMENT') {
      return { kind: 'film', app, url, name, identifier };
    }
    if (service !== 'PLAYLIST') return null;
    const episode = wholeNumber(query.get('episode'));
    if (identifier.startsWith(SUBSCREEN_SERIES_BASE)) {
      const title = (query.get('title') || '').trim();
      const from = parseFromRef(query.get('from'));
      return {
        kind: 'tv-series',
        app,
        url,
        identifier,
        ...(episode !== undefined ? { episode } : {}),
        ...(title ? { title } : {}),
        ...(from ? { from } : {}),
      };
    }
    return {
      kind: 'series',
      app,
      url,
      name,
      identifier,
      ...(episode !== undefined ? { episode } : {}),
    };
  }

  // The rest are Q-Tube's own pages.
  if (app !== 'Q-Tube') return null;

  if (page === 'playlist') {
    const name = decodeLinkPart(parts[1] || '').trim();
    const identifier = decodeLinkPart(parts.slice(2).join('/')).trim();
    if (!name || !identifier) return null;
    const index = wholeNumber(query.get('i'));
    return {
      kind: 'playlist',
      app,
      url,
      name,
      identifier,
      ...(index !== undefined ? { index } : {}),
    };
  }
  if (page === 'channel') {
    const name = decodeLinkPart(parts[1] || '').trim();
    if (!name) return null;
    return query.get('tab') === 'playlists'
      ? { kind: 'channel', app, url, name, tab: 'playlists' }
      : { kind: 'channel', app, url, name };
  }
  if (page === 'people') {
    const person = decodeLinkPart(parts.slice(1).join('/')).trim();
    return person ? { kind: 'person', app, url, person } : null;
  }
  if (page === 'person') {
    const name = decodeLinkPart(parts[1] || '').trim();
    const identifier = decodeLinkPart(parts.slice(2).join('/')).trim();
    return name && identifier
      ? { kind: 'person', app, url, doc: { name, identifier } }
      : null;
  }
  return null;
}

export function isQTubeShareLink(url: string): boolean {
  return parseQTubeShareLink(url) !== null;
}

/** The share links in a text, in order, each once. */
export function findQTubeShareLinks(text: string): QTubeShareLink[] {
  const found: QTubeShareLink[] = [];
  const seen = new Set<string>();
  for (const match of String(text || '').matchAll(FIND_RE)) {
    const after = text[(match.index ?? 0) + match[0].length];
    if (after && !/\s/.test(after)) continue;
    const link = parseQTubeShareLink(match[0]);
    if (!link) continue;
    const key = link.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(link);
  }
  return found;
}

/**
 * The moment a video link starts at, in seconds: `?t=90`, `?t=1:30`,
 * `?t=1:02:03`, or `?t=1m30s`. Undefined when there is none.
 */
export function readQTubeStartTime(
  url: string | null | undefined
): number | undefined {
  const raw = String(url || '');
  const queryAt = raw.indexOf('?');
  if (queryAt === -1) return undefined;
  const value = new URLSearchParams(
    raw.slice(queryAt + 1).replace(/#.*$/, '')
  ).get('t');
  if (!value) return undefined;
  const text = value.trim().toLowerCase();
  let seconds: number | undefined;
  if (/^\d+(?:\.\d+)?s?$/.test(text)) {
    seconds = Number(text.replace(/s$/, ''));
  } else if (/^\d+(?::\d{1,2}){1,2}$/.test(text)) {
    seconds = text
      .split(':')
      .reduce((total, part) => total * 60 + Number(part), 0);
  } else {
    const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
    if (hms && (hms[1] || hms[2] || hms[3])) {
      seconds =
        Number(hms[1] || 0) * 3600 +
        Number(hms[2] || 0) * 60 +
        Number(hms[3] || 0);
    }
  }
  return seconds !== undefined && Number.isFinite(seconds) && seconds > 0
    ? Math.floor(seconds)
    : undefined;
}

/** 90 → 1:30, 3725 → 1:02:05. */
export function formatStartTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${minutes}:${pad(secs)}`;
}

/** The key Subscreen and Q-Tube name a grouped series by. */
export function tvSeriesKey(identifier: string): string {
  return identifier.startsWith(SUBSCREEN_SERIES_BASE)
    ? identifier.slice(SUBSCREEN_SERIES_BASE.length)
    : identifier;
}

/**
 * What a title is, for its rating and comments: the resource that holds its
 * details. A grouped series is written under the name `subscreen`.
 */
export function titleRatingRef(
  link: Extract<QTubeShareLink, { kind: 'film' | 'series' | 'tv-series' }>
): { service: string; name: string; identifier: string } {
  if (link.kind === 'tv-series') {
    return {
      service: 'PLAYLIST',
      name: SERIES_PUBLISHER,
      identifier: link.identifier,
    };
  }
  return {
    service: link.kind === 'film' ? 'DOCUMENT' : 'PLAYLIST',
    name: link.name,
    identifier: link.identifier,
  };
}

/** `subscreen_rating_{hash}` for a title, exactly as published. */
export function titleRatingIdentifier(ref: {
  service: string;
  name: string;
  identifier: string;
}): string {
  return `subscreen_rating_${subscreenTitleHash(ref.service, ref.name, ref.identifier)}`;
}

/**
 * The Torq Standard subject of a link's comment thread, and whose hide and
 * pin records count: none for a grouped series, which has no publisher.
 * Null for links without comments (channels and people).
 */
export function qtubeShareSubject(
  link: QTubeShareLink
): { subject: string; publisher: string | null } | null {
  switch (link.kind) {
    case 'film':
      return {
        subject: tqc1Subjects.qdn('DOCUMENT', link.name, link.identifier),
        publisher: link.name,
      };
    case 'series':
    case 'playlist':
      return {
        subject: tqc1Subjects.qdn('PLAYLIST', link.name, link.identifier),
        publisher: link.name,
      };
    case 'tv-series':
      return {
        subject: tqc1Subjects.app('subscreen', link.identifier),
        publisher: null,
      };
    default:
      return null;
  }
}

/**
 * An older post's Subscreen link, for its title card: a /watch/ or embed
 * link read as the /title/ one, keeping the link as written. Null for a
 * link that isn't a film, series or TV series.
 */
export function subscreenTitleLink(
  url: string
): Extract<QTubeShareLink, { kind: 'film' | 'series' | 'tv-series' }> | null {
  const parsed = parseQTubeShareLink(
    url
      .replace(/^qortal:\/\/use-embed\//i, 'qortal://')
      .replace(/(\/APP\/Subscreen\/)watch\//i, '$1title/')
  );
  if (
    parsed?.kind !== 'film' &&
    parsed?.kind !== 'series' &&
    parsed?.kind !== 'tv-series'
  ) {
    return null;
  }
  return { ...parsed, url: stripTrailing(url) };
}

export const QTUBE_SERIES_SUBJECT = new RegExp(
  `^app:subscreen:(${SUBSCREEN_SERIES_BASE}\\S+)$`
);
export const QTUBE_QDN_SUBJECT = /^(DOCUMENT|PLAYLIST):([^\n]+)\n(\S+)$/;

/**
 * Whether a Torq Standard subject is one of Q-Tube's (or Subscreen's)
 * items: a video, a playlist, or a TV series. None of them is a Torq post.
 */
export function isQTubeSubject(subject: string | null | undefined): boolean {
  const text = String(subject || '');
  if (QTUBE_SERIES_SUBJECT.test(text)) return true;
  const qdn = QTUBE_QDN_SUBJECT.exec(text);
  if (!qdn) return false;
  return qdn[1] === 'DOCUMENT'
    ? isQTubeIdentifier(qdn[3])
    : /^qtube_playlist_/i.test(qdn[3]);
}

/** Whether an identifier names one of Q-Tube's videos or playlists. */
export function isQTubeItemIdentifier(identifier: string): boolean {
  return isQTubeIdentifier(identifier) || /^qtube_playlist_/i.test(identifier);
}
