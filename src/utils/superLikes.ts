import { FriendlyError } from './friendlyError';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/**
 * SuperLikes: QORT sent to the author of a post or reply, with an emoji and
 * a message. They work like Q-Tube's SuperLikes but belong to Torq alone.
 *
 * Sending one takes two Hub approvals: a QORT PAYMENT to the author's
 * address, then a DOCUMENT under the sender's name:
 *   identifier  hash('superlike') + hash(post identifier) + 8 random characters
 *   title       the emoji
 *   description ~sl<hash(author)>~,~sig<payment signature>~,~p<post identifier>~,~to<author>~
 *   body        the same as JSON, plus the amount and the message
 * A search with metadata gives a card everything but the message, which is
 * read only when someone looks at it. The `~sl` marker lets the author find
 * SuperLikes on all their posts in one search.
 *
 * A SuperLike counts once its payment checks out on chain: a PAYMENT of at
 * least SUPER_LIKE_MIN QORT from the sender's address to the author's,
 * made within SUPER_LIKE_WINDOW_MS of the document. A payment counts once,
 * for its earliest document.
 */

export const SUPER_LIKE_MIN = 1;
export const SUPER_LIKE_PRESETS = [1, 5, 10, 25] as const;
export const SUPER_LIKE_MESSAGE_MAX = 280;
/** Long enough to approve the second Hub request at leisure, or retry it. */
export const SUPER_LIKE_WINDOW_MS = 10 * 60 * 1000;
export const DEFAULT_SUPER_LIKE_EMOJI = '❤️';
/** Offered first in the SuperLike sheet; the full picker has the rest. */
export const SUPER_LIKE_EMOJI_CHOICES = [
  '❤️', '🔥', '🚀', '👏', '😍', '😂', '🤯', '💎', '🙌', '🎉', '💯', '⚡',
]; // prettier-ignore

const HASH_CHARS = 14;
const RANDOM_CHARS = 8;
const EMOJI_MAX = 16;
const ROWS_PER_POST = 100;
const OWNER_TTL_MS = 10 * 60 * 1000;
/** A payment not found yet may still be on its way into a block. */
const MISSING_PAYMENT_RETRY_MS = 60 * 1000;
const POST_TTL_MS = 3 * 60 * 1000;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{40,100}$/;

export type HashFn = (value: string) => Promise<string | null | undefined>;

/** A few at a time. (Reply threads import this file, so it can't use theirs.) */
async function mapPool<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );
  return results;
}

/** One SuperLike as its document describes it. */
export interface SuperLikeRecord {
  /** Who sent it. */
  name: string;
  identifier: string;
  postId: string;
  /** The post's author, who was paid. */
  author: string;
  signature: string;
  emoji: string;
  created: number;
  /** QORT, once the payment checks out (or straight away for your own). */
  amount?: number;
  /** Known up front for your own; otherwise read on demand. */
  message?: string;
  /** Your own, still being published. */
  pending?: boolean;
}

/** Everything one person sent a post, under one avatar. */
export interface SuperLiker {
  name: string;
  /** The emoji of their newest SuperLike. */
  emoji: string;
  /** QORT in all. */
  total: number;
  count: number;
  /** When their newest SuperLike was sent. */
  latest: number;
  /** Newest first. */
  superLikes: SuperLikeRecord[];
  pending: boolean;
}

export type SuperLikeRow = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number;
  size?: number;
  metadata?: { title?: string; description?: string } | null;
};

// --- Identifiers and metadata -------------------------------------------------

export function superLikePrefix(
  hash: HashFn
): Promise<string | null | undefined> {
  return hash('superlike');
}

/** Where every SuperLike on one post starts. */
export async function postSuperLikePrefix(
  hash: HashFn,
  postId: string
): Promise<string | null> {
  const [prefix, postHash] = await Promise.all([
    superLikePrefix(hash),
    hash(postId),
  ]);
  return prefix && postHash ? prefix + postHash : null;
}

