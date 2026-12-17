/**
 * Revs on QDN. Each Rev is these resources under the poster's name:
 * - DOCUMENT `<id>`: the Rev's JSON (see revLayers.ts)
 * - IMAGE or VIDEO `<id>_m`: the photo or video
 * - IMAGE `<id>_p`: a small 9:16 poster for the grid, calendar, and top bar
 * - IMAGE `<id>_d`, when it has a drawing, and `<id>_i0` to `<id>_i3`, one
 *   for each photo stuck on it
 *
 * The document's description carries the media type, length, place in a set
 * shared together, @mention markers, and #tags, so the top bar and a
 * profile's archive list Revs with one search and no download per Rev, and
 * Discover finds them by hashtag.
 */
import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import type { usePublish } from 'qapp-core';
import { ENTITY_REV, ENTITY_ROOT } from '../constants/qdn';
import { REV_MAX_BATCH } from '../constants/revs';
import {
  QDN_DESCRIPTION_MAX_BYTES,
  hashtagDescriptionQuery,
  packHashtagKeywords,
} from './hashtagSearch';
import { currentQortalAppName } from './hubLocation';
import {
  cachedHashString,
  cachedSearchPrefix,
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
  type QdnSearchParams,
} from './qdnResourceSearch';
import {
  REV_DOCUMENT_VERSION,
  extractRevHashtags,
  extractRevMentions,
  normalizeRevDocument,
  revPhotoIdentifier,
  type RevBaked,
  type RevDocument,
  type RevFrame,
  type RevImageLayer,
  type RevLayer,
  type RevMediaType,
} from './revLayers';
import { REV_BATCH_ID_PATTERN, sortRevRows } from './revOrder';
import { FriendlyError } from './friendlyError';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export const REV_TITLE = 'Rev';
const REV_DESCRIPTION_TAG = 'rv1';
export const REV_MEDIA_SUFFIX = '_m';
export const REV_POSTER_SUFFIX = '_p';
export const REV_DRAWING_SUFFIX = '_d';
/** Rows a top-bar or archive search asks for when the caller does not say. */
export const REV_SEARCH_LIMIT = 100;

export type RevIdentifierOperations = {
  buildIdentifier: (
    entityType: string,
    parentId: string | null
  ) => Promise<string | null | undefined>;
  buildSearchPrefix: (
    entityType: string,
    parentId: string | null
  ) => Promise<string | null | undefined>;
  hashString: (
    value: string,
    strength: EnumCollisionStrength
  ) => Promise<string | null | undefined>;
};

type Lists = Parameters<typeof searchQdnResources>[0];
type PublishMultipleResources = ReturnType<
  typeof usePublish
>['publishMultipleResources'];

export async function buildRevIdentifier(
  identifierOperations: Pick<RevIdentifierOperations, 'buildIdentifier'>
): Promise<string> {
  const identifier = await identifierOperations.buildIdentifier(
    ENTITY_REV,
    ENTITY_ROOT
  );
  if (!identifier) {
    throw new Error('Failed to create a Rev identifier');
  }
  return identifier;
}

export function revMediaIdentifier(revIdentifier: string): string {
  return `${revIdentifier}${REV_MEDIA_SUFFIX}`;
}

export function revPosterIdentifier(revIdentifier: string): string {
  return `${revIdentifier}${REV_POSTER_SUFFIX}`;
}

export function revDrawingIdentifier(revIdentifier: string): string {
  return `${revIdentifier}${REV_DRAWING_SUFFIX}`;
}

export async function revSearchPrefix(
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>
): Promise<string> {
  const prefix = await cachedSearchPrefix(
    identifierOperations,
    ENTITY_REV,
    ENTITY_ROOT
  );
  if (!prefix) {
    throw new Error('Failed to build the Rev search prefix');
  }
  return prefix;
}

export interface RevListingInfo {
  type: RevMediaType;
  durationMs: number;
}

/** Where a Rev sits in a set shared together. */
export interface RevBatchPlace {
  batchId: string;
  /** From 0, in the order the poster chose. */
  batchIndex: number;
}

