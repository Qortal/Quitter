import { decodeLinkPart } from './qtubeLinks';

/**
 * Deep links into other Q-Apps that Torq shows as their own cards, and the
 * public QDN data behind them. Each app's link format and data layout comes
 * from its source (Q-Share main 2026-06, Q-Blog main 2025-09 and qblog 0.5,
 * Q-Mail 3.2.1).
 */

export type RichQAppLink =
  | { kind: 'qshare-share'; url: string; name: string; identifier: string }
  | { kind: 'qshare-channel'; url: string; name: string }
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
      user: string;
      storeId: string;
      productId: string;
      catalogueId: string;
    }
  | { kind: 'qshop-store'; url: string; user: string; storeId: string };

const APP_LINK_RE = /^qortal:\/\/APP\/([^/?#\s]+)(?:\/([^?#\s]*))?/i;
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

  if (app === 'q-share' || app === 'qshare') {
    if (parts[0] === 'share' && parts[1] && parts[2]) {
      const identifier = parts[2].endsWith('_metadata')
        ? parts[2]
        : `${parts[2]}_metadata`;
      return { kind: 'qshare-share', url, name: parts[1], identifier };
    }
    if (parts[0] === 'channel' && parts[1]) {
      return { kind: 'qshare-channel', url, name: parts[1] };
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

  if (app === 'q-shop' || app === 'qshops' || app === 'q-store') {
    const [user, storeId, productId, catalogueId] = parts;
    if (!user || !storeId?.startsWith('q-store-')) return null;
    if (productId && catalogueId) {
      return {
        kind: 'qshop-product',
        url,
        user,
        storeId,
        productId,
        catalogueId,
      };
    }
    return { kind: 'qshop-store', url, user, storeId };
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
    const data = await rawJson<{
      title?: string;
      fullDescription?: string;
      category?: string | number;
      subcategory?: string | number;
      files?: Array<{
        filename?: string;
        size?: number;
        mimetype?: string;
        mimeType?: string;
      }>;
      videoImage?: string;
    }>('DOCUMENT', name, identifier);
    const files = (data?.files || []).map((file) => ({
      filename: file.filename || 'file',
      size: Number(file.size) || 0,
      mimeType: file.mimetype || file.mimeType || '',
    }));
    const top = QSHARE_CATEGORIES[String(data?.category ?? '')];
    const sub = QSHARE_CATEGORIES[String(data?.subcategory ?? '')];
    // Torq's own shares keep a thumbnail link: qortal://IMAGE/{name}/{id}.
    const thumbnail = data?.videoImage?.startsWith('qortal://')
      ? `/arbitrary/${data.videoImage.replace(/^qortal:\/\//, '')}`
      : data?.videoImage?.startsWith('data:image/')
        ? data.videoImage
        : undefined;
    return {
      deleted: false,
      title: data?.title || row.metadata?.title || 'Shared file',
      description: (
        data?.fullDescription || stripMetaPrefix(row.metadata?.description)
      ).trim(),
      category: [top, sub].filter(Boolean).join(' › '),
      files,
      totalSize: files.reduce((sum, file) => sum + file.size, 0),
      date,
      thumbnail,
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

export interface QShopProductDetails {
  title: string;
  description: string;
  image?: string;
  price: Array<{ currency: string; value: number }>;
  available: boolean;
  storeTitle: string;
  storeLogo?: string;
}

type QShopStore = {
  title?: string;
  description?: string;
  logo?: string;
  shipsTo?: string;
};

export function loadQShopProduct(
  user: string,
  storeId: string,
  productId: string,
  catalogueId: string
): Promise<QShopProductDetails | null> {
  return cached(`qshop:${user}:${catalogueId}:${productId}`, async () => {
    const [catalogue, store] = await Promise.all([
      rawJson<{
        products?: Record<
          string,
          {
            title?: string;
            description?: string;
            price?: Array<{ currency?: string; value?: number | string }>;
            priceQort?: number | string;
            images?: string[];
            mainImageIndex?: number;
            status?: string;
          }
        >;
      }>('DOCUMENT', user, catalogueId),
      rawJson<QShopStore>('STORE', user, storeId),
    ]);
    const product = catalogue?.products?.[productId];
    if (!product) return null;
    const images = (product.images || []).filter((image) =>
      String(image).startsWith('data:image/')
    );
    const price = (product.price || [])
      .map((item) => ({
        currency: String(item.currency || '').toUpperCase(),
        value: Number(item.value),
      }))
      .filter((item) => item.currency && Number.isFinite(item.value));
    if (!price.length && product.priceQort != null) {
      price.push({ currency: 'QORT', value: Number(product.priceQort) });
    }
    return {
      title: product.title || 'Product',
      description: product.description || '',
      image: images[product.mainImageIndex || 0] || images[0],
      price,
      available: !product.status || product.status === 'AVAILABLE',
      storeTitle: store?.title || storeId,
      storeLogo: store?.logo?.startsWith('data:image/')
        ? store.logo
        : undefined,
    };
  });
}

export function loadQShopStore(
  user: string,
  storeId: string
): Promise<(QShopStore & { logo?: string }) | null> {
  return cached(`qshop-store:${user}:${storeId}`, async () => {
    const store = await rawJson<QShopStore>('STORE', user, storeId);
    if (!store) return null;
    return {
      ...store,
      logo: store.logo?.startsWith('data:image/') ? store.logo : undefined,
    };
  });
}