/** The post hash inside a SuperLike identifier, or null if it isn't one. */
export function superLikePostHash(
  identifier: string,
  prefix: string
): string | null {
  if (!identifier.startsWith(prefix)) return null;
  const rest = identifier.slice(prefix.length);
  if (rest.length !== HASH_CHARS + RANDOM_CHARS) return null;
  return rest.slice(0, HASH_CHARS);
}

export function superLikeAuthorMarker(authorHash: string): string {
  return `~sl${authorHash}~`;
}

export function superLikeDescription(input: {
  authorHash: string;
  signature: string;
  postId: string;
  author: string;
}): string {
  return [
    superLikeAuthorMarker(input.authorHash),
    `~sig${input.signature}~`,
    `~p${input.postId}~`,
    `~to${input.author}~`,
  ].join(',');
}

function marker(description: string, key: string): string {
  const match = description.match(new RegExp(`~${key}([^~]+)~`));
  return match ? match[1].trim() : '';
}

export function cleanSuperLikeEmoji(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_SUPER_LIKE_EMOJI;
  const emoji = value.trim();
  // Digits, # and * start keycaps (1️⃣); letters and markup are no emoji.
  if (!emoji || emoji.length > EMOJI_MAX || /[A-Za-z_<>~,]/.test(emoji)) {
    return DEFAULT_SUPER_LIKE_EMOJI;
  }
  return emoji;
}

/** A search row as a SuperLike, or null when it isn't a whole one. */
export function parseSuperLikeRow(row: SuperLikeRow): SuperLikeRecord | null {
  const name = row?.name?.trim();
  const identifier = row?.identifier?.trim();
  const description = row?.metadata?.description || '';
  if (!name || !identifier || !description || row.size === 32) return null;
  const signature = marker(description, 'sig');
  const postId = marker(description, 'p');
  const author = marker(description, 'to');
  if (!SIGNATURE.test(signature) || !postId || !author) return null;
  // A SuperLike on your own post would be paying yourself.
  if (author.toLowerCase() === name.toLowerCase()) return null;
  return {
    name,
    identifier,
    postId,
    author,
    signature,
    emoji: cleanSuperLikeEmoji(row.metadata?.title),
    created: row.created || row.updated || 0,
  };
}

// --- Checking payments --------------------------------------------------------

type PaymentTx = {
  type?: string;
  recipient?: string;
  creatorAddress?: string;
  amount?: string | number;
  timestamp?: number;
};

const owners = new Map<
  string,
  { at: number; address: Promise<string | null> }
>();
const payments = new Map<string, Promise<PaymentTx | null>>();

async function fetchOwner(name: string): Promise<string | null> {
  const response = await fetch(`/names/${encodeURIComponent(name)}`);
  if (!response.ok) return null;
  const data = (await response.json()) as { owner?: unknown };
  return typeof data.owner === 'string' ? data.owner : null;
}

export function ownerAddress(name: string): Promise<string | null> {
  const key = name.trim().toLowerCase();
  const hit = owners.get(key);
  if (hit && Date.now() - hit.at < OWNER_TTL_MS) return hit.address;
  const address = fetchOwner(name).catch(() => null);
  owners.set(key, { at: Date.now(), address });
  void address.then((value) => {
    if (!value && owners.get(key)?.address === address) owners.delete(key);
  });
  return address;
}

function fetchPayment(signature: string): Promise<PaymentTx | null> {
  const hit = payments.get(signature);
  if (hit) return hit;
  const payment = (async () => {
    const response = await fetch(`/transactions/signature/${signature}`);
    if (!response.ok) return null;
    return (await response.json()) as PaymentTx;
  })().catch(() => null);
  payments.set(signature, payment);
  // A transaction is final once found. One not found yet is asked again later.
  void payment.then((tx) => {
    if (tx) return;
    setTimeout(() => {
      if (payments.get(signature) === payment) payments.delete(signature);
    }, MISSING_PAYMENT_RETRY_MS);
  });
  return payment;
}