export { REV_BATCH_ID_PATTERN };
/** `<set id>.<place>`, the fourth field of a Rev's description. */
const REV_PLACE_PATTERN = /^([0-9a-z]{1,11})\.(\d{1,2})$/;

/** A set's id: the time it was first shared, 8 characters until 2059. */
export function newRevBatchId(now = Date.now()): string {
  return Math.floor(now).toString(36);
}

/**
 * `rv1;v;42000` for a 42 second video, then `;mgd3k2x1.2` for the third Rev
 * of a set, then one `~@hash~` per mention and one `~#tag~` per hashtag
 * (the form posts use) while they fit in Qortal's 240 bytes. Mentions go
 * first: they are what tells people they were named. Older Torq versions
 * read only the first three fields, so they still list a set's Revs, in time
 * order.
 */
export function buildRevDescription(
  info: RevListingInfo,
  mentionMarkers: string[] = [],
  place?: RevBatchPlace | null,
  hashtags: string[] = []
): string {
  const fields: (string | number)[] = [
    REV_DESCRIPTION_TAG,
    info.type === 'video' ? 'v' : 'i',
    Math.max(0, Math.round(info.durationMs)),
  ];
  // Only a place readers will accept is written.
  const placeText = place ? `${place.batchId}.${place.batchIndex}` : '';
  if (REV_PLACE_PATTERN.test(placeText)) fields.push(placeText);
  let description = fields.join(';');
  const encoder = new TextEncoder();
  for (const marker of mentionMarkers) {
    if (!marker) continue;
    const next = `${description},${marker}`;
    if (encoder.encode(next).length > QDN_DESCRIPTION_MAX_BYTES) break;
    description = next;
  }
  const keywords = packHashtagKeywords(hashtags, [description]);
  return keywords ? `${description},${keywords}` : description;
}

export type RevDescriptionInfo = Partial<RevListingInfo> &
  Partial<RevBatchPlace>;

export function parseRevDescription(description: unknown): RevDescriptionInfo {
  if (typeof description !== 'string') return {};
  const [tag, kind, duration, place] = description.split(',')[0].split(';');
  if (tag !== REV_DESCRIPTION_TAG) return {};
  const info: RevDescriptionInfo = {};
  if (kind === 'v') info.type = 'video';
  else if (kind === 'i') info.type = 'image';
  const durationMs = Number(duration);
  if (Number.isFinite(durationMs) && durationMs > 0) {
    info.durationMs = durationMs;
  }
  const match = place?.match(REV_PLACE_PATTERN);
  if (match) {
    info.batchId = match[1];
    info.batchIndex = Number(match[2]);
  }
  return info;
}

/** The `~@hash~` marker a mentioned person's notifications search for. */
export async function revMentionMarkers(
  identifierOperations: Pick<RevIdentifierOperations, 'hashString'>,
  names: string[]
): Promise<string[]> {
  const markers: string[] = [];
  for (const name of names) {
    const hash = await cachedHashString(
      identifierOperations as Parameters<typeof cachedHashString>[0],
      name,
      EnumCollisionStrength.HIGH
    );
    if (hash) markers.push(`~@${hash}~`);
  }
  return markers;
}

/** One Rev as a search lists it, before its document is fetched. */
export interface RevRow {
  name: string;
  identifier: string;
  created: number;
  type?: RevMediaType;
  durationMs?: number;
  /** Shared as part of a set: which one, and its place in it. */
  batchId?: string;
  batchIndex?: number;
}

export function revRowFromResource(
  resource: unknown,
  prefix: string
): RevRow | null {
  if (!resource || typeof resource !== 'object') return null;
  const source = resource as Record<string, unknown>;
  const { name, identifier, created } = source;
  if (typeof name !== 'string' || !name) return null;
  if (typeof identifier !== 'string' || !identifier.startsWith(prefix)) {
    return null;
  }
  if (typeof created !== 'number' || !Number.isFinite(created)) return null;
  const metadata =
    source.metadata && typeof source.metadata === 'object'
      ? (source.metadata as Record<string, unknown>)
      : null;
  return {
    name,
    identifier,
    created,
    ...parseRevDescription(metadata?.description),
  };
}

