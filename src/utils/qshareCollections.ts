/**
 * Q-Share+ collections, read the way Q-Share+ 1.0.1 reads them
 * (utils/collections.ts in its repo). A collection is one DOCUMENT
 * `qshare_collection_<slug>_<uid>` whose JSON lists shares by publisher name
 * and metadata identifier, with optional folders (a tree, at most 5 deep and
 * 200 in all), covers (THUMBNAILs), a `space` (the look it opens in, which
 * its folders take too), `itemCovers` (pictures its owner chose for some of
 * its shares) and `deleted`. The same links and data will serve Q-Share once
 * Q-Share+ is merged into it: only the app name in the link changes.
 */

export const QSHARE_COLLECTION_PREFIX = 'qshare_collection_';

export const QSHARE_SPACES = ['music', 'cinema', 'library', 'album'] as const;
export type QShareSpace = (typeof QSHARE_SPACES)[number] | 'standard';

const TITLE_MAX = 50;
const DESCRIPTION_MAX = 150;
const MAX_FOLDER_DEPTH = 5;
const MAX_FOLDERS = 200;
const MAX_ITEM_COVERS = 1000;
const IDENTIFIER_MAX = 64;

/** A share in a collection, or a cover: a name and an identifier. */
export interface QShareRef {
  name: string;
  identifier: string;
}

export interface QShareCollectionFolder {
  id: string;
  title: string;
  description: string;
  cover: QShareRef | null;
  items: QShareRef[];
  folders: QShareCollectionFolder[];
}

export interface QShareItemCover extends QShareRef {
  cover: QShareRef;
  /** How the owner cut it; left out, the look's own shape. */
  shape?: 'portrait' | 'landscape';
}

export interface QShareCollection {
  title: string;
  description: string;
  items: QShareRef[];
  folders: QShareCollectionFolder[];
  cover: QShareRef | null;
  /** A look this version knows, or "standard" for none or any other. */
  space: QShareSpace;
  itemCovers: QShareItemCover[];
  /** Republished empty by Delete: its title stays, its shares are still on QDN. */
  deleted: boolean;
  /** On a copy of someone else's collection. */
  copiedFrom: { name: string; title: string } | null;
  /** ms */
  updated: number;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function parseRef(value: unknown): QShareRef | null {
  if (!value || typeof value !== 'object') return null;
  const ref = value as Record<string, unknown>;
  if (typeof ref.name !== 'string' || !ref.name) return null;
  if (typeof ref.identifier !== 'string' || !ref.identifier) return null;
  return { name: ref.name, identifier: ref.identifier };
}

/** A cover is a THUMBNAIL with a QDN-sized identifier; anything else is none. */
function parseCover(value: unknown): QShareRef | null {
  const ref = parseRef(value);
  if (!ref || (value as { service?: unknown }).service !== 'THUMBNAIL') {
    return null;
  }
  return ref.identifier.length <= IDENTIFIER_MAX ? ref : null;
}

function refKey(ref: QShareRef): string {
  return `${ref.name}\u0000${ref.identifier}`;
}

function parseItems(value: unknown): QShareRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: QShareRef[] = [];
  for (const raw of value) {
    const item = parseRef(raw);
    if (!item || seen.has(refKey(item))) continue;
    seen.add(refKey(item));
    out.push(item);
  }
  return out;
}

function parseFolders(
  value: unknown,
  depth: number,
  seen: Set<string>
): QShareCollectionFolder[] {
  if (!Array.isArray(value) || depth > MAX_FOLDER_DEPTH) return [];
  const out: QShareCollectionFolder[] = [];
  for (const raw of value) {
    if (seen.size >= MAX_FOLDERS) break;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const folder = raw as Record<string, unknown>;
    if (typeof folder.id !== 'string' || !folder.id || seen.has(folder.id)) {
      continue;
    }
    if (typeof folder.title !== 'string') continue;
    seen.add(folder.id);
    out.push({
      id: folder.id,
      title: text(folder.title, TITLE_MAX),
      description: text(folder.description, DESCRIPTION_MAX),
      cover: parseCover(folder.cover),
      items: parseItems(folder.items),
      folders: parseFolders(folder.folders, depth + 1, seen),
    });
  }
  return out;
}

function parseItemCovers(value: unknown): QShareItemCover[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: QShareItemCover[] = [];
  for (const raw of value) {
    if (out.length >= MAX_ITEM_COVERS) break;
    const item = parseRef(raw);
    const cover = parseCover((raw as { cover?: unknown } | null)?.cover);
    if (!item || !cover || seen.has(refKey(item))) continue;
    seen.add(refKey(item));
    const shape = (raw as { shape?: unknown }).shape;
    out.push({
      ...item,
      cover,
      ...(shape === 'portrait' || shape === 'landscape' ? { shape } : {}),
    });
  }
  return out;
}