/** The QORT a SuperLike carried, or null when its payment doesn't check out. */
export function paymentAmount(
  tx: PaymentTx | null,
  record: Pick<SuperLikeRecord, 'created'>,
  sender: string | null,
  recipient: string | null
): number | null {
  if (!tx || tx.type !== 'PAYMENT' || !recipient) return null;
  if (tx.recipient !== recipient) return null;
  if (sender && tx.creatorAddress && tx.creatorAddress !== sender) return null;
  if (
    typeof tx.timestamp === 'number' &&
    record.created > 0 &&
    Math.abs(tx.timestamp - record.created) > SUPER_LIKE_WINDOW_MS
  ) {
    return null;
  }
  const amount = Number(tx.amount);
  return Number.isFinite(amount) && amount >= SUPER_LIKE_MIN ? amount : null;
}

/**
 * The SuperLikes whose payments check out, each with its amount. A payment
 * named by more than one document counts for the earliest.
 */
export async function verifySuperLikes(
  records: SuperLikeRecord[]
): Promise<SuperLikeRecord[]> {
  const bySignature = new Map<string, SuperLikeRecord>();
  for (const record of [...records].sort((a, b) => a.created - b.created)) {
    if (!bySignature.has(record.signature)) {
      bySignature.set(record.signature, record);
    }
  }
  const unique = [...bySignature.values()];
  const amounts = await mapPool(unique, 4, async (record) => {
    const [tx, sender, recipient] = await Promise.all([
      fetchPayment(record.signature),
      ownerAddress(record.name),
      ownerAddress(record.author),
    ]);
    return paymentAmount(tx, record, sender, recipient);
  });
  return unique.flatMap((record, index) => {
    const amount = amounts[index];
    return amount == null ? [] : [{ ...record, amount }];
  });
}

// --- Grouping -----------------------------------------------------------------

/** One entry per person, the most recent sender first. */
export function groupSuperLikers(records: SuperLikeRecord[]): SuperLiker[] {
  const byName = new Map<string, SuperLikeRecord[]>();
  for (const record of records) {
    const key = record.name.toLowerCase();
    const list = byName.get(key);
    if (list) list.push(record);
    else byName.set(key, [record]);
  }
  const likers: SuperLiker[] = [];
  for (const list of byName.values()) {
    list.sort((a, b) => b.created - a.created);
    const newest = list[0];
    likers.push({
      name: newest.name,
      emoji: newest.emoji,
      total: list.reduce((sum, record) => sum + (record.amount ?? 0), 0),
      count: list.length,
      latest: newest.created,
      superLikes: list,
      pending: list.some((record) => record.pending),
    });
  }
  return likers.sort((a, b) => b.latest - a.latest);
}

export interface SuperLikedPost {
  postId: string;
  author: string;
  /** Newest SuperLike on it. */
  latest: number;
}

/** Posts in the order they were last SuperLiked, newest first. */
export function orderSuperLikedPosts(
  records: SuperLikeRecord[]
): SuperLikedPost[] {
  const byPost = new Map<string, SuperLikedPost>();
  for (const record of records) {
    const key = `${record.author.toLowerCase()}\n${record.postId}`;
    const existing = byPost.get(key);
    if (!existing || record.created > existing.latest) {
      byPost.set(key, {
        postId: record.postId,
        author: record.author,
        latest: record.created,
      });
    }
  }
  return [...byPost.values()].sort((a, b) => b.latest - a.latest);
}

/** Server rows and your own sent ones, without counting one payment twice. */
export function mergeSuperLikes(
  remote: SuperLikeRecord[],
  own: SuperLikeRecord[] | undefined
): SuperLikeRecord[] {
  if (!own?.length) return remote;
  const seen = new Set(remote.map((record) => record.signature));
  return [...remote, ...own.filter((record) => !seen.has(record.signature))];
}

