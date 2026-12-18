/**
 * A Rev post: your own Revs shared to the feed as a post of their own, with
 * each Rev's photo or video attached for every app that reads posts. Nothing
 * is uploaded again. A photo is linked where the Rev keeps it, and a video
 * gets a small metadata document pointing at the Rev's own video, so Quitter
 * and Q-Tube style players can play it. Torq shows the Revs themselves, in
 * gold, with their captions and stickers.
 */
import { REV_MAX_BATCH } from '../constants/revs';
import {
  isRevIdentifier,
  isRevMentionName,
  type RevDocument,
  type RevMediaType,
} from './revLayers';
import { REV_BATCH_ID_PATTERN } from './revOrder';
import { revFilename, revMediaIdentifier, type RevRow } from './revQdn';
import { parseTorqPostLink } from './quitterCompat';
import { buildRevShareLink, parseRevShareLink } from './revShareLinks';

/** The most Revs one post holds: a whole set. */
export const REV_POST_MAX = REV_MAX_BATCH;

/**
 * A video's metadata document. Not `qtube_vid_` and never tagged, so Q-Tube
 * doesn't list it, and not ending in `_metadata`, so no Torq takes it for
 * the stub of a video uploaded with the post.
 */
export const REV_POST_VIDEO_PREFIX = 'torq_revpost_';

/** One Rev a post holds, as the post keeps it. */
export interface RevPostItem {
  name: string;
  identifier: string;
  createdAt: number;
  type: RevMediaType;
  /** A video's length. */
  durationMs?: number;
  /** A video's type, for players in other apps. */
  mimeType?: string;
  /** Posted as part of a set: which one, and its place in it. */
  batchId?: string;
  batchIndex?: number;
}

/**
 * What a post keeps of a Rev, from its document or, before that has loaded,
 * from what its listing says. Null when not even its kind is known yet.
 */
export function revPostItemFromRow(
  row: RevRow,
  document: Pick<RevDocument, 'createdAt' | 'media' | 'durationMs'> | null
): RevPostItem | null {
  if (document) return revPostItemFromDocument(row, document);
  if (row.type !== 'image' && row.type !== 'video') return null;
  return {
    name: row.name,
    identifier: row.identifier,
    createdAt: row.created,
    type: row.type,
    ...(row.type === 'video' && row.durationMs
      ? { durationMs: row.durationMs }
      : {}),
    ...(row.batchId ? { batchId: row.batchId } : {}),
    ...(typeof row.batchIndex === 'number'
      ? { batchIndex: row.batchIndex }
      : {}),
  };
}

const MIME_RE = /^(image|video)\/[a-z0-9.+-]{1,40}$/i;

/** What a post keeps of a Rev, from its document. */
export function revPostItemFromDocument(
  row: Pick<RevRow, 'name' | 'identifier' | 'batchId' | 'batchIndex'>,
  document: Pick<RevDocument, 'createdAt' | 'media' | 'durationMs'>
): RevPostItem {
  const video = document.media.type === 'video';
  return {
    name: row.name,
    identifier: row.identifier,
    createdAt: document.createdAt,
    type: document.media.type,
    ...(video && document.durationMs > 0
      ? { durationMs: Math.round(document.durationMs) }
      : {}),
    ...(document.media.mimeType ? { mimeType: document.media.mimeType } : {}),
    ...(row.batchId ? { batchId: row.batchId } : {}),
    ...(typeof row.batchIndex === 'number'
      ? { batchIndex: row.batchIndex }
      : {}),
  };
}

function readItem(value: unknown, author: string): RevPostItem | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const { name, identifier, createdAt, type } = source;
  // A post shows only its author's own Revs, so nobody posts someone else's
  // as theirs.
  if (!isRevMentionName(name) || name !== author) return null;
  if (!isRevIdentifier(identifier)) return null;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) {
    return null;
  }
  if (createdAt <= 0) return null;
  if (type !== 'image' && type !== 'video') return null;
  const durationMs = source.durationMs;
  const mimeType = source.mimeType;
  const batchId = source.batchId;
  const batchIndex = source.batchIndex;
  return {
    name,
    identifier,
    createdAt: Math.round(createdAt),
    type,
    ...(type === 'video' &&
    typeof durationMs === 'number' &&
    Number.isFinite(durationMs) &&
    durationMs > 0
      ? { durationMs: Math.round(durationMs) }
      : {}),
    ...(typeof mimeType === 'string' && MIME_RE.test(mimeType)
      ? { mimeType: mimeType.toLowerCase() }
      : {}),
    ...(typeof batchId === 'string' && REV_BATCH_ID_PATTERN.test(batchId)
      ? { batchId }
      : {}),
    ...(Number.isInteger(batchIndex) &&
    (batchIndex as number) >= 0 &&
    (batchIndex as number) < REV_POST_MAX
      ? { batchIndex: batchIndex as number }
      : {}),
  };
}