export interface RevSearchOptions {
  /** One person's Revs. */
  name?: string;
  /** Several people's Revs, such as the people you follow. Keep it to 25. */
  names?: string[];
  /** Only Revs published after this time (ms). */
  after?: number;
  /** Only Revs published before this time (ms), for paging back. */
  before?: number;
  limit?: number;
  fresh?: boolean;
}

/** Newest first, with a set in reverse of the order it plays in. */
export async function searchRevRows(
  lists: Lists,
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>,
  options: RevSearchOptions = {}
): Promise<RevRow[]> {
  const prefix = await revSearchPrefix(identifierOperations);
  const params: QdnSearchParams = {
    service: 'DOCUMENT',
    identifier: prefix,
    prefix: true,
    // qapp-core pages back with `before`, which needs newest first.
    reverse: true,
    mode: 'ALL',
    includeMetadata: true,
    limit: options.limit ?? REV_SEARCH_LIMIT,
  };
  if (options.name) {
    params.name = options.name;
    params.exactMatchNames = true;
  } else if (options.names?.length) {
    params.names = options.names;
    params.exactMatchNames = true;
  }
  if (options.after) params.after = Math.floor(options.after);
  if (options.before) params.before = Math.floor(options.before);

  const resources = await searchQdnResources(lists, params, {
    fresh: options.fresh,
  });
  const rows: RevRow[] = [];
  for (const resource of resources) {
    const row = revRowFromResource(resource, prefix);
    if (!row) continue;
    // Core matches names loosely when it ignores exactMatchNames.
    if (options.name && row.name !== options.name) continue;
    rows.push(row);
  }
  return sortRevRows(rows, 'newest');
}

/**
 * Revs whose captions carry this #tag, newest first. The description is
 * matched anywhere, not as a prefix: it starts with `rv1;`, never the tag.
 */
export async function searchRevRowsByHashtag(
  lists: Lists,
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>,
  tag: string,
  options: { limit?: number; fresh?: boolean } = {}
): Promise<RevRow[]> {
  const description = hashtagDescriptionQuery(tag);
  if (!description) return [];
  const prefix = await revSearchPrefix(identifierOperations);
  const resources = await searchQdnResources(
    lists,
    {
      service: 'DOCUMENT',
      identifier: prefix,
      description,
      reverse: true,
      mode: 'ALL',
      includeMetadata: true,
      limit: options.limit ?? REV_SEARCH_LIMIT,
    },
    { fresh: options.fresh }
  );
  const rows: RevRow[] = [];
  for (const resource of resources) {
    const row = revRowFromResource(resource, prefix);
    if (row) rows.push(row);
  }
  return sortRevRows(rows, 'newest');
}

function decodeRevPayload(response: unknown): unknown {
  if (!response) return null;
  if (typeof response === 'object') return response;
  if (typeof response !== 'string') return null;
  const raw = response.trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Base64 next.
  }
  try {
    const bytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** The Rev's document, checked, or null when it is missing or not a Rev. */
export async function fetchRevDocument(
  name: string,
  identifier: string
): Promise<RevDocument | null> {
  if (!name || !identifier) return null;
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    return normalizeRevDocument(decodeRevPayload(response), name, identifier);
  } catch {
    return null;
  }
}

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export function revFilename(base: string, mimeType: string): string {
  const extension =
    EXTENSIONS[mimeType] ?? (mimeType.startsWith('video/') ? 'mp4' : 'jpg');
  return `${base}.${extension}`;
}

function asFile(blob: Blob, filename: string, mimeType: string): File {
  if (
    blob instanceof File &&
    blob.name === filename &&
    blob.type === mimeType
  ) {
    return blob;
  }
  return new File([blob], filename, { type: mimeType });
}

/** A photo layer's picture, ready to publish. */
export interface RevBatchPhoto {
  /** The image layer it belongs to. */
  layerId: string;
  file: Blob;
  width: number;
  height: number;
}