// --- Searching ----------------------------------------------------------------

export async function searchSuperLikeRows(
  params: Record<string, string>
): Promise<SuperLikeRow[]> {
  const query = new URLSearchParams({
    service: 'DOCUMENT',
    mode: 'ALL',
    prefix: 'true',
    includemetadata: 'true',
    reverse: 'true',
    excludeblocked: 'true',
    ...params,
  });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok)
    throw new Error(`SuperLike search failed: ${response.status}`);
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as SuperLikeRow[]) : [];
}

const primed = new Map<string, { rows: SuperLikeRow[]; expires: number }>();
const postLoads = new Map<
  string,
  { at: number; records: Promise<SuperLikeRecord[]> }
>();
const settled = new Map<string, SuperLikeRecord[]>();

/** The feed's batch search found these for a post, so its card needn't search. */
export function primeSuperLikeRows(
  postId: string,
  rows: SuperLikeRow[],
  expires: number
) {
  const hit = primed.get(postId);
  if (hit && hit.expires > Date.now() && hit.rows.length === rows.length) {
    return;
  }
  primed.set(postId, { rows, expires });
  postLoads.delete(postId);
}

/** What was last found for a post, to show at once while it loads again. */
export function peekPostSuperLikes(
  postId: string
): SuperLikeRecord[] | undefined {
  return settled.get(postId);
}

export function forgetPostSuperLikes(postId: string) {
  primed.delete(postId);
  postLoads.delete(postId);
}

/** The SuperLikes on one post whose payments check out. */
export function loadPostSuperLikes(
  postId: string,
  author: string,
  hash: HashFn
): Promise<SuperLikeRecord[]> {
  const hit = postLoads.get(postId);
  if (hit && Date.now() - hit.at < POST_TTL_MS) return hit.records;
  const records = (async () => {
    const batch = primed.get(postId);
    let rows: SuperLikeRow[];
    if (batch && batch.expires > Date.now()) {
      rows = batch.rows;
    } else {
      const prefix = await postSuperLikePrefix(hash, postId);
      if (!prefix) return [];
      rows = await searchSuperLikeRows({
        identifier: prefix,
        limit: String(ROWS_PER_POST),
      });
    }
    const authorKey = author.toLowerCase();
    const parsed = rows
      .map(parseSuperLikeRow)
      .filter(
        (record): record is SuperLikeRecord =>
          Boolean(record) &&
          record!.postId === postId &&
          record!.author.toLowerCase() === authorKey
      );
    const verified = await verifySuperLikes(parsed);
    settled.set(postId, verified);
    return verified;
  })();
  postLoads.set(postId, { at: Date.now(), records });
  records.catch(() => {
    if (postLoads.get(postId)?.records === records) postLoads.delete(postId);
  });
  return records;
}

/** Tests only. */
export function resetSuperLikeCaches() {
  owners.clear();
  payments.clear();
  primed.clear();
  postLoads.clear();
  settled.clear();
  messages.clear();
}

// --- Messages -----------------------------------------------------------------

const messages = new Map<string, Promise<string>>();

export function rememberSuperLikeMessage(
  name: string,
  identifier: string,
  message: string
) {
  messages.set(`${name}\u0000${identifier}`, Promise.resolve(message));
}

