import { decodeLinkPart } from './qtubeLinks';
import {
  QSHARE_COLLECTION_PREFIX,
  parseQShareCollection,
  qshareThumbnailUrl,
  type QShareCollection,
} from './qshareCollections';

/**
 * Deep links into other Q-Apps that Torq shows as their own cards, and the
 * public QDN data behind them. Each app's link format and data layout comes
 * from its source (Q-Share main 2026-06 and Q-Share+ 1.0.1, Q-Blog main
 * 2025-09 and qblog 0.5, Q-Mail 3.2.1).
 */

/** The app a Q-Share link opens. Q-Share+ was merged into Q-Share. */
export type QShareApp = 'Q-Share';

export type RichQAppLink =
  | {
      kind: 'qshare-share';
      url: string;
      app: QShareApp;
      name: string;
      identifier: string;
    }
  | { kind: 'qshare-channel'; url: string; app: QShareApp; name: string }
  | {
      kind: 'qshare-collection';
      url: string;
      app: QShareApp;
      name: string;
      identifier: string;
      /** A folder of the collection, or null for the collection itself. */
      folderId: string | null;
    }
  | {
      kind: 'qblog-post';
      url: string;
      user: string;
      blog: string;
      postId: string;
    }
  | { kind: 'qblog-blog'; url: string; user: string; blog: string }
  | { kind: 'qblog-user'; url: string; user: string }
  | { kind: 'qmail-to'; url: string; name: string }
  | { kind: 'qfund'; url: string; name: string; identifier: string }
  | { kind: 'qasset'; url: string; assetId: number; trade: boolean }
  | { kind: 'qpodcast'; url: string; name: string; episodeId: string }
  | { kind: 'music-song'; url: string; name: string; identifier: string }
  | {
      kind: 'music-playlist';
      url: string;
      name: string;
      identifier: string;
    }
  | {
      kind: 'qshop-product';
      url: string;
      /** As the link names it: Q-Shop or Q-Shop+. */
      app: string;
      user: string;
      storeId: string;
      productId: string;
      catalogueId: string;
    }
  | {
      kind: 'qshop-store';
      url: string;
      app: string;
      user: string;
      storeId: string;
    }
  | {
      kind: 'qshop-collection';
      url: string;
      app: string;
      user: string;
      storeId: string;
      collectionId: string;
    }
  | { kind: 'qshop-name'; url: string; app: string; name: string };

const APP_LINK_RE = /^qortal:\/\/APP\/([^/?#\s]+)(?:\/([^?#\s]*))?/i;
/** Q-Shop, its Q-Shop+ build, and older names for the same app. */
const QSHOP_APPS = new Set(['q-shop', 'q-shop+', 'qshops', 'q-store']);
const QBLOG_RESERVED = new Set([
  'post',
  'profile',
  'favorites',
  'subscriptions',
  'bookmarks',
  'changelog',
  'rating',
  'settings',
]);

function stripTrailing(url: string): string {
  return url.trim().replace(/[.,;:!?)\]]+$/, '');
}

