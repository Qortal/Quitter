import { hashWordWithoutPublicSalt, objectToBase64 } from 'qapp-core';
import {
  FOR,
  FOR_SUPER_LIKE,
  LIKE_BASE,
  SUPER_LIKE_BASE,
} from '../constants/qdn';
import { mapPool } from '../hooks/replyThread';
import { FriendlyError } from './friendlyError';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/**
 * Q-Tube's own likes and SuperLikes for a video, read and written the way
 * Q-Tube does (q-tube main, 2026-07). Videos are keyed by their metadata
 * identifier (`qtube_vid_…_metadata`) and channel name.
 *
 * Likes: one CHAIN_COMMENT per viewer. Videos first published before
 * 2025-10-01 use `qtube_like_` + the first 39 characters of the identifier;
 * newer ones use hash(identifier + channel), 20 characters, no prefix.
 * The body holds `likeType`: "LIKE", "DISLIKE" or "NEUTRAL" (1, -1 and 0 in
 * posts before June 2026). Undo republishes NEUTRAL.
 *
 * SuperLikes: a QORT payment to the channel owner, then a BLOG_COMMENT named
 * `qtube_superlike_` + hash(identifier) + `_` + 7 random characters whose
 * description carries the payment: `**sig:<signature>;FOR096:<channel>_qtube_sl;nm:<channel>**`.
 * Q-Tube counts one when the payment is at least 1 QORT, went to the channel
 * owner, and was made within 3 minutes of the comment. Videos from before
 * 2025-04-07 also have older SuperLikes named with the identifier's first 39
 * characters.
 */

export const QTUBE_HASHED_LIKES_SINCE = 1759360823338;
export const QTUBE_LEGACY_SUPER_LIKES_UNTIL = 1744041600000;
export const QTUBE_SUPER_LIKE_MIN = 1;
/** Q-Tube counts a SuperLike whose comment came within this of the payment. */
export const QTUBE_SUPER_LIKE_WINDOW_MS = 3 * 60 * 1000;
const SUPER_LIKE_WINDOW_MS = QTUBE_SUPER_LIKE_WINDOW_MS;
const LIKE_ID_CHARS = 39;
const HASH_CHARS = 20;
const MAX_LIKES_READ = 150;
const MAX_SUPER_LIKES_READ = 100;
const STATS_TTL_MS = 3 * 60 * 1000;
const SUPER_LIKE_ABOUT =
  "Super likes are a way to support your favorite content creators. Attach a message to the Super like and have your message seen before normal comments. There is a minimum superLikeAmount for a Super like. Each Super like is verified before displaying to make there aren't any non-paid Super likes";

/** A SuperLike that passed Q-Tube's payment checks. */
export interface QTubeSuperLike {
  name: string;
  /** The BLOG_COMMENT that carries the message. */
  identifier: string;
  amount: number;
  created?: number;
  /** Known up front for the viewer's own SuperLike; otherwise loaded on hover. */
  message?: string;
}

export interface QTubeVideoStats {
  likes: number;
  /** Who liked, newest first. */
  likers: string[];
  /** More likes exist than were read, so `likes` is a lower bound. */
  likesCapped: boolean;
  superLikes: number;
  /** QORT sent with the SuperLikes that passed Q-Tube's checks. */
  superLikeQort: number;
  /** The SuperLikes behind the count, newest first. */
  superLikers: QTubeSuperLike[];
  /** The viewer's own like, when a viewer name was given. */
  viewerLiked: boolean;
  /** Where the viewer's like is written. */
  likeIdentifier: string;
}

type SearchRow = {
  name?: string;
  identifier?: string;
  created?: number;
  size?: number;
  metadata?: { description?: string } | null;
};

async function searchCore(
  params: Record<string, string>
): Promise<SearchRow[]> {
  const query = new URLSearchParams({
    reverse: 'true',
    excludeblocked: 'true',
    ...params,
  });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data) ? (data as SearchRow[]) : [];
}

/** When the video's metadata was first published, or null if unknown. */
async function videoCreated(
  channel: string,
  metadataIdentifier: string
): Promise<number | null> {
  try {
    const rows = await searchCore({
      service: 'DOCUMENT',
      identifier: metadataIdentifier,
      name: channel,
      exactmatchnames: 'true',
      limit: '5',
    });
    const row = rows.find((item) => item.identifier === metadataIdentifier);
    return typeof row?.created === 'number' ? row.created : null;
  } catch {
    return null;
  }
}