/** The message a SuperLike was sent with, or '' when it had none. */
export function loadSuperLikeMessage(
  name: string,
  identifier: string
): Promise<string> {
  const key = `${name}\u0000${identifier}`;
  const hit = messages.get(key);
  if (hit) return hit;
  const message = (async () => {
    const response = await fetch(
      `/arbitrary/DOCUMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
    );
    if (!response.ok) throw new Error('SuperLike message not found');
    return readSuperLikeBody(await response.text()).message;
  })();
  messages.set(key, message);
  // Try again next time rather than keep a failed fetch.
  message.catch(() => messages.delete(key));
  return message;
}

/** The post a SuperLike is on, from its document. */
export async function fetchSuperLikeTarget(
  name: string,
  identifier: string
): Promise<{ postId: string; author: string } | null> {
  try {
    const response = await fetch(
      `/arbitrary/DOCUMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
    );
    if (!response.ok) return null;
    const body = readSuperLikeBody(await response.text());
    rememberSuperLikeMessage(name, identifier, body.message);
    return body.postId && body.author
      ? { postId: body.postId, author: body.author }
      : null;
  } catch {
    return null;
  }
}

export function readSuperLikeBody(text: string): {
  message: string;
  postId: string;
  author: string;
} {
  let body: unknown = text;
  try {
    body = JSON.parse(text);
    // Core may hand back the base64 that was published.
    if (typeof body === 'string') body = JSON.parse(atob(body));
  } catch {
    try {
      body = JSON.parse(atob(text));
    } catch {
      body = null;
    }
  }
  const value = (body && typeof body === 'object' ? body : {}) as Record<
    string,
    unknown
  >;
  const text_ = (key: string) =>
    typeof value[key] === 'string' ? (value[key] as string).trim() : '';
  return {
    message: text_('message').slice(0, SUPER_LIKE_MESSAGE_MAX),
    postId: text_('postId'),
    author: text_('author'),
  };
}

// --- Sending ------------------------------------------------------------------

/** The feed's count batch imports this file, so it stays free of qapp-core. */
function jsonToBase64(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function randomId(length: number): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => chars[byte % chars.length]).join('');
}

export function wholeQort(amount: number): number {
  return Math.floor(amount);
}

/** Step one: pay the author. Returns the payment's signature. */
export async function sendSuperLikePayment(input: {
  author: string;
  amount: number;
}): Promise<string> {
  const amount = wholeQort(input.amount);
  if (!(amount >= SUPER_LIKE_MIN)) {
    throw new FriendlyError(`A SuperLike is at least ${SUPER_LIKE_MIN} QORT.`);
  }
  const recipient = await ownerAddress(input.author);
  if (!recipient)
    throw new FriendlyError(`Couldn't find ${input.author}'s address.`);
  const payment = await qortalRequest({
    action: 'SEND_COIN',
    coin: 'QORT',
    recipient,
    amount,
  });
  const result = (payment && typeof payment === 'object' ? payment : {}) as {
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
  return result.signature;
}

export interface SuperLikeInput {
  viewer: string;
  postId: string;
  author: string;
  signature: string;
  amount: number;
  emoji: string;
  message: string;
  hash: HashFn;
}

/**
 * The document that ties the payment to the post, ready for Hub (in the
 * shape PUBLISH_MULTIPLE_QDN_RESOURCES takes), and the SuperLike it makes.
 */
export async function buildSuperLikeResource(input: SuperLikeInput): Promise<{
  resource: {
    identifier: string;
    service: 'DOCUMENT';
    name: string;
    base64: string;
    title: string;
    description: string;
  };
  record: SuperLikeRecord;
}> {
  const [prefix, authorHash] = await Promise.all([
    postSuperLikePrefix(input.hash, input.postId),
    input.hash(input.author),
  ]);
  if (!prefix || !authorHash) throw new Error('Could not name the SuperLike.');
  const identifier = prefix + randomId(RANDOM_CHARS);
  const emoji = cleanSuperLikeEmoji(input.emoji);
  const message = input.message.trim().slice(0, SUPER_LIKE_MESSAGE_MAX);
  return {
    resource: {
      identifier,
      service: 'DOCUMENT',
      name: input.viewer,
      base64: jsonToBase64({
        version: 1,
        type: 'torq-superlike',
        postId: input.postId,
        author: input.author,
        signature: input.signature,
        amount: input.amount,
        emoji,
        message,
      }),
      title: emoji,
      description: superLikeDescription({
        authorHash,
        signature: input.signature,
        postId: input.postId,
        author: input.author,
      }),
    },
    record: {
      name: input.viewer,
      identifier,
      postId: input.postId,
      author: input.author,
      signature: input.signature,
      emoji,
      created: Date.now(),
      amount: input.amount,
      message,
    },
  };
}

/** Once its document is out: remember the message, and look again later. */
export function superLikePublished(record: SuperLikeRecord) {
  rememberSuperLikeMessage(
    record.name,
    record.identifier,
    record.message ?? ''
  );
  forgetPostSuperLikes(record.postId);
}

/** Step two, for a SuperLike without a message: publish its document alone. */
export async function publishSuperLike(
  input: SuperLikeInput
): Promise<SuperLikeRecord> {
  const { resource, record } = await buildSuperLikeResource(input);
  const { base64, ...rest } = resource;
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    ...rest,
    data64: base64,
  });
  superLikePublished(record);
  return record;
}