/** One Rev of a set, ready to publish. */
export interface RevBatchItem {
  media: {
    file: Blob;
    type: RevMediaType;
    mimeType: string;
    width: number;
    height: number;
    /** Video only. */
    durationMs?: number;
  };
  poster: { file: Blob; width: number; height: number };
  /** The drawing, as a transparent PNG the size of the stage. */
  drawing?: { file: Blob; width: number; height: number } | null;
  frame: RevFrame;
  /** Image layers among them have no identifier yet; Share names them. */
  layers: RevLayer[];
  /** A picture for each image layer; a layer without one is left off. */
  photos?: RevBatchPhoto[];
  /** How long a photo stays on screen. Videos use their own length. */
  durationMs?: number;
  /** The like button's emoji; the heart when left out. */
  likeEmoji?: string | null;
  /** From an earlier attempt: the retry overwrites rather than duplicates. */
  identifier?: string;
  /** A photo Rev's: what the editor drew into `media.file`. */
  baked?: RevBaked | null;
}

export interface PublishRevBatchParams {
  userName: string;
  identifierOperations: RevIdentifierOperations;
  publishMultipleResources: PublishMultipleResources;
  /** 1 to REV_MAX_BATCH, in the order viewers should see them. */
  items: RevBatchItem[];
  /**
   * Reuse from an earlier attempt. Made when there is more than one Rev and
   * none is given; a single Rev never carries one.
   */
  batchId?: string;
  /**
   * Called once every identifier (and the set's id) is known, before Hub is
   * asked to approve anything, so the caller can keep them for a retry.
   */
  onReserved?: (reserved: { identifiers: string[]; batchId?: string }) => void;
  /** For tests. */
  now?: number;
}

export interface PublishedRev {
  identifier: string;
  document: RevDocument;
  batchId?: string;
  batchIndex?: number;
}

/** One Rev of a set couldn't be made into a document. */
export class RevBatchItemError extends FriendlyError {
  /** Which Rev, from 0. */
  readonly revIndex: number;

  constructor(message: string, revIndex: number) {
    super(message);
    this.name = 'RevBatchItemError';
    this.revIndex = revIndex;
  }
}

/** The Rev's document, checked the same way every viewer will check it. */
function buildRevDocument(
  item: RevBatchItem,
  identifier: string,
  userName: string,
  now: number
): RevDocument | null {
  const { media, poster, drawing, frame, durationMs, likeEmoji, baked } = item;
  const pictures = new Map(
    (item.photos ?? []).map((photo) => [photo.layerId, photo])
  );
  // Each photo is named after the Rev and its place, from 0.
  let place = 0;
  const layers = item.layers.flatMap((layer): RevLayer[] => {
    if (layer.type !== 'image') return [layer];
    const picture = pictures.get(layer.id);
    if (!picture) return [];
    return [
      {
        ...layer,
        identifier: revPhotoIdentifier(identifier, place++),
        width: picture.width,
        height: picture.height,
      },
    ];
  });
  return normalizeRevDocument(
    {
      version: REV_DOCUMENT_VERSION,
      name: userName,
      createdAt: now,
      media: {
        type: media.type,
        service: media.type === 'video' ? 'VIDEO' : 'IMAGE',
        identifier: revMediaIdentifier(identifier),
        mimeType: media.mimeType,
        width: media.width,
        height: media.height,
        ...(media.type === 'video' && { durationMs: media.durationMs }),
      },
      poster: {
        service: 'IMAGE',
        identifier: revPosterIdentifier(identifier),
        width: poster.width,
        height: poster.height,
      },
      frame,
      ...(drawing && {
        drawing: {
          service: 'IMAGE',
          identifier: revDrawingIdentifier(identifier),
          width: drawing.width,
          height: drawing.height,
        },
      }),
      durationMs,
      layers,
      mentions: extractRevMentions(layers),
      ...(likeEmoji && { likeEmoji }),
      ...(baked && { baked }),
    },
    userName,
    identifier
  );
}