function timestamp(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

/**
 * A collection body read from QDN (an object or its JSON text), or null for
 * anything that isn't one. Bad entries are dropped, not the whole collection.
 */
export function parseQShareCollection(raw: unknown): QShareCollection | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.title !== 'string' || !Array.isArray(body.items)) return null;
  if (timestamp(body.version) < 1) return null;
  const space = (QSHARE_SPACES as readonly unknown[]).includes(body.space)
    ? (body.space as QShareSpace)
    : 'standard';
  const source = parseRef(body.copiedFrom);
  return {
    title: text(body.title, TITLE_MAX),
    description: text(body.description, DESCRIPTION_MAX),
    items: parseItems(body.items),
    folders: parseFolders(body.folders, 1, new Set()),
    cover: parseCover(body.cover),
    space,
    itemCovers: parseItemCovers(body.itemCovers),
    deleted: body.deleted === true,
    copiedFrom: source
      ? {
          name: source.name,
          title: text(
            (body.copiedFrom as { title?: unknown }).title,
            TITLE_MAX
          ),
        }
      : null,
    updated: timestamp(body.updated) || timestamp(body.created),
  };
}

/** The collection itself, or one of its folders: what a link opens. */
export interface QShareCollectionPlace {
  /** Null on the collection's own page. */
  folder: QShareCollectionFolder | null;
  /** Folder titles from the collection down to this folder's parent. */
  trail: string[];
  /** Never empty. */
  title: string;
  description: string;
  /** This place's own cover: a folder doesn't take the collection's. */
  cover: QShareRef | null;
  /** Shares directly here. */
  items: QShareRef[];
  /** Folders directly here. */
  folders: QShareCollectionFolder[];
  /** Shares here and in every folder below, each once. */
  shareCount: number;
}

/** Shares in a collection or folder and every folder below it, each once. */
export function countQShareShares(
  container: { items: QShareRef[]; folders: QShareCollectionFolder[] },
  seen = new Set<string>()
): number {
  for (const item of container.items) seen.add(refKey(item));
  for (const folder of container.folders) countQShareShares(folder, seen);
  return seen.size;
}

function findFolder(
  folders: QShareCollectionFolder[],
  id: string,
  above: string[] = []
): { folder: QShareCollectionFolder; trail: string[] } | null {
  for (const folder of folders) {
    if (folder.id === id) return { folder, trail: above };
    const found = findFolder(folder.folders, id, [...above, folder.title]);
    if (found) return found;
  }
  return null;
}

/** The place a link opens; null for a folder the collection no longer has. */
export function qshareCollectionPlace(
  collection: QShareCollection,
  folderId?: string | null
): QShareCollectionPlace | null {
  if (folderId) {
    const found = findFolder(collection.folders, folderId);
    if (!found) return null;
    const { folder, trail } = found;
    return {
      folder,
      trail: [collection.title || 'Collection', ...trail],
      title: folder.title || 'Folder',
      description: folder.description,
      cover: folder.cover,
      items: folder.items,
      folders: folder.folders,
      shareCount: countQShareShares(folder),
    };
  }
  return {
    folder: null,
    trail: [],
    title: collection.title || 'Collection',
    description: collection.description,
    cover: collection.cover,
    items: collection.items,
    folders: collection.folders,
    shareCount: countQShareShares(collection),
  };
}

/** The picture the owner chose for this share in this collection, if any. */
export function qshareItemCover(
  collection: Pick<QShareCollection, 'itemCovers'>,
  item: QShareRef
): QShareItemCover | null {
  return (
    collection.itemCovers.find(
      (entry) =>
        entry.name === item.name && entry.identifier === item.identifier
    ) || null
  );
}

/**
 * A title for a share whose details can't be read, from its identifier, as
 * Q-Share+ does: `qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata` reads
 * "arctic monkeys am 2013".
 */
export function qshareTitleFromIdentifier(identifier: string): string {
  const slug = identifier
    .replace(/^qshare_file_/, '')
    .replace(/_metadata$/, '')
    .replace(/_[^_]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return slug || 'Shared file';
}

/** Where the node serves a cover or a share's thumbnail. */
export function qshareThumbnailUrl(ref: QShareRef): string {
  return `/arbitrary/THUMBNAIL/${encodeURIComponent(ref.name)}/${encodeURIComponent(ref.identifier)}`;
}

/**
 * A `qortal://APP/…` link into the same app the post linked: the name raw,
 * with only spaces as %20. Hub never decodes it, and Q-Share+ must be
 * written with a literal `+` to open.
 */
function appLink(app: string, path: string): string {
  return `qortal://APP/${app.replace(/ /g, '%20')}/${path}`;
}

export function qshareShareLink(app: string, share: QShareRef): string {
  return appLink(
    app,
    `share/${encodeURIComponent(share.name)}/${encodeURIComponent(share.identifier)}`
  );
}

export function qshareFolderLink(
  app: string,
  collection: QShareRef,
  folderId: string
): string {
  return appLink(
    app,
    `collection/${encodeURIComponent(collection.name)}/${encodeURIComponent(collection.identifier)}/folder/${encodeURIComponent(folderId)}`
  );
}