export function parseRichQAppLink(input: string): RichQAppLink | null {
  const url = stripTrailing(String(input || ''));
  const match = url.match(APP_LINK_RE);
  if (!match) return null;
  const app = decodeLinkPart(match[1]).toLowerCase();
  const parts = (match[2] || '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodeLinkPart(part).trim());

  // Q-Share+ was merged into Q-Share, routes and collections alike, so its
  // links show as Q-Share and open there.
  if (app === 'q-share' || app === 'qshare' || app === 'q-share+') {
    const shareApp: QShareApp = 'Q-Share';
    const shareUrl =
      app === 'q-share+'
        ? url.replace(/^(qortal:\/\/APP\/)[^/?#\s]+/i, '$1Q-Share')
        : url;
    if (parts[0] === 'share' && parts[1] && parts[2]) {
      const identifier = parts[2].endsWith('_metadata')
        ? parts[2]
        : `${parts[2]}_metadata`;
      return {
        kind: 'qshare-share',
        url: shareUrl,
        app: shareApp,
        name: parts[1],
        identifier,
      };
    }
    if (parts[0] === 'channel' && parts[1]) {
      return {
        kind: 'qshare-channel',
        url: shareUrl,
        app: shareApp,
        name: parts[1],
      };
    }
    if (
      parts[0] === 'collection' &&
      parts[1] &&
      parts[2]?.startsWith(QSHARE_COLLECTION_PREFIX)
    ) {
      return {
        kind: 'qshare-collection',
        url: shareUrl,
        app: shareApp,
        name: parts[1],
        identifier: parts[2],
        folderId: parts[3] === 'folder' && parts[4] ? parts[4] : null,
      };
    }
    return null;
  }

  if (app === 'q-blog' || app === 'qblog') {
    const [user, blog, postId] = parts;
    if (!user || QBLOG_RESERVED.has(user.toLowerCase())) return null;
    if (blog === 'blogs' || !blog) return { kind: 'qblog-user', url, user };
    if (postId) return { kind: 'qblog-post', url, user, blog, postId };
    return { kind: 'qblog-blog', url, user, blog };
  }

  if ((app === 'q-mail' || app === 'qmails') && parts[0] === 'to' && parts[1]) {
    return { kind: 'qmail-to', url, name: parts[1] };
  }

  if (app === 'q-fund' || app === 'qfunds' || app === 'qm-fund') {
    if (parts[0] === 'crowdfund' && parts[1] && parts[2]) {
      return { kind: 'qfund', url, name: parts[1], identifier: parts[2] };
    }
    return null;
  }

  if (app === 'q-assets' || app === 'qassets') {
    const view = (parts[0] || '').toLowerCase();
    const assetId = Number(parts[1]);
    if (
      ['assetexplorer', 'assets', 'trade', 'assetdata'].includes(view) &&
      /^\d+$/.test(parts[1] || '') &&
      Number.isSafeInteger(assetId)
    ) {
      return { kind: 'qasset', url, assetId, trade: view === 'trade' };
    }
    return null;
  }

  if (app === 'q-podcasts' && parts[0] === 'e' && parts[1]) {
    const [name, episodeId] = parts[1].split('::');
    if (name && episodeId) {
      return { kind: 'qpodcast', url, name, episodeId };
    }
    return null;
  }

  if (
    (app === 'ear-bump' || app === 'earbump') &&
    parts[0] === 'playlists' &&
    parts[1] &&
    parts[2]
  ) {
    return {
      kind: 'music-playlist',
      url,
      name: parts[1],
      identifier: parts[2],
    };
  }

  if (app === 'q-music') {
    if (parts[0] === 'songs' && parts[1] && parts[2]) {
      return { kind: 'music-song', url, name: parts[1], identifier: parts[2] };
    }
    if (parts.length === 2 && parts[1].includes('playlist')) {
      return {
        kind: 'music-playlist',
        url,
        name: parts[0],
        identifier: parts[1],
      };
    }
    return null;
  }

  if (QSHOP_APPS.has(app)) {
    // Q-Shop+ writes its name with a literal `+`, so links name the build to open.
    const shopApp = decodeLinkPart(match[1]);
    // A name for sale: Q-Shop+ matches `/names/<name>` before any shop.
    if (parts[0]?.toLowerCase() === 'names') {
      return parts[1]
        ? { kind: 'qshop-name', url, app: shopApp, name: parts[1] }
        : null;
    }
    const [user, storeId, productId, catalogueId] = parts;
    if (!user || !storeId?.startsWith('q-store-')) return null;
    if (productId && catalogueId) {
      return {
        kind: 'qshop-product',
        url,
        app: shopApp,
        user,
        storeId,
        productId,
        catalogueId,
      };
    }
    // Q-Shop+ opens a shop on one of its collections with `?collection=<id>`.
    const collection = /[?&]collection=([^&#\s]+)/.exec(url);
    const collectionId = collection ? decodeLinkPart(collection[1]).trim() : '';
    if (collectionId) {
      return {
        kind: 'qshop-collection',
        url,
        app: shopApp,
        user,
        storeId,
        collectionId,
      };
    }
    return { kind: 'qshop-store', url, app: shopApp, user, storeId };
  }

  return null;
}

export function isRichQAppLink(url: string): boolean {
  return parseRichQAppLink(url) !== null;
}

// ---------------------------------------------------------------------------
// Data

type SearchRow = {
  name?: string;
  identifier?: string;
  service?: string;
  size?: number;
  created?: number;
  updated?: number;
  metadata?: {
    title?: string;
    description?: string;
    category?: string;
    categoryName?: string;
    tags?: string[];
  } | null;
};

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export function resetRichQAppCache() {
  cache.clear();
}

async function searchCore(
  params: Record<string, string>
): Promise<SearchRow[]> {
  const query = new URLSearchParams({ excludeblocked: 'true', ...params });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data) ? (data as SearchRow[]) : [];
}

async function exactRow(
  service: string,
  name: string,
  identifier: string
): Promise<SearchRow | null> {
  const rows = await searchCore({
    service,
    identifier,
    name,
    exactmatchnames: 'true',
    includemetadata: 'true',
    limit: '5',
    reverse: 'true',
  });
  return (
    rows.find(
      (row) =>
        row.identifier === identifier &&
        (row.name || '').toLowerCase() === name.toLowerCase()
    ) || null
  );
}

const UNAVAILABLE_RETRIES = [2500, 5000];

/**
 * A resource's JSON. The node answers "Data unavailable" (error 1401) while it
 * fetches a resource it has not stored yet, so that answer is retried twice.
 */
async function rawJson<T>(
  service: string,
  name: string,
  identifier: string
): Promise<T | null> {
  const url = `/arbitrary/${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url);
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const downloading =
      !response.ok &&
      (parsed as { error?: unknown } | null)?.error === 1401 &&
      attempt < UNAVAILABLE_RETRIES.length;
    if (downloading) {
      await new Promise((resolve) =>
        setTimeout(resolve, UNAVAILABLE_RETRIES[attempt])
      );
      continue;
    }
    if (!response.ok) return null;
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  }
}

function stripMetaPrefix(description?: string): string {
  return (description || '').replace(/^\*\*[^*]*\*\*/, '').trim();
}

const QSHARE_CATEGORIES: Record<string, string> = {
  '1': 'Software',
  '2': 'Gaming',
  '3': 'Audio',
  '4': 'Video',
  '5': 'Image',
  '6': 'Document',
  '7': 'Book',
  '99': 'Other',
  '101': 'Operating System',
  '102': 'Application',
  '103': 'Source Code',
  '301': 'Music',
  '302': 'Podcast',
  '303': 'Audiobook',
  '401': 'Movie',
  '402': 'TV Show',
  '501': 'Photo',
  '502': 'Artwork',
  '601': 'PDF',
  '602': 'Word Document',
  '603': 'Spreadsheet',
  '604': 'Presentation',
  '701': 'Fiction',
  '702': 'Non-fiction',
};

export interface QShareFile {
  filename: string;
  size: number;
  mimeType: string;
  /** Where the file lives: a FILE resource. */
  name?: string;
  identifier?: string;
}

export interface QShareDetails {
  deleted: boolean;
  title: string;
  description: string;
  category: string;
  files: QShareFile[];
  totalSize: number;
  date: number;
  thumbnail?: string;
}

export function loadQShareShare(
  name: string,
  identifier: string
): Promise<QShareDetails | null> {
  return cached(`qshare:${name}:${identifier}`, async () => {
    const row = await exactRow('DOCUMENT', name, identifier);
    if (!row) return null;
    const date = row.updated || row.created || 0;
    if (row.size === 32 || row.metadata?.title === 'deleted') {
      return {
        deleted: true,
        title: '',
        description: '',
        category: '',
        files: [],
        totalSize: 0,
        date,
      };
    }
    const data = await rawJson<QShareBody>('DOCUMENT', name, identifier);
    const files = qshareFiles(data);
    return {
      deleted: false,
      title:
        (typeof data?.title === 'string' && data.title) ||
        row.metadata?.title ||
        'Shared file',
      description: (
        (typeof data?.fullDescription === 'string' && data.fullDescription) ||
        stripMetaPrefix(row.metadata?.description)
      ).trim(),
      category: qshareCategory(data),
      files,
      totalSize: files.reduce((sum, file) => sum + file.size, 0),
      date,
      thumbnail: qshareThumbnail(data),
    };
  });
}

/** A share's JSON as Q-Share and Q-Share+ write it: other people's, so checked field by field. */
type QShareBody = {
  title?: unknown;
  fullDescription?: unknown;
  category?: unknown;
  subcategory?: unknown;
  files?: unknown;
  videoImage?: unknown;
  /** Q-Share+: a THUMBNAIL `qshare_thumb_…` made for the share. */
  thumbnail?: unknown;
};

function qshareFiles(data: QShareBody | null): QShareFile[] {
  if (!Array.isArray(data?.files)) return [];
  return data.files
    .filter(
      (file): file is Record<string, unknown> =>
        Boolean(file) && typeof file === 'object'
    )
    .map((file) => {
      const field = (key: string) =>
        typeof file[key] === 'string' ? (file[key] as string) : '';
      // Files are FILE resources; a share that names another service
      // gets no link, so a card never reads anything else of the node's.
      const located =
        (file.service === undefined || file.service === 'FILE') &&
        field('name') &&
        field('identifier');
      return {
        filename: field('filename') || 'file',
        size: Number(file.size) || 0,
        mimeType: field('mimetype') || field('mimeType'),
        ...(located
          ? { name: field('name'), identifier: field('identifier') }
          : {}),
      };
    });
}

function qshareCategory(data: QShareBody | null): string {
  const top = QSHARE_CATEGORIES[String(data?.category ?? '')];
  const sub = QSHARE_CATEGORIES[String(data?.subcategory ?? '')];
  return [top, sub].filter(Boolean).join(' › ');
}

function qshareThumbnail(data: QShareBody | null): string | undefined {
  const made = data?.thumbnail as Record<string, unknown> | undefined;
  if (
    made &&
    made.service === 'THUMBNAIL' &&
    typeof made.name === 'string' &&
    made.name &&
    typeof made.identifier === 'string' &&
    made.identifier &&
    made.identifier.length <= 64
  ) {
    return qshareThumbnailUrl({ name: made.name, identifier: made.identifier });
  }
  const image = typeof data?.videoImage === 'string' ? data.videoImage : '';
  // Torq's own shares keep a thumbnail link: qortal://IMAGE/{name}/{id}.
  if (image.startsWith('qortal://')) {
    return `/arbitrary/${image.replace(/^qortal:\/\//, '')}`;
  }
  return image.startsWith('data:image/') ? image : undefined;
}

/** Where the node serves one of a share's files, or null when it names none. */
export function qshareFileUrl(file: QShareFile): string | null {
  return file.name && file.identifier
    ? `/arbitrary/FILE/${encodeURIComponent(file.name)}/${encodeURIComponent(file.identifier)}`
    : null;
}

export function loadQShareCollection(
  name: string,
  identifier: string
): Promise<QShareCollection | null> {
  return cached(`qshare-collection:${name}:${identifier}`, async () =>
    parseQShareCollection(await rawJson('DOCUMENT', name, identifier))
  );
}

/** What a collection card shows of one of its shares. */
export interface QShareSharePreview {
  title: string;
  category: string;
  files: QShareFile[];
  thumbnail?: string;
}

/**
 * One share of a collection: its JSON alone, one request. A share removed
 * from QDN (its JSON replaced by a delete marker) or not a share at all is
 * null, as is one the node can't serve right now.
 */
export function loadQShareSharePreview(
  name: string,
  identifier: string
): Promise<QShareSharePreview | null> {
  return cached(`qshare-preview:${name}:${identifier}`, async () => {
    const data = await rawJson<QShareBody>('DOCUMENT', name, identifier);
    if (!data || typeof data.title !== 'string' || !Array.isArray(data.files)) {
      return null;
    }
    // Some removals retitle the share "deleted" as well.
    if (/^deleted$/i.test(data.title.trim())) return null;
    return {
      title: data.title.trim() || 'Shared file',
      category: qshareCategory(data),
      files: qshareFiles(data),
      thumbnail: qshareThumbnail(data),
    };
  });
}

export function loadQShareChannel(name: string): Promise<{ shares: number }> {
  return cached(`qshare-channel:${name}`, async () => {
    const rows = await searchCore({
      service: 'DOCUMENT',
      identifier: 'qshare_file_',
      prefix: 'true',
      name,
      exactmatchnames: 'true',
      limit: '0',
    });
    return {
      shares: rows.filter(
        (row) => row.identifier?.endsWith('_metadata') && row.size !== 32
      ).length,
    };
  });
}

/** Q-Blog stores the first 180 characters; mark a cut one as cut. */
function clippedExcerpt(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 170 || /[.!?…"')\]]$/.test(trimmed)) return trimmed;
  return `${trimmed.replace(/\s+\S*$/, '')}…`;
}

export interface QBlogPostDetails {
  title: string;
  description: string;
  blogTitle: string;
  category: string;
  date: number;
  cover?: string;
  media: { text: boolean; image: boolean; video: boolean; audio: boolean };
}

export function qblogPostIdentifier(blog: string, postId: string): string {
  return postId.includes('-post-') ? postId : `q-blog-${blog}-post-${postId}`;
}

type QBlogBlock = {
  type?: string;
  content?: unknown;
};

function firstImage(blocks: QBlogBlock[] | undefined): string | undefined {
  for (const block of blocks || []) {
    if (block?.type !== 'image') continue;
    const image = (block.content as { image?: unknown } | undefined)?.image;
    if (typeof image === 'string' && image.startsWith('data:image/')) {
      return image;
    }
  }
  return undefined;
}

export function loadQBlogPost(
  user: string,
  blog: string,
  postId: string
): Promise<QBlogPostDetails | null> {
  const identifier = qblogPostIdentifier(blog, postId);
  const blogId = postId.includes('-post-')
    ? postId.slice(0, postId.indexOf('-post-'))
    : `q-blog-${blog}`;
  return cached(`qblog-post:${user}:${identifier}`, async () => {
    const [row, blogRow] = await Promise.all([
      exactRow('BLOG_POST', user, identifier),
      exactRow('BLOG', user, blogId),
    ]);
    if (!row) return null;
    const flags = (row.metadata?.tags || []).find((tag) =>
      /^[tvai](\s*,\s*[tvai])*$/.test(tag)
    );
    const has = (flag: string) =>
      Boolean(flags && flags.split(',').some((item) => item.trim() === flag));
    let cover: string | undefined;
    if (has('i') && (row.size || 0) < 600_000) {
      const data = await rawJson<{ postContent?: QBlogBlock[] }>(
        'BLOG_POST',
        user,
        identifier
      );
      cover = firstImage(data?.postContent);
    }
    return {
      title: row.metadata?.title || 'Blog post',
      description: clippedExcerpt(row.metadata?.description || ''),
      blogTitle: blogRow?.metadata?.title || blog,
      category: row.metadata?.categoryName || '',
      date: row.updated || row.created || 0,
      cover,
      media: {
        text: has('t'),
        image: has('i'),
        video: has('v'),
        audio: has('a'),
      },
    };
  });
}

export interface QBlogBlogDetails {
  title: string;
  description: string;
  category: string;
  posts: number;
}

export function loadQBlogBlog(
  user: string,
  blog: string
): Promise<QBlogBlogDetails | null> {
  const blogId = `q-blog-${blog}`;
  return cached(`qblog-blog:${user}:${blogId}`, async () => {
    const [row, posts] = await Promise.all([
      exactRow('BLOG', user, blogId),
      searchCore({
        service: 'BLOG_POST',
        identifier: `${blogId}-post-`,
        prefix: 'true',
        name: user,
        exactmatchnames: 'true',
        limit: '0',
      }),
    ]);
    if (!row) return null;
    const data = await rawJson<{ description?: string }>('BLOG', user, blogId);
    return {
      title: row.metadata?.title || blog,
      description: data?.description || row.metadata?.description || '',
      category: row.metadata?.categoryName || '',
      posts: posts.filter((item) =>
        item.identifier?.startsWith(`${blogId}-post-`)
      ).length,
    };
  });
}

export function loadQBlogUser(
  user: string
): Promise<{ blogs: Array<{ title: string; identifier: string }> }> {
  return cached(`qblog-user:${user}`, async () => {
    const rows = await searchCore({
      service: 'BLOG',
      identifier: 'q-blog-',
      prefix: 'true',
      name: user,
      exactmatchnames: 'true',
      includemetadata: 'true',
      limit: '20',
    });
    return {
      blogs: rows
        .filter((row) => row.identifier?.startsWith('q-blog-'))
        .map((row) => ({
          title: row.metadata?.title || row.identifier!.slice(7),
          identifier: row.identifier!,
        })),
    };
  });
}

export interface QortalNameDetails {
  name: string;
  registered: number;
  level: number | null;
}

/** A registered name and its account level, or null if the name is unknown. */
export function loadQortalName(
  name: string
): Promise<QortalNameDetails | null> {
  return cached(`name:${name.toLowerCase()}`, async () => {
    const response = await fetch(`/names/${encodeURIComponent(name)}`);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      name?: string;
      owner?: string;
      registered?: number;
    };
    if (!data?.name) return null;
    let level: number | null = null;
    if (data.owner) {
      try {
        const account = await fetch(`/addresses/${data.owner}`);
        if (account.ok) {
          const info = (await account.json()) as { level?: number };
          level = typeof info.level === 'number' ? info.level : null;
        }
      } catch {
        level = null;
      }
    }
    return {
      name: data.name,
      registered: Number(data.registered) || 0,
      level,
    };
  });
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function primaryName(address?: string): Promise<string> {
  if (!address) return '';
  const data = await getJson<{ name?: string }>(`/names/primary/${address}`);
  return data?.name || '';
}

/** Recent average; Q-Fund's own "1 block = 1 minute" runs about 20% short. */
const SECONDS_PER_BLOCK = 72.8;

export interface QFundDetails {
  title: string;
  description: string;
  cover?: string;
  creator: string;
  created: number;
  goal: number;
  raised: number;
  donors: number;
  status: 'active' | 'deploying' | 'ended';
  secondsLeft: number | null;
}

export function loadQFund(
  name: string,
  identifier: string
): Promise<QFundDetails | null> {
  return cached(`qfund:${name}:${identifier}`, async () => {
    const data = await rawJson<{
      title?: string;
      description?: string;
      coverImage?: string;
      createdAt?: number;
      deployedAT?: {
        aTAddress?: string;
        goalValue?: number | string;
        creatorAddress?: string;
      };
    }>('DOCUMENT', name, identifier);
    if (!data) return null;
    const at = data.deployedAT?.aTAddress || '';
    const goal = Number(data.deployedAT?.goalValue) || 0;
    let status: QFundDetails['status'] = 'deploying';
    let secondsLeft: number | null = null;
    let raised = 0;
    let donors = 0;
    if (at) {
      const [state, height, payments] = await Promise.all([
        getJson<{ isFinished?: boolean; sleepUntilHeight?: number }>(
          `/at/${at}`
        ),
        getJson<number>('/blocks/height'),
        getJson<
          Array<{
            recipient?: string;
            creatorAddress?: string;
            amount?: string;
          }>
        >(
          `/transactions/search?txType=PAYMENT&address=${at}&confirmationStatus=BOTH&limit=0`
        ),
      ]);
      if (state?.isFinished) status = 'ended';
      else if (state?.sleepUntilHeight) {
        status = 'active';
        if (typeof height === 'number') {
          secondsLeft = Math.max(
            0,
            (state.sleepUntilHeight - height) * SECONDS_PER_BLOCK
          );
        }
      }
      const gifts = (payments || []).filter((tx) => tx.recipient === at);
      raised = gifts.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
      donors = new Set(gifts.map((tx) => tx.creatorAddress)).size;
    }
    return {
      title: data.title || 'Crowdfund',
      description: (data.description || '').slice(0, 400),
      cover: data.coverImage?.startsWith('data:image/')
        ? data.coverImage
        : undefined,
      creator: name,
      created: Number(data.createdAt) || 0,
      goal,
      raised,
      donors,
      status,
      secondsLeft,
    };
  });
}

export interface QAssetDetails {
  id: number;
  name: string;
  description: string;
  supply: number;
  divisible: boolean;
  unspendable: boolean;
  holders: number | null;
  issuer: string;
  issued: number;
  lastPrice: number | null;
  lowestAsk: number | null;
  avatar?: string;
}

export function loadQAsset(assetId: number): Promise<QAssetDetails | null> {
  return cached(`qasset:${assetId}`, async () => {
    const info = await getJson<{
      assetId?: number;
      name?: string;
      description?: string;
      quantity?: number;
      isDivisible?: boolean;
      isUnspendable?: boolean;
      owner?: string;
    }>(`/assets/info?assetId=${assetId}`);
    if (!info?.name) return null;
    const [holders, trades, asks, issue] = await Promise.all([
      assetId === 0
        ? Promise.resolve(null)
        : getJson<unknown[]>(
            `/assets/balances?assetid=${assetId}&excludeZero=true&limit=0`
          ),
      getJson<Array<{ amount?: string; otherAmount?: string }>>(
        `/assets/trades/recent?assetid=${assetId}&otherassetid=0&limit=1`
      ),
      getJson<Array<{ price?: string }>>(`/assets/orderbook/${assetId}/0`),
      getJson<Array<{ creatorAddress?: string; timestamp?: number }>>(
        `/assets/transactions/${assetId}?confirmationStatus=CONFIRMED&limit=1`
      ),
    ]);
    const issuer = await primaryName(issue?.[0]?.creatorAddress || info.owner);
    const trade = trades?.[0];
    const lastPrice =
      trade && Number(trade.amount) > 0
        ? Number(trade.otherAmount) / Number(trade.amount)
        : null;
    const askPrices = (asks || [])
      .map((order) => Number(order.price))
      .filter((price) => Number.isFinite(price) && price > 0);
    return {
      id: assetId,
      name: info.name,
      description: info.description || '',
      supply: (Number(info.quantity) || 0) / 1e8,
      divisible: Boolean(info.isDivisible),
      unspendable: Boolean(info.isUnspendable),
      holders: Array.isArray(holders) ? holders.length : null,
      issuer,
      issued: issue?.[0]?.timestamp || 0,
      lastPrice,
      lowestAsk: askPrices.length ? Math.min(...askPrices) : null,
      avatar: issuer
        ? `/arbitrary/IMAGE/${encodeURIComponent(issuer)}/${encodeURIComponent(`asset${assetId}_${info.name}_aavatar`)}`
        : undefined,
    };
  });
}

export interface AudioRef {
  name: string;
  service: string;
  identifier: string;
  filename?: string;
}

export interface QPodcastDetails {
  title: string;
  description: string;
  category: string;
  date: number;
  audio?: AudioRef;
  thumbnail?: string;
}

export function loadQPodcast(
  name: string,
  episodeId: string
): Promise<QPodcastDetails | null> {
  return cached(`qpodcast:${name}:${episodeId}`, async () => {
    const data = await rawJson<{
      title?: string;
      description?: string;
      categories?: string[];
      createdAt?: number;
      updatedAt?: number;
      audio?: AudioRef;
      thumbnail?: { service?: string; name?: string; identifier?: string };
    }>('PODCAST', name, `qpodcasts-episode-${episodeId}-meta`);
    if (!data) return null;
    const thumb = data.thumbnail;
    return {
      title: data.title || 'Podcast episode',
      description: data.description || '',
      category: data.categories?.[0] || '',
      date: Number(data.updatedAt || data.createdAt) || 0,
      audio: data.audio?.identifier
        ? { ...data.audio, name: data.audio.name || name }
        : undefined,
      thumbnail: thumb?.identifier
        ? `/arbitrary/${thumb.service || 'IMAGE'}/${encodeURIComponent(thumb.name || name)}/${encodeURIComponent(thumb.identifier)}`
        : undefined,
    };
  });
}

function readSongDescription(description?: string): {
  title: string;
  author: string;
} {
  const fields: Record<string, string> = {};
  for (const part of (description || '').split(';')) {
    const [key, ...rest] = part.split('=');
    if (!key || !rest.length) continue;
    try {
      fields[key.trim()] = decodeURIComponent(rest.join('=')).trim();
    } catch {
      fields[key.trim()] = rest.join('=').trim();
    }
  }
  return { title: fields.title || '', author: fields.author || '' };
}

export interface MusicSongDetails {
  title: string;
  author: string;
  cover: string;
  audio: AudioRef;
}

export function loadMusicSong(
  name: string,
  identifier: string
): Promise<MusicSongDetails | null> {
  return cached(`song:${name}:${identifier}`, async () => {
    const row = await exactRow('AUDIO', name, identifier);
    if (!row) return null;
    const meta = readSongDescription(row.metadata?.description);
    return {
      title: meta.title || row.metadata?.title || 'Song',
      author: meta.author || name,
      cover: `/arbitrary/THUMBNAIL/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`,
      audio: { name, service: 'AUDIO', identifier },
    };
  });
}

export interface MusicPlaylistDetails {
  title: string;
  description: string;
  image?: string;
  songs: Array<AudioRef & { title: string; author: string }>;
}

export function loadMusicPlaylist(
  name: string,
  identifier: string
): Promise<MusicPlaylistDetails | null> {
  return cached(`playlist:${name}:${identifier}`, async () => {
    const data = await rawJson<{
      title?: string;
      description?: string;
      image?: string;
      songs?: Array<{
        name?: string;
        identifier?: string;
        service?: string;
        title?: string;
        author?: string;
      }>;
    }>('PLAYLIST', name, identifier);
    if (!data) return null;
    return {
      title: data.title || 'Playlist',
      description: data.description || '',
      image: data.image?.startsWith('data:image/') ? data.image : undefined,
      songs: (data.songs || [])
        .filter((song) => song.identifier && song.name)
        .map((song) => ({
          name: song.name as string,
          identifier: song.identifier as string,
          service: song.service || 'AUDIO',
          title: song.title || 'Song',
          author: song.author || '',
        })),
    };
  });
}

// Q-Shop and Q-Shop+ share one data layout (Q-Apps+ docs/apps/Q-Shop+.md,
// Data contract): a shop is STORE `q-store-general-<shortStoreId>`, its
// product list DOCUMENT `<storeId>-datacontainer`, products sit ten to a
// DOCUMENT catalogue, and reviews are DOCUMENT
// `q-store-review-<shortStoreId>-<uid>-<rating×10>`.

export interface QShopRating {
  /** 0.5 to 5 */
  average: number;
  count: number;
}

export interface QShopStoreDetails {
  title: string;
  /** The seller's short line for lists (Q-Shop+), or empty. */
  tagline: string;
  description: string;
  logo?: string;
  location: string;
  shipsTo: string;
  /** QORT, then ARRR and the shop's Q-Assets when it takes them. */
  payments: string[];
  /** Products for sale, or null when the list could not be read. */
  productCount: number | null;
  rating: QShopRating | null;
}

export interface QShopPrice {
  /** "QORT", "ARRR", a Q-Asset's name, or a currency code such as "USD". */
  currency: string;
  value: number;
  /** A shop currency (USD), not a coin: shown with its symbol. */
  fiat?: boolean;
}

export interface QShopProductDetails {
  title: string;
  description: string;
  image?: string;
  /** The QORT price first, then what else it is priced or paid in. */
  price: QShopPrice[];
  /** The price before a sale, and the percent off. */
  was?: { price: QShopPrice; percentOff: number };
  available: boolean;
  auction?: {
    start: number;
    end: number;
    startingBid: number;
  };
  storeTitle: string;
  storeLogo?: string;
  rating: QShopRating | null;
}

type QShopStore = {
  title?: string;
  description?: string;
  metaDescription?: string;
  logo?: string;
  location?: string;
  shipsTo?: string;
  shortStoreId?: string;
  supportedCoins?: string[];
  foreignCoins?: Record<string, string>;
  acceptedAssets?: Array<{ id?: number | string; name?: string }>;
};

type QShopProduct = {
  title?: string;
  description?: string;
  price?: Array<{ currency?: string; value?: number | string }>;
  priceQort?: number | string;
  fiatPrice?: { currency?: string; value?: number | string };
  compareAt?: { currency?: string; value?: number | string };
  auction?: {
    start?: number;
    end?: number;
    startingBid?: number | string;
  };
  images?: string[];
  mainImageIndex?: number;
  status?: string;
};

function shortStoreIdOf(storeId: string, store?: QShopStore | null): string {
  return (
    String(store?.shortStoreId || '').trim() ||
    storeId.replace(/^q-store-general-/, '')
  );
}

function dataImage(value: unknown): string | undefined {
  return typeof value === 'string' && value.startsWith('data:image/')
    ? value
    : undefined;
}

function loadShopJson(user: string, storeId: string) {
  return cached(`qshop-store-json:${user}:${storeId}`, () =>
    rawJson<QShopStore>('STORE', user, storeId)
  );
}

type QShopIndex = {
  products?: Record<
    string,
    { status?: string; priceQort?: number | string } | null
  >;
  deletedProducts?: Record<string, unknown> | null;
  collectionsId?: string;
};

/** The shop's product list: small, with no pictures. */
function loadShopIndex(user: string, storeId: string) {
  return cached(`qshop-index:${user}:${storeId}`, () =>
    rawJson<QShopIndex>('DOCUMENT', user, `${storeId}-datacontainer`).catch(
      () => null
    )
  );
}

/**
 * Q-Shop's rule: each reviewer counts once (their latest review) and the
 * owner's own reviews never. The stars are read from the identifier, so no
 * review is fetched. A prefix also matches `my-shop-2` for `my-shop`, so
 * the shop part is compared exactly.
 */
export function qshopRatingFromRows(
  rows: Array<{
    name?: string;
    identifier?: string;
    created?: number;
    updated?: number;
  }>,
  shortStoreId: string,
  owner: string
): QShopRating | null {
  const shop = `q-store-review-${shortStoreId}`;
  const latest = new Map<string, { rating: number; at: number }>();
  for (const row of rows) {
    const name = row.name || '';
    const parts = (row.identifier || '').split('-');
    if (!name || name === owner || parts.length < 3) continue;
    if (parts.slice(0, -2).join('-') !== shop) continue;
    const rating = Number(parts[parts.length - 1]) / 10;
    if (!Number.isFinite(rating) || rating <= 0 || rating > 5) continue;
    const at = row.updated || row.created || 0;
    const previous = latest.get(name);
    if (!previous || at > previous.at) latest.set(name, { rating, at });
  }
  if (latest.size === 0) return null;
  let sum = 0;
  latest.forEach((review) => {
    sum += review.rating;
  });
  return { average: sum / latest.size, count: latest.size };
}

function loadQShopRating(
  user: string,
  shortStoreId: string
): Promise<QShopRating | null> {
  return cached(`qshop-rating:${user}:${shortStoreId}`, async () => {
    const rows = await searchCore({
      service: 'DOCUMENT',
      identifier: `q-store-review-${shortStoreId}-`,
      prefix: 'true',
      mode: 'ALL',
      limit: '100',
      reverse: 'true',
    });
    return qshopRatingFromRows(rows, shortStoreId, user);
  });
}

/** The ids of the products for sale: not retired, not deleted. */
function productsForSale(index: unknown): string[] | null {
  if (!index || typeof index !== 'object') return null;
  const { products, deletedProducts } = index as QShopIndex;
  if (!products || typeof products !== 'object') return null;
  const deleted =
    deletedProducts && typeof deletedProducts === 'object'
      ? deletedProducts
      : {};
  return Object.entries(products)
    .filter(([id, row]) => row && row.status !== 'RETIRED' && !(id in deleted))
    .map(([id]) => id);
}

/** Products for sale: not retired, not deleted. */
export function qshopProductCount(index: unknown): number | null {
  return productsForSale(index)?.length ?? null;
}

/** What a shop takes besides QORT: ARRR with a payout address, its Q-Assets. */
function shopPayments(store: QShopStore): string[] {
  const payments = ['QORT'];
  for (const coin of store.supportedCoins || []) {
    const code = String(coin).toUpperCase();
    if (code === 'QORT' || payments.includes(code)) continue;
    if (store.foreignCoins && !store.foreignCoins[code]) continue;
    payments.push(code);
  }
  for (const asset of store.acceptedAssets || []) {
    const name = String(asset?.name || '').trim();
    if (name && !payments.includes(name)) payments.push(name);
  }
  return payments;
}

export function loadQShopStore(
  user: string,
  storeId: string
): Promise<QShopStoreDetails | null> {
  return cached(`qshop-store:${user}:${storeId}`, async () => {
    const store = await loadShopJson(user, storeId);
    if (!store) return null;
    const shortStoreId = shortStoreIdOf(storeId, store);
    const [rating, index] = await Promise.all([
      loadQShopRating(user, shortStoreId).catch(() => null),
      loadShopIndex(user, storeId),
    ]);
    const description = String(store.description || '').trim();
    const tagline = String(store.metaDescription || '').trim();
    return {
      title: String(store.title || '').trim() || storeId,
      tagline: tagline === description ? '' : tagline,
      description,
      logo: dataImage(store.logo),
      location: String(store.location || '').trim(),
      shipsTo: String(store.shipsTo || '').trim(),
      payments: shopPayments(store),
      productCount: qshopProductCount(index),
      rating,
    };
  });
}

/**
 * Q-Shop+ writes a description's videos and files into the plain text as
 * "Video: <title> (qortal://…)". A card shows the words, not those lines.
 */
export function qshopDescriptionText(description: string): string {
  return description
    .split('\n')
    .filter(
      (line) => !/^(?:Video|PDF|File): .*\(qortal:\/\/\S+\)\s*$/.test(line)
    )
    .join('\n')
    .trim();
}

function priceIn(
  currency: string,
  store: QShopStore | null
): { label: string; fiat?: boolean } | null {
  const code = currency.toUpperCase();
  if (code === 'QORT' || code === 'ARRR') return { label: code };
  const asset = /^ASSET:(\d+)$/.exec(code);
  if (asset) {
    const named = (store?.acceptedAssets || []).find(
      (item) => String(item?.id) === asset[1]
    );
    return named?.name ? { label: String(named.name) } : null;
  }
  return null;
}

export function qshopProductPrices(
  product: QShopProduct,
  store: QShopStore | null
): { price: QShopPrice[]; was?: { price: QShopPrice; percentOff: number } } {
  const coins: QShopPrice[] = [];
  for (const item of product.price || []) {
    const value = Number(item?.value);
    const currency = priceIn(String(item?.currency || ''), store);
    if (!currency || !Number.isFinite(value)) continue;
    if (coins.some((coin) => coin.currency === currency.label)) continue;
    coins.push({ currency: currency.label, value });
  }
  if (!coins.length && product.priceQort != null) {
    const value = Number(product.priceQort);
    if (Number.isFinite(value)) coins.push({ currency: 'QORT', value });
  }
  const fiatValue = Number(product.fiatPrice?.value);
  const fiatCode = String(product.fiatPrice?.currency || '').toUpperCase();
  const fiat: QShopPrice | null =
    fiatCode && Number.isFinite(fiatValue)
      ? { currency: fiatCode, value: fiatValue, fiat: true }
      : null;
  // QORT leads; a shop currency, ARRR and Q-Assets follow.
  const qort = coins.filter((coin) => coin.currency === 'QORT');
  const rest = coins.filter((coin) => coin.currency !== 'QORT');
  const price = [...qort, ...(fiat ? [fiat] : []), ...rest];

  // A sale names the price before it in the currency the price is typed in.
  const before = Number(product.compareAt?.value);
  const beforeCode = String(product.compareAt?.currency || '').toUpperCase();
  const now = price.find((item) => item.currency === beforeCode);
  if (!now || !Number.isFinite(before) || before <= now.value) {
    return { price };
  }
  return {
    price,
    was: {
      price: { ...now, value: before },
      percentOff: Math.round((1 - now.value / before) * 100),
    },
  };
}

export function loadQShopProduct(
  user: string,
  storeId: string,
  productId: string,
  catalogueId: string
): Promise<QShopProductDetails | null> {
  return cached(`qshop:${user}:${catalogueId}:${productId}`, async () => {
    const [catalogue, store] = await Promise.all([
      rawJson<{ products?: Record<string, QShopProduct> }>(
        'DOCUMENT',
        user,
        catalogueId
      ),
      loadShopJson(user, storeId),
    ]);
    const product = catalogue?.products?.[productId];
    if (!product) return null;
    const rating = await loadQShopRating(
      user,
      shortStoreIdOf(storeId, store)
    ).catch(() => null);
    const images = (product.images || []).filter((image) =>
      String(image).startsWith('data:image/')
    );
    const start = Number(product.auction?.start);
    const end = Number(product.auction?.end);
    const startingBid = Number(product.auction?.startingBid);
    const auction =
      Number.isFinite(start) && Number.isFinite(end) && end > 0
        ? {
            start,
            end,
            startingBid: Number.isFinite(startingBid) ? startingBid : 0,
          }
        : undefined;
    return {
      title: product.title || 'Product',
      description: qshopDescriptionText(product.description || ''),
      image: images[product.mainImageIndex || 0] || images[0],
      ...qshopProductPrices(product, store),
      // An auction's product is stored out of stock, so the original can't sell it at a price.
      available:
        Boolean(auction) || !product.status || product.status === 'AVAILABLE',
      auction,
      storeTitle: String(store?.title || '').trim() || storeId,
      storeLogo: dataImage(store?.logo),
      rating,
    };
  });
}

export interface QShopCollectionDetails {
  title: string;
  description: string;
  image?: string;
  /** Its products still for sale, or null when the shop's list could not be read. */
  productCount: number | null;
  /** The lowest of their QORT prices. */
  fromQort: number | null;
  storeTitle: string;
  storeLogo?: string;
  rating: QShopRating | null;
}

/**
 * One collection's products still for sale, and the lowest QORT price among
 * them, from the shop's product list (no catalogue is read).
 */
export function qshopCollectionStats(
  productIds: unknown,
  index: unknown
): { productCount: number | null; fromQort: number | null } {
  const forSale = productsForSale(index);
  const ids = Array.isArray(productIds)
    ? productIds.filter((id): id is string => typeof id === 'string')
    : [];
  if (!forSale) return { productCount: null, fromQort: null };
  const listed = new Set(forSale);
  const rows = (index as QShopIndex).products || {};
  let fromQort: number | null = null;
  let productCount = 0;
  for (const id of new Set(ids)) {
    if (!listed.has(id)) continue;
    productCount += 1;
    const price = Number(rows[id]?.priceQort);
    if (Number.isFinite(price) && price > 0) {
      fromQort = fromQort === null ? price : Math.min(fromQort, price);
    }
  }
  return { productCount, fromQort };
}

export function loadQShopCollection(
  user: string,
  storeId: string,
  collectionId: string
): Promise<QShopCollectionDetails | null> {
  return cached(
    `qshop-collection:${user}:${storeId}:${collectionId}`,
    async () => {
      const [store, index] = await Promise.all([
        loadShopJson(user, storeId),
        loadShopIndex(user, storeId),
      ]);
      const shortStoreId = shortStoreIdOf(storeId, store);
      // The product list points at the collections; older shops use the default id.
      const documentId =
        typeof index?.collectionsId === 'string' && index.collectionsId
          ? index.collectionsId
          : `q-store-collections-${shortStoreId}`;
      const [doc, rating] = await Promise.all([
        cached(`qshop-collections:${user}:${documentId}`, () =>
          rawJson<{
            collections?: Array<{
              id?: string;
              title?: string;
              description?: string;
              image?: string;
              products?: unknown;
            }>;
          }>('DOCUMENT', user, documentId)
        ),
        loadQShopRating(user, shortStoreId).catch(() => null),
      ]);
      const collection = (doc?.collections || []).find(
        (entry) => entry && entry.id === collectionId
      );
      const title = String(collection?.title || '').trim();
      if (!collection || !title) return null;
      return {
        title,
        description: String(collection.description || '').trim(),
        image: dataImage(collection.image),
        ...qshopCollectionStats(collection.products, index),
        storeTitle: String(store?.title || '').trim() || storeId,
        storeLogo: dataImage(store?.logo),
        rating,
      };
    }
  );
}

// Names for sale (Q-Shop+'s Names tab): a sale is Core's (`/names/<name>`),
// an auction is DOCUMENT `q-store-nameauction` published under the name
// itself with its terms in the metadata, and bids are the bidders' DOCUMENT
// `q-store-namebid-<uid>-<uid6>` with `bid:<amount>;to:<name>`.

export interface QShopNameAuction {
  phase: 'upcoming' | 'live' | 'ended';
  start: number;
  /** With every late-bid extension. */
  end: number;
  startingBid: number;
  /** The leading bid, or null before the first. */
  high: number | null;
  bids: number;
}

export interface QShopNameDetails {
  name: string;
  /** The seller's primary name, or their address shortened. */
  seller: string;
  sellerName: string | null;
  registered: number;
  /** Its price at a sale, or null when it isn't for sale at a price. */
  price: number | null;
  auction: QShopNameAuction | null;
  /** What is published under it, such as "a website" or "3 videos". */
  comesWith: string[];
}

type NameAuctionTerms = {
  uid: string;
  owner: string;
  start: number;
  end: number;
  startingBid: number;
  buyNow?: number;
  extendMinutes: number;
};

function isDeletedListing(metadata: SearchRow['metadata']): boolean {
  if (metadata?.title !== 'deleted') return false;
  return (
    (Array.isArray(metadata.tags) && metadata.tags.includes('deleted')) ||
    metadata.description === 'deleted'
  );
}

/** A name auction's terms from its search row, or null (Q-Shop+ names/auctions.ts). */
export function nameAuctionTerms(row: SearchRow): NameAuctionTerms | null {
  if (
    row.identifier !== 'q-store-nameauction' ||
    isDeletedListing(row.metadata)
  ) {
    return null;
  }
  const parts = new Map<string, string>();
  for (const part of String(row.metadata?.description || '').split(';')) {
    const at = part.indexOf(':');
    if (at > 0) parts.set(part.slice(0, at), part.slice(at + 1));
  }
  const number = (key: string) =>
    parts.has(key) ? Number(parts.get(key)) : undefined;
  const uid = parts.get('nameauc') || '';
  const owner = parts.get('o') || '';
  const start = number('s');
  const end = number('e');
  const startingBid = number('b');
  const buyNow = number('n');
  const extendMinutes = number('x') ?? 0;
  if (
    !/^[A-Za-z0-9]{6,16}$/.test(uid) ||
    !/^Q[1-9A-HJ-NP-Za-km-z]{20,40}$/.test(owner)
  ) {
    return null;
  }
  if (
    start === undefined ||
    end === undefined ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    !(startingBid !== undefined && startingBid > 0) ||
    !Number.isInteger(extendMinutes) ||
    extendMinutes < 0 ||
    extendMinutes > 60
  ) {
    return null;
  }
  return {
    uid,
    owner,
    start,
    end,
    startingBid,
    ...(buyNow !== undefined && buyNow >= startingBid ? { buyNow } : {}),
    extendMinutes,
  };
}

function bidStep(high: number): number {
  if (high < 1) return 0.01;
  if (high < 10) return 0.1;
  if (high < 100) return 0.5;
  if (high < 1000) return 1;
  if (high < 10000) return 5;
  return 10;
}

/**
 * Where an auction stands, by Q-Shop+'s rules (auctions/rules.ts): bids
 * count in the order placed, each at least a step over the leader, inside
 * the auction's time, not edited and not the seller's; a late bid moves the
 * end, and a bid at the buy-now price ends it.
 */
export function nameAuctionState(
  terms: NameAuctionTerms,
  rows: SearchRow[],
  seller: string,
  now: number
): QShopNameAuction {
  const prefix = `q-store-namebid-${terms.uid}-`;
  const bids = rows
    .map((row) => {
      const id = row.identifier || '';
      const match = /^bid:(\d{1,9}(?:\.\d{1,8})?);to:(\S{1,200})$/.exec(
        String(row.metadata?.description || '').trim()
      );
      const created = Number(row.created);
      if (
        !row.name ||
        !id.startsWith(prefix) ||
        !/^[A-Za-z0-9]{1,16}$/.test(id.slice(prefix.length)) ||
        !match ||
        decodeLinkPart(match[2]) !== seller ||
        !Number.isFinite(created) ||
        created <= 0 ||
        (Number(row.updated) || 0) > created
      ) {
        return null;
      }
      return { id, bidder: row.name, amount: Number(match[1]), created };
    })
    .filter((bid): bid is NonNullable<typeof bid> => Boolean(bid))
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
  const extendMs = terms.extendMinutes * 60_000;
  let end = terms.end;
  let high: number | null = null;
  let count = 0;
  let boughtNow = false;
  for (const bid of bids) {
    if (bid.bidder === seller || !(bid.amount > 0) || bid.amount > 10_000_000) {
      continue;
    }
    if (bid.created < terms.start || bid.created > end) continue;
    const least =
      high === null
        ? terms.startingBid
        : Math.round((high + bidStep(high)) * 1e8) / 1e8;
    if (bid.amount + 1e-9 < least) continue;
    high = bid.amount;
    count += 1;
    if (terms.buyNow !== undefined && bid.amount + 1e-9 >= terms.buyNow) {
      boughtNow = true;
      end = bid.created;
      break;
    }
    if (extendMs > 0 && bid.created >= end - extendMs) {
      end = bid.created + extendMs;
    }
  }
  const phase =
    now < terms.start ? 'upcoming' : now < end && !boughtNow ? 'live' : 'ended';
  return {
    phase,
    start: terms.start,
    end,
    startingBid: terms.startingBid,
    high,
    bids: count,
  };
}

const COMES_WITH: Array<[string, string, string]> = [
  ['WEBSITE', 'a website', 'websites'],
  ['APP', 'a Q-App', 'Q-Apps'],
  ['VIDEO', 'a video', 'videos'],
  ['AUDIO', 'a song', 'songs'],
  ['PODCAST', 'a podcast', 'podcasts'],
  ['IMAGE', 'an image', 'images'],
  ['FILE', 'a file', 'files'],
];

/** What is published under a name, counted by kind, from one search of it. */
export function nameComesWith(rows: SearchRow[]): string[] {
  const seen = new Map<string, Set<string>>();
  for (const row of rows) {
    const service = String(row.service || '').toUpperCase();
    // A website or app at its default identifier is listed with none.
    const ids = seen.get(service) || new Set<string>();
    ids.add(row.identifier || 'default');
    seen.set(service, ids);
  }
  return COMES_WITH.flatMap(([service, one, many]) => {
    const count = seen.get(service)?.size || 0;
    if (!count) return [];
    // A search reads 100 at most.
    return [count === 1 ? one : `${count >= 100 ? '100+' : count} ${many}`];
  });
}

async function coreJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function loadQShopName(name: string): Promise<QShopNameDetails | null> {
  return cached(`qshop-name:${name}`, async () => {
    const [state, listings, published] = await Promise.all([
      coreJson<{
        name?: string;
        owner?: string;
        isForSale?: boolean;
        salePrice?: string | number;
        registered?: number;
      }>(`/names/${encodeURIComponent(name)}`),
      searchCore({
        service: 'DOCUMENT',
        identifier: 'q-store-nameauction',
        name,
        exactmatchnames: 'true',
        includemetadata: 'true',
        limit: '5',
        reverse: 'true',
      }).catch(() => []),
      // One search per kind: a name's whole list takes the node seconds,
      // a single service a few milliseconds.
      Promise.all(
        COMES_WITH.map(([service]) =>
          searchCore({
            service,
            name,
            exactmatchnames: 'true',
            // LATEST lists one resource per name and service.
            mode: 'ALL',
            limit: '100',
          }).catch(() => [] as SearchRow[])
        )
      ).then((lists) => lists.flat()),
    ]);
    const owner = String(state?.owner || '');
    if (!state?.name || !owner) return null;
    // A listing counts only while its seller still owns the name.
    const terms =
      listings
        .filter((row) => row.name === state.name)
        .map(nameAuctionTerms)
        .find((found) => found !== null && found.owner === owner) || null;
    const [primary, bids] = await Promise.all([
      coreJson<{ name?: string }>(
        `/names/primary/${encodeURIComponent(owner)}`
      ),
      terms
        ? searchCore({
            service: 'DOCUMENT',
            identifier: `q-store-namebid-${terms.uid}-`,
            prefix: 'true',
            includemetadata: 'true',
            limit: '100',
          }).catch(() => [])
        : Promise.resolve([] as SearchRow[]),
    ]);
    const sellerName = String(primary?.name || '').trim() || null;
    const price = Number(state.salePrice);
    return {
      name: state.name,
      seller: sellerName || `${owner.slice(0, 6)}…${owner.slice(-4)}`,
      sellerName,
      registered: Number(state.registered) || 0,
      price:
        !terms && state.isForSale && Number.isFinite(price) && price > 0
          ? price
          : null,
      auction: terms
        ? nameAuctionState(terms, bids, state.name, Date.now())
        : null,
      comesWith: nameComesWith(published),
    };
  });
}