/**
 * The photo or video, its poster, its drawing, and its photo layers' pictures,
 * under the Rev's name.
 */
function revFileResources(
  item: RevBatchItem,
  document: RevDocument,
  userName: string
) {
  const { media, poster, drawing } = item;
  const pictures = new Map(
    (item.photos ?? []).map((photo) => [photo.layerId, photo])
  );
  const photoResources = document.layers.flatMap((layer) => {
    const picture = layer.type === 'image' && pictures.get(layer.id);
    if (layer.type !== 'image' || !picture) return [];
    const type = picture.file.type || 'image/jpeg';
    const filename = revFilename('rev-photo', type);
    return [
      {
        name: userName,
        service: 'IMAGE' as const,
        identifier: layer.identifier,
        file: asFile(picture.file, filename, type),
        title: REV_TITLE,
        filename,
      },
    ];
  });
  const posterType = poster.file.type || 'image/jpeg';
  const mediaFilename = revFilename('rev', media.mimeType);
  const posterFilename = revFilename('rev-poster', posterType);
  return [
    {
      name: userName,
      service: document.media.service,
      identifier: document.media.identifier,
      file: asFile(media.file, mediaFilename, media.mimeType),
      title: REV_TITLE,
      filename: mediaFilename,
    },
    {
      name: userName,
      service: 'IMAGE' as const,
      identifier: document.poster.identifier,
      file: asFile(poster.file, posterFilename, posterType),
      title: REV_TITLE,
      filename: posterFilename,
    },
    ...(drawing && document.drawing
      ? [
          {
            name: userName,
            service: 'IMAGE' as const,
            identifier: document.drawing.identifier,
            file: asFile(drawing.file, 'rev-drawing.png', 'image/png'),
            title: REV_TITLE,
            filename: 'rev-drawing.png',
          },
        ]
      : []),
    ...photoResources,
  ];
}

/**
 * Publish one Rev, or a set of up to REV_MAX_BATCH, with a single approval.
 * Every file goes before any document, so no viewer finds a Rev whose
 * picture isn't there yet, and a set's documents go in the order it plays.
 */
export async function publishRevBatch({
  userName,
  identifierOperations,
  publishMultipleResources,
  items,
  batchId: earlierBatchId,
  onReserved,
  now = Date.now(),
}: PublishRevBatchParams): Promise<PublishedRev[]> {
  if (!userName) {
    throw new Error('A Qortal name is required to post a Rev');
  }
  if (!items.length) {
    throw new FriendlyError('Choose a photo or video to post.');
  }
  if (items.length > REV_MAX_BATCH) {
    throw new FriendlyError(`A set holds up to ${REV_MAX_BATCH} Revs.`);
  }

  const single = items.length === 1;
  const batchId = single
    ? undefined
    : earlierBatchId && REV_BATCH_ID_PATTERN.test(earlierBatchId)
      ? earlierBatchId
      : newRevBatchId(now);
  const identifiers: string[] = [];
  for (const item of items) {
    identifiers.push(
      item.identifier || (await buildRevIdentifier(identifierOperations))
    );
  }

  // Every document is made before Hub is asked for anything, so a Rev that
  // can't be posted stops the whole set with nothing published.
  const documents = items.map((item, index) => {
    const document = buildRevDocument(item, identifiers[index], userName, now);
    if (!document) {
      throw new RevBatchItemError(
        single
          ? "This Rev couldn't be prepared. Choose the photo or video again."
          : `Rev ${index + 1} couldn't be prepared. Choose its photo or video again.`,
        index
      );
    }
    return document;
  });
  onReserved?.({ identifiers, batchId });

  const documentResources = [];
  for (const [index, document] of documents.entries()) {
    const description = buildRevDescription(
      { type: document.media.type, durationMs: document.durationMs },
      await revMentionMarkers(identifierOperations, document.mentions),
      batchId ? { batchId, batchIndex: index } : null,
      extractRevHashtags(document.layers)
    );
    documentResources.push({
      name: userName,
      service: 'DOCUMENT' as const,
      identifier: identifiers[index],
      base64: await objectToBase64(document),
      title: REV_TITLE,
      description,
      filename: 'rev.json',
    });
  }

  try {
    // Hub takes the list in this order, but it can carry on past one that
    // fails: it names the failures, qapp-core offers to retry just those,
    // and rejects ("Canceled Publish") if that is closed instead. So after a
    // photo or video fails, its Rev's document can already be live without
    // it, and viewers can't play it. Holding the documents back for a
    // request of their own would cost a second approval. Instead the
    // identifiers reserved above make the next Share overwrite the same
    // Revs, which mends them.
    await publishMultipleResources([
      ...items.flatMap((item, index) =>
        revFileResources(item, documents[index], userName)
      ),
      ...documentResources,
    ]);
  } catch (error) {
    // Hub's dialog has already said what went wrong.
    throw Object.assign(
      new FriendlyError(
        single
          ? "This Rev didn't finish posting. Share again to finish it."
          : "These Revs didn't all finish posting. Share again to finish them; none will be posted twice."
      ),
      { cause: error }
    );
  } finally {
    // Searches for Revs use the prefix as their identifier. Part of a set
    // may be live even when the rest failed.
    try {
      invalidateQdnSearchesForIdentifier(
        await revSearchPrefix(identifierOperations)
      );
    } catch {
      // The next search after the cache expires finds it.
    }
  }

  return documents.map((document, index) => ({
    identifier: identifiers[index],
    document,
    ...(batchId && { batchId, batchIndex: index }),
  }));
}