/** The like identifiers to read, the one Q-Tube writes today first. */
export async function qtubeLikeIdentifiers(
  channel: string,
  metadataIdentifier: string,
  created: number | null
): Promise<string[]> {
  const legacy = `${LIKE_BASE}${metadataIdentifier.slice(0, LIKE_ID_CHARS)}`;
  if (created != null && created < QTUBE_HASHED_LIKES_SINCE) return [legacy];
  const hashed = await hashWordWithoutPublicSalt(
    metadataIdentifier + channel,
    HASH_CHARS
  );
  if (!hashed) return [legacy];
  return created == null ? [hashed, legacy] : [hashed];
}

export async function qtubeSuperLikePrefixes(
  metadataIdentifier: string,
  created: number | null = null
): Promise<string[]> {
  const hash = await hashWordWithoutPublicSalt(metadataIdentifier, HASH_CHARS);
  const legacy = `${SUPER_LIKE_BASE}${metadataIdentifier.slice(0, LIKE_ID_CHARS)}_`;
  const prefixes = hash ? [`${SUPER_LIKE_BASE}${hash}_`] : [];
  if (created == null || created <= QTUBE_LEGACY_SUPER_LIKES_UNTIL) {
    prefixes.push(legacy);
  }
  return prefixes;
}

/** 1 like, -1 dislike, 0 no vote. */
export function readQTubeLikeType(body: unknown): 1 | -1 | 0 {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return 0;
    }
  }
  const type = (value as { likeType?: unknown } | null)?.likeType;
  if (type === 1 || type === '1' || type === 'LIKE') return 1;
  if (type === -1 || type === '-1' || type === 'DISLIKE') return -1;
  return 0;
}

const SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{40,100}$/;

export function readSuperLikeSignature(description?: string): string | null {
  const match = description?.match(/sig:([1-9A-HJ-NP-Za-km-z]{40,100})/);
  return match ? match[1] : null;
}

/** A SuperLike comment's payment signature from its body, `transactionReference`. */
export function readSuperLikeBodySignature(body: unknown): string | null {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const reference = (value as { transactionReference?: unknown } | null)
    ?.transactionReference;
  return typeof reference === 'string' && SIGNATURE_RE.test(reference.trim())
    ? reference.trim()
    : null;
}

/** Smaller than this, a SuperLike comment can't hold a payment: it was deleted. */
const SUPER_LIKE_MIN_BYTES = 64;
const bodySignatures = new Map<string, Promise<string | null>>();

/**
 * A SuperLike row's payment signature: from its description, or, when the
 * description hasn't reached the node, from its body.
 */
export async function superLikeRowSignature(row: {
  name?: string;
  identifier?: string;
  size?: number;
  metadata?: { description?: string } | null;
}): Promise<string | null> {
  const described = readSuperLikeSignature(row.metadata?.description);
  if (described) return described;
  if (row.metadata?.description) return null;
  if (!row.name || !row.identifier) return null;
  if (!(Number(row.size) > SUPER_LIKE_MIN_BYTES)) return null;
  const key = `${row.name}\u0000${row.identifier}`;
  let pending = bodySignatures.get(key);
  if (!pending) {
    pending = fetch(
      `/arbitrary/BLOG_COMMENT/${encodeURIComponent(row.name)}/${encodeURIComponent(row.identifier)}`
    )
      .then(async (response) =>
        response.ok ? readSuperLikeBodySignature(await response.text()) : null
      )
      .catch(() => null);
    bodySignatures.set(key, pending);
    // A failed read is tried again next time.
    void pending.then((found) => {
      if (!found) bodySignatures.delete(key);
    });
  }
  return pending;
}