/**
 * The Revs a post holds, as read from QDN: only its author's, each once, at
 * most a set's worth. An empty list means it isn't a Rev post.
 */
export function readRevPostItems(
  post:
    | {
        name?: unknown;
        revs?: unknown;
      }
    | null
    | undefined
): RevPostItem[] {
  if (!post || !Array.isArray(post.revs)) return [];
  const author = post.name;
  if (typeof author !== 'string' || !author) return [];
  const seen = new Set<string>();
  const items: RevPostItem[] = [];
  for (const value of post.revs) {
    const item = readItem(value, author);
    if (!item || seen.has(item.identifier)) continue;
    seen.add(item.identifier);
    items.push(item);
    if (items.length >= REV_POST_MAX) break;
  }
  return items;
}

/** Whether a post is a Rev post. */
export function isRevPost(post: Parameters<typeof readRevPostItems>[0]) {
  return readRevPostItems(post).length > 0;
}

const PHOTO_LINK_START = 'qortal://use-embed/IMAGE?';

/**
 * The Rev a post is, when it holds one of its author's Revs and nothing
 * else: no words, poll, photos, files, GIFs or videos of its own, only the
 * links it carries for other apps. Such a post is the Rev: its likes,
 * replies and SuperLikes are the Rev's, and so are a repost's of it. A post
 * with anything more, a set of Revs or a private group post stays a post of
 * its own.
 */
export function loneRevOf(
  post:
    | {
        name?: unknown;
        revs?: unknown;
        text?: unknown;
        poll?: unknown;
        images?: unknown;
        gifs?: unknown;
        attachments?: unknown;
        videos?: unknown;
        groupId?: unknown;
        encryptedContent?: unknown;
      }
    | null
    | undefined
): RevPostItem | null {
  if (!post || post.groupId || post.encryptedContent) return null;
  if (post.poll) return null;
  const items = readRevPostItems(post);
  if (items.length !== 1) return null;
  const item = items[0];
  const some = (value: unknown) => Array.isArray(value) && value.length > 0;
  if (some(post.images) || some(post.gifs) || some(post.attachments)) {
    return null;
  }
  // A video Rev's post points at it through a stub of its own.
  if (
    Array.isArray(post.videos) &&
    post.videos.some(
      (video) =>
        !isRevPostVideoIdentifier(
          (video as { identifier?: unknown } | null)?.identifier
        )
    )
  ) {
    return null;
  }
  const words = String(typeof post.text === 'string' ? post.text : '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => {
      if (word.startsWith(PHOTO_LINK_START)) {
        const params = new URLSearchParams(word.slice(PHOTO_LINK_START.length));
        return !isRevPostPhoto(items, {
          name: params.get('name') ?? '',
          identifier: params.get('identifier') ?? '',
        });
      }
      const rev = parseRevShareLink(word);
      if (rev) return !isRevPostRev(items, rev);
      // The link back into Torq that posts carry for other apps.
      return !parseTorqPostLink(word);
    });
  return words.length ? null : item;
}

/** A Rev photo's link in a post: where the Rev keeps its picture. */
export function revPhotoEmbedLink(item: RevPostItem): string {
  const params = new URLSearchParams({
    name: item.name,
    identifier: revMediaIdentifier(item.identifier),
  });
  if (item.mimeType?.startsWith('image/')) {
    params.set('mimeType', item.mimeType);
  }
  return `${PHOTO_LINK_START}${params.toString()}`;
}

/**
 * Whether a Rev has text, stickers or a drawing over its photo or video.
 * Other apps would show that photo or video bare, a covered face included.
 * A Rev whose document can't be read counts as covered.
 */
export function revIsCovered(
  document: {
    layers: readonly { type: string; behind?: boolean }[];
    drawing?: unknown;
  } | null
): boolean {
  if (!document) return true;
  return (
    Boolean(document.drawing) ||
    document.layers.some((layer) => !(layer.type === 'image' && layer.behind))
  );
}