// The files a Rev publishes beside its document: `_m`, `_p`, `_d`, `_i<n>`.
const REV_FILE_SUFFIX = /^(?:m|p|d|i\d{1,2})$/;

/**
 * What a Rev published, found by searching its identifier rather than
 * reading its document: for a Rev whose document no node has, such as one
 * posted from a node that dropped it before passing it on. Searches list
 * resources whose data is gone, so its photo or video, poster, drawing and
 * photos are found too. Already deleted ones aren't listed.
 */
export async function findRevResources(
  lists: Lists,
  name: string,
  identifier: string
): Promise<{ name: string; service: string; identifier: string }[]> {
  const found = [{ name, service: 'DOCUMENT', identifier }];
  const prefix = `${identifier}_`;
  for (const service of ['IMAGE', 'VIDEO']) {
    const resources = await searchQdnResources(
      lists,
      {
        service,
        identifier: prefix,
        prefix: true,
        name,
        exactMatchNames: true,
        mode: 'ALL',
        limit: 20,
      },
      { fresh: true }
    );
    for (const resource of resources) {
      const source: { name?: unknown; identifier?: unknown } = resource;
      const id = source.identifier;
      if (
        source.name !== name ||
        typeof id !== 'string' ||
        !id.startsWith(prefix) ||
        !REV_FILE_SUFFIX.test(id.slice(prefix.length)) ||
        found.some((item) => item.identifier === id && item.service === service)
      ) {
        continue;
      }
      found.push({ name, service, identifier: id });
    }
  }
  return found;
}

/** An empty resource: how QDN takes something back. */
const DELETED_DATA64 = 'RA==';

/** A published Rev, changed in the editor, ready to publish again. */
export interface RevEditItem {
  /** The Rev as it is published now. */
  original: RevDocument;
  identifier: string;
  /** Its place in a set shared together, which it keeps. */
  place?: RevBatchPlace | null;
  poster: { file: Blob; width: number; height: number };
  /**
   * A new drawing, or null to take the drawing off. Left out, the
   * published one stays as it is.
   */
  drawing?: { file: Blob; width: number; height: number } | null;
  frame: RevFrame;
  /**
   * Photo layers kept from the published Rev carry their identifiers; new
   * ones have none yet.
   */
  layers: RevLayer[];
  /** Pictures for the new photo layers. */
  photos?: RevBatchPhoto[];
  /** How long a photo stays on screen. Videos keep their own length. */
  durationMs?: number;
  likeEmoji?: string | null;
  /**
   * A photo Rev's picture with what now covers it drawn in, published over
   * the old one. Left out, the picture stays as it is.
   */
  media?: { file: Blob; mimeType: string } | null;
  /** What is drawn into the photo after this edit; null for nothing. */
  baked?: RevBaked | null;
}