async function readLikeBody(
  name: string,
  identifier: string
): Promise<1 | -1 | 0> {
  try {
    const response = await fetch(
      `/arbitrary/CHAIN_COMMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
    );
    if (!response.ok) return 0;
    return readQTubeLikeType(await response.text());
  } catch {
    return 0;
  }
}

async function countLikes(
  identifiers: string[],
  viewer: string
): Promise<{
  likes: number;
  likers: string[];
  capped: boolean;
  viewerLiked: boolean;
}> {
  // A viewer counts once, under the identifier Q-Tube writes today.
  const byName = new Map<string, string>();
  let capped = false;
  for (const identifier of identifiers) {
    const rows = (
      await searchCore({
        service: 'CHAIN_COMMENT',
        identifier,
        limit: String(MAX_LIKES_READ + 1),
      })
    ).filter((row) => row.identifier === identifier && row.name);
    if (rows.length > MAX_LIKES_READ) capped = true;
    for (const row of rows.slice(0, MAX_LIKES_READ)) {
      if (!byName.has(row.name as string)) {
        byName.set(row.name as string, identifier);
      }
    }
  }
  const entries = [...byName];
  const votes = await mapPool(entries, 6, ([name, identifier]) =>
    readLikeBody(name, identifier)
  );
  const viewerIndex = viewer
    ? entries.findIndex(([name]) => name === viewer)
    : -1;
  const likers = entries
    .filter((_, index) => votes[index] === 1)
    .map(([name]) => name);
  return {
    likes: likers.length,
    likers,
    capped,
    viewerLiked: viewerIndex >= 0 && votes[viewerIndex] === 1,
  };
}

export async function ownerAddress(name: string): Promise<string | null> {
  try {
    const response = await fetch(`/names/${encodeURIComponent(name)}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { owner?: unknown };
    return typeof data.owner === 'string' ? data.owner : null;
  } catch {
    return null;
  }
}

/**
 * The QORT a SuperLike's payment sent, when it passes Q-Tube's checks: a
 * PAYMENT, to the channel owner, at least 1 QORT, within 3 minutes of the
 * comment. Null when it doesn't.
 */
export async function superLikePayment(
  signature: string,
  recipient: string | null,
  commentCreated?: number
): Promise<number | null> {
  try {
    const response = await fetch(`/transactions/signature/${signature}`);
    if (!response.ok) return null;
    const tx = (await response.json()) as {
      type?: string;
      recipient?: string;
      amount?: string | number;
      timestamp?: number;
    };
    if (tx.type !== 'PAYMENT') return null;
    if (recipient && tx.recipient !== recipient) return null;
    if (
      typeof commentCreated === 'number' &&
      typeof tx.timestamp === 'number' &&
      Math.abs(tx.timestamp - commentCreated) > SUPER_LIKE_WINDOW_MS
    ) {
      return null;
    }
    const amount = Number(tx.amount);
    return Number.isFinite(amount) && amount >= QTUBE_SUPER_LIKE_MIN
      ? amount
      : null;
  } catch {
    return null;
  }
}

async function countSuperLikes(
  channel: string,
  metadataIdentifier: string,
  created: number | null
): Promise<{
  superLikes: number;
  superLikeQort: number;
  superLikers: QTubeSuperLike[];
}> {
  const prefixes = await qtubeSuperLikePrefixes(metadataIdentifier, created);
  const lists = await Promise.all(
    prefixes.map((prefix) =>
      searchCore({
        service: 'BLOG_COMMENT',
        identifier: prefix,
        prefix: 'true',
        mode: 'ALL',
        includemetadata: 'true',
        limit: String(MAX_SUPER_LIKES_READ),
      })
    )
  );
  const candidates = lists
    .flat()
    .filter(
      (row): row is SearchRow & { identifier: string } =>
        Boolean(row.identifier) &&
        prefixes.some((p) => (row.identifier as string).startsWith(p))
    );
  const signatures = await mapPool(candidates, 6, superLikeRowSignature);
  const bySignature = new Map<string, SearchRow & { identifier: string }>();
  candidates.forEach((row, index) => {
    const signature = signatures[index];
    if (signature && !bySignature.has(signature)) {
      bySignature.set(signature, row);
    }
  });
  if (bySignature.size === 0) {
    return { superLikes: 0, superLikeQort: 0, superLikers: [] };
  }
  const recipient = await ownerAddress(channel);
  const rows = [...bySignature];
  const amounts = await mapPool(rows, 6, ([signature, row]) =>
    superLikePayment(signature, recipient, row.created)
  );
  const superLikers: QTubeSuperLike[] = [];
  rows.forEach(([, row], index) => {
    const amount = amounts[index];
    if (amount == null || !row.name) return;
    superLikers.push({
      name: row.name,
      identifier: row.identifier,
      amount,
      ...(typeof row.created === 'number' ? { created: row.created } : {}),
    });
  });
  superLikers.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  return {
    superLikes: superLikers.length,
    superLikeQort: superLikers.reduce((sum, like) => sum + like.amount, 0),
    superLikers,
  };
}

const statsCache = new Map<
  string,
  { at: number; stats: Promise<QTubeVideoStats> }
>();

function statsKey(channel: string, identifier: string, viewer: string) {
  return `${channel}\u0000${identifier}\u0000${viewer}`;
}

export function forgetQTubeVideoStats(channel: string, identifier: string) {
  const prefix = `${channel}\u0000${identifier}\u0000`;
  for (const key of statsCache.keys()) {
    if (key.startsWith(prefix)) statsCache.delete(key);
  }
}

export function loadQTubeVideoStats(
  channel: string,
  metadataIdentifier: string,
  viewer = ''
): Promise<QTubeVideoStats> {
  const key = statsKey(channel, metadataIdentifier, viewer);
  const hit = statsCache.get(key);
  if (hit && Date.now() - hit.at < STATS_TTL_MS) return hit.stats;
  const stats = (async () => {
    const created = await videoCreated(channel, metadataIdentifier);
    const identifiers = await qtubeLikeIdentifiers(
      channel,
      metadataIdentifier,
      created
    );
    const [likes, superLikes] = await Promise.all([
      countLikes(identifiers, viewer).catch(() => ({
        likes: 0,
        likers: [] as string[],
        capped: false,
        viewerLiked: false,
      })),
      countSuperLikes(channel, metadataIdentifier, created).catch(() => ({
        superLikes: 0,
        superLikeQort: 0,
        superLikers: [] as QTubeSuperLike[],
      })),
    ]);
    return {
      likes: likes.likes,
      likers: likes.likers,
      likesCapped: likes.capped,
      viewerLiked: likes.viewerLiked,
      likeIdentifier: identifiers[0],
      ...superLikes,
    };
  })();
  statsCache.set(key, { at: Date.now(), stats });
  stats.catch(() => statsCache.delete(key));
  return stats;
}

/**
 * A video's paid SuperLikes, from any fresh read of its stats (a card's,
 * whoever was viewing), or a new read. Payments are checked once.
 */
export function loadQTubeSuperLikers(
  channel: string,
  metadataIdentifier: string
): Promise<QTubeSuperLike[]> {
  const prefix = `${channel}\u0000${metadataIdentifier}\u0000`;
  for (const [key, hit] of statsCache) {
    if (key.startsWith(prefix) && Date.now() - hit.at < STATS_TTL_MS) {
      return hit.stats.then((stats) => stats.superLikers);
    }
  }
  return loadQTubeVideoStats(channel, metadataIdentifier).then(
    (stats) => stats.superLikers
  );
}

const superLikeMessages = new Map<string, Promise<string>>();

/** The message a SuperLike was sent with, or '' when there is none. */
export function loadQTubeSuperLikeMessage(
  name: string,
  identifier: string
): Promise<string> {
  const key = `${name}\u0000${identifier}`;
  const hit = superLikeMessages.get(key);
  if (hit) return hit;
  const message = (async () => {
    const response = await fetch(
      `/arbitrary/BLOG_COMMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
    );
    if (!response.ok) throw new Error('SuperLike message not found');
    const text = await response.text();
    try {
      const comment = (JSON.parse(text) as { comment?: unknown } | null)
        ?.comment;
      return typeof comment === 'string' ? comment.trim() : '';
    } catch {
      return '';
    }
  })();
  superLikeMessages.set(key, message);
  // Try again on the next hover rather than keep a failed fetch.
  message.catch(() => superLikeMessages.delete(key));
  return message;
}

/** A SuperLike's message as it was just edited here. */
export function rememberQTubeSuperLikeMessage(
  name: string,
  identifier: string,
  message: string
) {
  superLikeMessages.set(
    `${name}\u0000${identifier}`,
    Promise.resolve(message.trim())
  );
}

/** Like, or take the like back, the way Q-Tube does: republish the vote. */
export async function publishQTubeLike(
  viewer: string,
  likeIdentifier: string,
  liked: boolean
): Promise<void> {
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    name: viewer,
    service: 'CHAIN_COMMENT',
    identifier: likeIdentifier,
    data64: await objectToBase64({ likeType: liked ? 'LIKE' : 'NEUTRAL' }),
    title: '',
    filename: 'like_metadata.json',
  });
}

function randomId(length: number): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => chars[byte % chars.length]).join('');
}

/** Which stage a SuperLike reached: paying first, then publishing. */
export type QTubeSuperLikeStage = 'paying' | 'publishing';

/** A payment made for a SuperLike whose comment isn't published yet. */
export interface QTubeSuperLikePayment {
  signature: string;
  amount: number;
  paidAt: number;
}

// Videos with a SuperLike still waiting for Hub. Pressing again while Hub
// asks would pay twice, so a second send waits for the first to finish.
const sendingQTubeSuperLikes = new Set<string>();

function sendingKey(viewer: string, channel: string, identifier: string) {
  return `${viewer.toLowerCase()}\u0000${channel.toLowerCase()}\u0000${identifier}`;
}

/**
 * Pay the channel owner, then publish the SuperLike comment Q-Tube looks
 * for. Q-Tube only counts it when the comment follows the payment within
 * three minutes. Returns the payment signature.
 *
 * `onPaid` gets the payment the moment Hub sends it, before the comment is
 * asked for, so the caller can keep it: if the comment is declined or
 * fails, `paid` finishes it later with the same payment and never pays
 * again.
 */
export async function sendQTubeSuperLike(
  params: {
    viewer: string;
    channel: string;
    metadataIdentifier: string;
    amount: number;
    comment?: string;
    /** A payment already made for this SuperLike: only the comment is published. */
    paid?: QTubeSuperLikePayment | null;
  },
  hooks: {
    onStage?: (stage: QTubeSuperLikeStage) => void;
    onPaid?: (payment: QTubeSuperLikePayment) => void;
  } = {}
): Promise<string> {
  const { viewer, channel, metadataIdentifier, comment = '', paid } = params;
  if (!viewer)
    throw new FriendlyError('Sign in with a Qortal name to SuperLike.');
  const key = sendingKey(viewer, channel, metadataIdentifier);
  if (sendingQTubeSuperLikes.has(key)) {
    throw new FriendlyError(
      'Your last SuperLike on this video is still waiting for Hub. Approve or decline it there first.'
    );
  }
  sendingQTubeSuperLikes.add(key);
  try {
    let signature = paid?.signature;
    if (!signature) {
      const amount = Math.floor(params.amount);
      if (!(amount >= QTUBE_SUPER_LIKE_MIN)) {
        throw new FriendlyError(
          `A SuperLike is at least ${QTUBE_SUPER_LIKE_MIN} QORT.`
        );
      }
      const recipient = await ownerAddress(channel);
      if (!recipient)
        throw new FriendlyError(`Couldn't find ${channel}'s address.`);
      hooks.onStage?.('paying');
      const payment = await qortalRequest({
        action: 'SEND_COIN',
        coin: 'QORT',
        recipient,
        amount,
      });
      const result = (
        payment && typeof payment === 'object' ? payment : {}
      ) as {
        signature?: unknown;
        error?: unknown;
      };
      if (typeof result.signature !== 'string' || !result.signature) {
        throw new Error(
          typeof result.error === 'string' && result.error
            ? result.error
            : 'The payment was not sent.'
        );
      }
      signature = result.signature;
      // Kept before anything else can fail: the QORT has gone.
      hooks.onPaid?.({ signature, amount, paidAt: Date.now() });
    }
    hooks.onStage?.('publishing');
    const hash = await hashWordWithoutPublicSalt(
      metadataIdentifier,
      HASH_CHARS
    );
    if (!hash) throw new Error('Could not name the SuperLike.');
    const forChannel = `${channel}_${FOR_SUPER_LIKE}`;
    await qortalRequest({
      action: 'PUBLISH_QDN_RESOURCE',
      name: viewer,
      service: 'BLOG_COMMENT',
      identifier: `${SUPER_LIKE_BASE}${hash}_${randomId(7)}`,
      data64: await objectToBase64({
        comment: comment.slice(0, 500),
        transactionReference: signature,
        notificationInformation: {
          name: channel,
          identifier: metadataIdentifier,
          for: forChannel,
        },
        about: SUPER_LIKE_ABOUT,
      }),
      title: '',
      description: `**sig:${signature};${FOR}:${forChannel};nm:${channel.slice(0, 20)}**`,
      tag1: SUPER_LIKE_BASE,
      filename: 'superlike_metadata.json',
    });
    forgetQTubeVideoStats(channel, metadataIdentifier);
    return signature;
  } finally {
    sendingQTubeSuperLikes.delete(key);
  }
}

/** Whether a paid SuperLike can still count on Q-Tube if published now. */
export function qtubeSuperLikeStillCounts(paidAt: number, now = Date.now()) {
  return now - paidAt < SUPER_LIKE_WINDOW_MS;
}

/** Hub rejects with `{ error, message }` objects as well as Errors. */
export function qortalRequestErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object') {
    const { message, error: reason } = error as {
      message?: unknown;
      error?: unknown;
    };
    if (typeof message === 'string' && message) return message;
    if (typeof reason === 'string' && reason) return reason;
  }
  if (typeof error === 'string' && error) return error;
  return fallback;
}

export function formatQort(amount: number): string {
  if (amount >= 1000)
    return `${(amount / 1000).toFixed(amount >= 10_000 ? 0 : 1)}k`;
  if (amount >= 100 || amount % 1 === 0) return amount.toFixed(0);
  return amount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/** 75 → 1:15, 3725 → 1:02:05. Q-Tube stores seconds. */
export function formatVideoDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds > 100_000 ? seconds / 1000 : seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(secs)}`
    : `${minutes}:${pad(secs)}`;
}