// --- SuperLike replies --------------------------------------------------------

/**
 * A SuperLike's message is also published as an ordinary reply to the post,
 * so it can be replied to, liked and counted like any other. The reply
 * carries this tag; it shows as a SuperLike only when the post's own
 * SuperLikes, checked on chain, include its payment from its author.
 */
export interface SuperLikeReplyTag {
  signature: string;
  emoji?: string;
  amount?: number;
  /** The SuperLike's own document. */
  identifier?: string;
}

export function readSuperLikeReplyTag(data: unknown): SuperLikeReplyTag | null {
  const tag =
    data && typeof data === 'object'
      ? (data as { superLike?: unknown }).superLike
      : null;
  if (!tag || typeof tag !== 'object') return null;
  const { signature, emoji, amount, identifier } = tag as Record<
    string,
    unknown
  >;
  if (typeof signature !== 'string' || !SIGNATURE.test(signature)) return null;
  return {
    signature,
    ...(typeof emoji === 'string' ? { emoji: cleanSuperLikeEmoji(emoji) } : {}),
    ...(typeof amount === 'number' && Number.isFinite(amount)
      ? { amount }
      : {}),
    ...(typeof identifier === 'string' ? { identifier } : {}),
  };
}

/** What a reply that is a SuperLike shows: the checked emoji and amount. */
export interface SuperLikeMark {
  name: string;
  emoji: string;
  amount?: number;
  pending?: boolean;
}

/** A post's checked SuperLikes by payment, for the replies that carry them. */
export function superLikeMarks(
  records: SuperLikeRecord[]
): Record<string, SuperLikeMark> {
  const marks: Record<string, SuperLikeMark> = {};
  for (const record of records) {
    marks[record.signature] = {
      name: record.name,
      emoji: record.emoji,
      ...(record.amount != null ? { amount: record.amount } : {}),
      ...(record.pending ? { pending: true } : {}),
    };
  }
  return marks;
}

/** The mark for a reply, when its tag names a SuperLike its author sent. */
export function superLikeMarkFor(
  marks: Record<string, SuperLikeMark> | undefined,
  signature: string | undefined,
  replyAuthor: string
): SuperLikeMark | null {
  if (!marks || !signature) return null;
  const mark = marks[signature];
  return mark && mark.name.toLowerCase() === replyAuthor.toLowerCase()
    ? mark
    : null;
}

/** The viewer's spendable QORT, or null when it can't be read. */
export async function loadQortBalance(address: string): Promise<number | null> {
  if (!address) return null;
  try {
    const response = await fetch(
      `/addresses/balance/${encodeURIComponent(address)}`
    );
    if (!response.ok) return null;
    const value = Number(await response.text());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function formatSuperLikeQort(amount: number): string {
  if (amount >= 10_000) return `${Math.round(amount / 1000)}k`;
  if (amount >= 1000)
    return `${(amount / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (Number.isInteger(amount)) return String(amount);
  return amount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