export interface PublishRevEditParams {
  userName: string;
  identifierOperations: Pick<RevIdentifierOperations, 'hashString'>;
  publishMultipleResources: PublishMultipleResources;
  item: RevEditItem;
}

/**
 * Publish an edited Rev over the one it was, with one approval. Its photo
 * or video is kept as it is, so nothing large is uploaded again; its
 * identifier, link, likes, and replies stay. Pictures it no longer uses are
 * taken back in the same request.
 */
export async function publishRevEdit({
  userName,
  identifierOperations,
  publishMultipleResources,
  item,
}: PublishRevEditParams): Promise<RevDocument> {
  const { original, identifier } = item;
  if (!userName || original.name !== userName) {
    throw new FriendlyError('Only your own Revs can be edited.');
  }
  const pictures = new Map(
    (item.photos ?? []).map((photo) => [photo.layerId, photo])
  );
  // Kept photos keep their names; each new one takes the first free one.
  const taken = new Set(
    item.layers.flatMap((layer) =>
      layer.type === 'image' && layer.identifier ? [layer.identifier] : []
    )
  );
  let place = 0;
  const freeIdentifier = () => {
    while (taken.has(revPhotoIdentifier(identifier, place))) place += 1;
    const next = revPhotoIdentifier(identifier, place);
    taken.add(next);
    return next;
  };
  const uploads: { layer: RevImageLayer; photo: RevBatchPhoto }[] = [];
  const layers = item.layers.flatMap((layer): RevLayer[] => {
    if (layer.type !== 'image' || layer.identifier) return [layer];
    const picture = pictures.get(layer.id);
    if (!picture) return [];
    const named: RevImageLayer = {
      ...layer,
      identifier: freeIdentifier(),
      width: picture.width,
      height: picture.height,
    };
    uploads.push({ layer: named, photo: picture });
    return [named];
  });
  const drawing =
    item.drawing === undefined
      ? original.drawing
      : item.drawing && {
          service: 'IMAGE' as const,
          identifier: revDrawingIdentifier(identifier),
          width: item.drawing.width,
          height: item.drawing.height,
        };
  const document = normalizeRevDocument(
    {
      version: REV_DOCUMENT_VERSION,
      name: userName,
      // It keeps the day it was posted on.
      createdAt: original.createdAt,
      media: item.media
        ? { ...original.media, mimeType: item.media.mimeType }
        : original.media,
      poster: {
        ...original.poster,
        width: item.poster.width,
        height: item.poster.height,
      },
      frame: item.frame,
      ...(drawing && { drawing }),
      durationMs:
        original.media.type === 'video'
          ? original.durationMs
          : (item.durationMs ?? original.durationMs),
      layers,
      mentions: extractRevMentions(layers),
      ...(item.likeEmoji && { likeEmoji: item.likeEmoji }),
      ...(item.baked !== undefined
        ? item.baked && { baked: item.baked }
        : original.baked && { baked: original.baked }),
    },
    userName,
    identifier
  );
  if (!document) {
    throw new FriendlyError("This Rev couldn't be saved. Try again.");
  }

  const posterType = item.poster.file.type || 'image/jpeg';
  const posterFilename = revFilename('rev-poster', posterType);
  const mediaFilename = item.media && revFilename('rev', item.media.mimeType);
  const files = [
    ...(item.media && mediaFilename && document.media.type === 'image'
      ? [
          {
            name: userName,
            service: document.media.service,
            identifier: document.media.identifier,
            file: asFile(item.media.file, mediaFilename, item.media.mimeType),
            title: REV_TITLE,
            filename: mediaFilename,
          },
        ]
      : []),
    {
      name: userName,
      service: 'IMAGE' as const,
      identifier: document.poster.identifier,
      file: asFile(item.poster.file, posterFilename, posterType),
      title: REV_TITLE,
      filename: posterFilename,
    },
    ...(item.drawing && document.drawing
      ? [
          {
            name: userName,
            service: 'IMAGE' as const,
            identifier: document.drawing.identifier,
            file: asFile(item.drawing.file, 'rev-drawing.png', 'image/png'),
            title: REV_TITLE,
            filename: 'rev-drawing.png',
          },
        ]
      : []),
    ...uploads.map(({ layer, photo }) => {
      const type = photo.file.type || 'image/jpeg';
      const filename = revFilename('rev-photo', type);
      return {
        name: userName,
        service: 'IMAGE' as const,
        identifier: layer.identifier,
        file: asFile(photo.file, filename, type),
        title: REV_TITLE,
        filename,
      };
    }),
  ];
  // Pictures the edit stopped using.
  const used = new Set(
    revResources(document, identifier).map((resource) => resource.identifier)
  );
  const unused = revResources(original, identifier).filter(
    (resource) => resource.service === 'IMAGE' && !used.has(resource.identifier)
  );
  const description = buildRevDescription(
    { type: document.media.type, durationMs: document.durationMs },
    await revMentionMarkers(identifierOperations, document.mentions),
    item.place,
    extractRevHashtags(document.layers)
  );

  // The document goes last, so no viewer finds it before its pictures.
  try {
    await publishMultipleResources([
      ...files,
      ...unused.map((resource) => ({
        ...resource,
        service: 'IMAGE' as const,
        data64: DELETED_DATA64,
      })),
      {
        name: userName,
        service: 'DOCUMENT' as const,
        identifier,
        base64: await objectToBase64(document),
        title: REV_TITLE,
        description,
        filename: 'rev.json',
      },
    ] as Parameters<PublishMultipleResources>[0]);
  } catch (error) {
    // Hub's dialog has already said what went wrong. Saving again
    // overwrites the same Rev.
    throw Object.assign(
      new Error("This Rev didn't finish saving. Save again to finish it."),
      { cause: error }
    );
  }
  return document;
}