/**
 * The links a Rev post's text carries for other apps: each photo, then the
 * first Rev, so a reader can open the Revs in Torq. A covered Rev's photo is
 * left out: other apps can't draw what covers it, so they get the Torq link.
 */
export function revPostLinks(
  items: RevPostItem[],
  covered: ReadonlySet<string> = new Set()
): string[] {
  if (!items.length) return [];
  return [
    ...items
      .filter((item) => item.type === 'image' && !covered.has(item.identifier))
      .map((item) => revPhotoEmbedLink(item)),
    buildRevShareLink(items[0].name, items[0].identifier),
  ];
}

/** Whether a picture a post links is one of its Revs' photos. */
export function isRevPostPhoto(
  items: RevPostItem[],
  embed: { name: string; identifier: string }
): boolean {
  return items.some(
    (item) =>
      item.type === 'image' &&
      item.name === embed.name &&
      revMediaIdentifier(item.identifier) === embed.identifier
  );
}

/** Whether a link card is one of a Rev post's own Revs. */
export function isRevPostRev(
  items: RevPostItem[],
  rev: { name: string; identifier: string }
): boolean {
  return items.some(
    (item) => item.name === rev.name && item.identifier === rev.identifier
  );
}

/** A Rev post's video stub, made fresh for each post. */
export function revPostVideoIdentifier(id: string): string {
  return `${REV_POST_VIDEO_PREFIX}${id}`;
}

export function isRevPostVideoIdentifier(identifier: unknown): boolean {
  return (
    typeof identifier === 'string' &&
    identifier.startsWith(REV_POST_VIDEO_PREFIX)
  );
}

/** What a Rev video's metadata document holds: enough to play it anywhere. */
export interface RevVideoMetadata {
  title: string;
  version: 1;
  fullDescription: string;
  htmlDescription: string;
  videoReference: { name: string; identifier: string; service: 'VIDEO' };
  videoType: string;
  filename: string;
  /** Seconds, as Q-Tube keeps it. */
  duration: number;
  videoImage?: string;
  /** The Rev it plays. */
  rev: { name: string; identifier: string };
}

export function buildRevVideoMetadata(
  item: RevPostItem,
  poster?: string
): RevVideoMetadata {
  const mimeType = item.mimeType?.startsWith('video/')
    ? item.mimeType
    : 'video/mp4';
  return {
    title: 'Rev',
    version: 1,
    fullDescription: '',
    htmlDescription: '',
    videoReference: {
      name: item.name,
      identifier: revMediaIdentifier(item.identifier),
      service: 'VIDEO',
    },
    videoType: mimeType,
    filename: revFilename('rev', mimeType),
    duration: Math.max(0, Math.round((item.durationMs ?? 0) / 1000)),
    ...(poster ? { videoImage: poster } : {}),
    rev: { name: item.name, identifier: item.identifier },
  };
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export interface RevPostDateParts {
  /** "Rev shared on" or "3 Revs shared on". */
  lead: string;
  /** "6 December 2026" */
  date: string;
  /** "made 3 December", only for a Rev from an earlier day. */
  made?: string;
}

/**
 * The gold line on a Rev post: the day it was shared, and the day the Rev
 * was made when that was earlier.
 */
export function revPostDateParts(
  count: number,
  sharedAt: number,
  createdAt: number[],
  locale?: string
): RevPostDateParts {
  const shared = new Date(sharedAt);
  const lead = count > 1 ? `${count} Revs shared on` : 'Rev shared on';
  const date = shared.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const times = createdAt.filter((time) => Number.isFinite(time) && time > 0);
  if (!times.length) return { lead, date };
  const made = new Date(Math.min(...times));
  if (made.getTime() >= sharedAt || sameDay(made, shared)) {
    return { lead, date };
  }
  return {
    lead,
    date,
    made: `made ${made.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      ...(made.getFullYear() !== shared.getFullYear() && {
        year: 'numeric',
      }),
    })}`,
  };
}

/** The gold line as one string. */
export function revPostDateLine(
  count: number,
  sharedAt: number,
  createdAt: number[],
  locale?: string
): string {
  const parts = revPostDateParts(count, sharedAt, createdAt, locale);
  return `${parts.lead} ${parts.date}${parts.made ? ` · ${parts.made}` : ''}`;
}