/** Link that opens this Rev in this copy of Torq (a test copy links to itself). */
export function buildTorqRevLink(name: string, identifier: string): string {
  return `qortal://APP/${currentQortalAppName()}/rev/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

export interface RevLinkPath {
  /** `rev` opens a Rev; `rev-reply` opens the Rev a reply belongs to. */
  kind: 'rev' | 'rev-reply';
  name: string;
  identifier: string;
}

/**
 * Reads `/rev/<name>/<identifier>` (from a Rev link) or
 * `/rev-reply/<name>/<identifier>` (from a reply alert) out of a path.
 */
export function parseRevLinkPath(pathname: string): RevLinkPath | null {
  const match = pathname.match(/^\/(rev|rev-reply)\/([^/]+)\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const name = decodeURIComponent(match[2]).trim();
    const identifier = decodeURIComponent(match[3]).trim();
    return name && identifier
      ? { kind: match[1] as RevLinkPath['kind'], name, identifier }
      : null;
  } catch {
    return null;
  }
}

/** Everything a Rev published, for deleting it. */
export function revResources(
  document: Pick<
    RevDocument,
    'name' | 'media' | 'poster' | 'drawing' | 'layers'
  >,
  identifier: string
): { name: string; service: string; identifier: string }[] {
  const photos = document.layers.flatMap((layer) =>
    layer.type === 'image'
      ? [
          {
            name: document.name,
            service: 'IMAGE',
            identifier: layer.identifier,
          },
        ]
      : []
  );
  const drawing = document.drawing
    ? [
        {
          name: document.name,
          service: 'IMAGE',
          identifier: document.drawing.identifier,
        },
      ]
    : [];
  return [
    { name: document.name, service: 'DOCUMENT', identifier },
    {
      name: document.name,
      service: document.media.service,
      identifier: document.media.identifier,
    },
    {
      name: document.name,
      service: 'IMAGE',
      identifier: document.poster.identifier,
    },
    ...drawing,
    ...photos,
  ];
}
