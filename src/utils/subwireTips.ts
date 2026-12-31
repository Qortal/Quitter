/**
 * SubWire's tip records. When a reader tips an article's author in SubWire,
 * SubWire publishes a DOCUMENT under the tipper's name:
 *   identifier  h('tip') + h(article identifier) + 8 random [A-Za-z0-9]
 *   title       tip
 *   description ~sig{signature}~,~p{article}~,~to{author}~,~a{amount}~
 *   data64      JSON {signature, article, author, amount, timestamp}
 * where h hashes with SubWire's salt (SUBWIRE_PUBLIC_SALT). Torq reads them
 * so a payment that SubWire already counts for one article can't show as a
 * tip on another. No qapp-core here: the caller builds the hash.
 *
 * Torq writes them too, from an article's comments: it pays the author
 * (SEND_COIN), then publishes the record and, with words, a tqc1 comment
 * carrying the tip (the standard's section 18) in one request, as SubWire
 * does. A retry never pays again. The write side is a port of SubWire's
 * src/utils/tipQdn.ts, with the same names where they fit.
 */
import type { HashFn } from './superLikes';
import { ownerAddress, type PaymentTx } from './chainPayments';
import { hubErrorText } from './hubDecline';
import {
  commentIdentifier,
  newCommentId,
  parseDescription,
  qortUnits,
  threadKey,
  TIP_SIG_START,
  tipAmountText,
  tqc1Subjects,
  type Tqc1Row,
} from './tqc1';
import {
  addTqc1Pending,
  dropTqc1Pending,
  fetchThreadRows,
  forgetOwedTqc1SubjectRecord,
  listsSubjectRecord,
  markTqc1Pending,
  peekThreadRows,
  prepareTqc1Comment,
  prepareTqc1SubjectRecord,
  sendResourcesReportingFailures,
  sentRows,
  type PreparedTqc1Comment,
  type PreparedTqc1Publish,
  type Tqc1Resource,
} from './tqc1Qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

const RANDOM_CHARS = 8;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{40,100}$/;
const AMOUNT = /^\d+(\.\d{1,8})?$/;
/** A deleted resource is republished as "RA==", which Core lists as 32. */
const DELETED_SIZE = 32;

/** One tip as its SubWire record describes it. */
export interface SubwireTipRecord {
  /** Who sent it: the record's name. */
  name: string;
  identifier: string;
  article: string;
  /** The article's author as published, who was paid. */
  author: string;
  signature: string;
  amount: number;
  created: number;
}

export type SubwireTipRow = {
  name?: string;
  identifier?: string;
  created?: number;
  updated?: number | null;
  size?: number;
  metadata?: { title?: string; description?: string | null } | null;
};

/** Where every tip record on one article starts: h('tip') + h(article). */
export async function subwireTipPrefix(
  hash: HashFn,
  article: string
): Promise<string | null> {
  const [tipHash, articleHash] = await Promise.all([
    hash('tip'),
    hash(article),
  ]);
  return tipHash && articleHash ? tipHash + articleHash : null;
}

/**
 * The whole description in one anchored pattern. Values may contain `~`:
 * hashed parts of identifiers map `/` to `~`, and so may names. The article
 * never contains a comma, so it ends at the first `~,~to`.
 */
const DESCRIPTION =
  /^~sig([1-9A-HJ-NP-Za-km-z]+)~,~p(.+?)~,~to(.+)~,~a(\d+(?:\.\d{1,8})?)~$/;

/** The fields a tip record's description holds, or null when it isn't one. */
export function parseSubwireTipDescription(description: unknown): {
  signature: string;
  article: string;
  author: string;
  amountText: string;
} | null {
  const match = String(description ?? '')
    .trim()
    .match(DESCRIPTION);
  if (!match) return null;
  const [, signature, article, author, amountText] = match;
  return { signature, article, author: author.trim(), amountText };
}

/** A search row as a tip record, or null when it isn't a whole one. */
export function parseSubwireTipRow(
  row: SubwireTipRow,
  prefix: string
): SubwireTipRecord | null {
  const name = row?.name?.trim();
  const identifier = row?.identifier?.trim();
  const description = row?.metadata?.description || '';
  if (!name || !identifier || !description) return null;
  if (row.size === DELETED_SIZE) return null;
  if (
    !identifier.startsWith(prefix) ||
    identifier.length !== prefix.length + RANDOM_CHARS
  ) {
    return null;
  }
  const fields = parseSubwireTipDescription(description);
  if (!fields) return null;
  const { signature, article, author, amountText } = fields;
  if (!SIGNATURE.test(signature) || !article || !author) return null;
  if (!AMOUNT.test(amountText)) return null;
  const amount = Number(amountText);
  if (!(amount > 0)) return null;
  // A tip to yourself would be paying yourself.
  if (author.toLowerCase() === name.toLowerCase()) return null;
  return {
    name,
    identifier,
    article,
    author,
    signature,
    amount,
    created: row.created || row.updated || 0,
  };
}

// --- Writing a tip ------------------------------------------------------------

/** The network's fee for a payment or a publish, in QORT. */
export const TIP_UNIT_FEE = 0.01;
/** The amounts the tip sheet offers first, in QORT. */
export const TIP_PRESETS = [1, 5, 10] as const;
/** A payment counts for a record or comment made up to a day after it. */
const PAYMENT_BEFORE_RECORD_MS = 24 * 60 * 60 * 1000;
/**
 * Core's `created` for a publish comes after the request (proof of work,
 * Hub's pause between resources): stop retrying this long before the end.
 */
const RETRY_MARGIN_MS = 30 * 60 * 1000;
/** How far a payment may seem to come before the send started. */
const CLOCK_ALLOWANCE_MS = 2 * 60 * 1000;
/** After a SEND_COIN that timed out, how long to warn it may still go through. */
const SEND_TIMEOUT_WARNING_MS = 10 * 60 * 1000;
/**
 * Tips paid for whose record or comment isn't out yet, kept across reloads
 * so the payment can still be tied to the article: {address: StoredTip[]}.
 */
const STORAGE_KEY = 'torq_unrecorded_tips';
const COMMENT_ID = /^[a-z0-9]{12}$/;
const MAX_TAGS = 3;

const lower = (name: string) => name.trim().toLowerCase();

/** An amount typed for a tip: above 0, at most 8 decimals. Null otherwise. */
export function parseTipAmount(text: string): number | null {
  const value = text.trim();
  if (!AMOUNT.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * The resources a tip publishes: its record, and with words its comment and
 * the thread's subject record when the thread has none.
 */
export const tipResourceCount = ({
  words,
  hasSubjectRecord,
}: {
  words: boolean;
  hasSubjectRecord: boolean;
}) => 1 + (words ? (hasSubjectRecord ? 1 : 2) : 0);

/** The fees on top of a tip: its payment's and one per resource, in QORT. */
export const tipFees = (resources: number) =>
  (qortUnits(TIP_UNIT_FEE) * (1 + resources)) / 1e8;

/** Whether a balance covers a tip with its fees, compared in 1e-8 units. */
export const canAffordTip = (
  balance: number,
  amount: number,
  resources: number
) =>
  qortUnits(balance) >=
  qortUnits(amount) + qortUnits(TIP_UNIT_FEE) * (1 + resources);

/** An article's thread: the comments its tips come with go there. */
const articleSubject = (author: string, article: string) =>
  tqc1Subjects.qdn('DOCUMENT', author, article);

/** A tip record's description, exactly as SubWire parses it. */
export function subwireTipDescription(input: {
  signature: string;
  article: string;
  author: string;
  amount: number;
}): string {
  return [
    `~sig${input.signature}~`,
    `~p${input.article}~`,
    `~to${input.author}~`,
    `~a${tipAmountText(input.amount)}~`,
  ].join(',');
}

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

/** Hashtags in a comment, for search, as the comments panel picks them. */
function hashtagsOf(text: string): string[] {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_]{1,24})/gu)].map((m) =>
    m[1].toLowerCase()
  );
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

/**
 * The signature of a payment just sent, when Hub didn't hand it back: the
 * oldest PAYMENT from the sender to the recipient with this amount, made
 * since `since` and not already tied to another tip. Only when
 * `allowEarlier` is set, and nothing newer matches, one made up to two
 * minutes before (a clock running a little ahead of the node's).
 */
export async function findPaymentSignature(input: {
  sender: string;
  recipient: string;
  amount: number;
  since: number;
  exclude?: Set<string>;
  allowEarlier?: boolean;
}): Promise<string | null> {
  const query = new URLSearchParams({
    txType: 'PAYMENT',
    address: input.sender,
    confirmationStatus: 'BOTH',
    reverse: 'true',
    limit: '10',
  });
  try {
    const response = await fetch(`/transactions/search?${query}`);
    if (!response.ok) return null;
    const list = (await response.json()) as PaymentTx[];
    if (!Array.isArray(list)) return null;
    const matches = list
      .filter(
        (tx): tx is PaymentTx & { signature: string } =>
          tx.type === 'PAYMENT' &&
          tx.creatorAddress === input.sender &&
          tx.recipient === input.recipient &&
          tx.amount != null &&
          qortUnits(tx.amount) === qortUnits(input.amount) &&
          typeof tx.signature === 'string' &&
          SIGNATURE.test(tx.signature) &&
          !input.exclude?.has(tx.signature)
      )
      .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
    const sent = matches.find((tx) => (tx.timestamp ?? 0) >= input.since);
    if (sent) return sent.signature;
    if (!input.allowEarlier) return null;
    // The one closest before the send started.
    const earlier = [...matches]
      .reverse()
      .find((tx) => (tx.timestamp ?? 0) >= input.since - CLOCK_ALLOWANCE_MS);
    return earlier?.signature ?? null;
  } catch {
    return null;
  }
}

/** The signature in what SEND_COIN resolved with, if it has one. */
export function signatureFromSendResult(result: unknown): string | null {
  if (result && typeof result === 'object' && 'signature' in result) {
    const { signature } = result as { signature?: unknown };
    if (typeof signature === 'string' && SIGNATURE.test(signature)) {
      return signature;
    }
  }
  return null;
}

/**
 * Hub hands Core's answer back as it is, so a payment Core refused can
 * resolve with {error, message} rather than reject: nothing was paid.
 */
export function sendResultError(result: unknown): unknown {
  if (
    result &&
    typeof result === 'object' &&
    'error' in result &&
    (result as { error?: unknown }).error != null &&
    !signatureFromSendResult(result)
  ) {
    return result;
  }
  return null;
}

// --- Your own tips ------------------------------------------------------------

/** The comment a tip comes with, kept until it is published. */
export interface SubwireTipComment {
  /** Its id (C) in the article's thread, chosen before paying. */
  C: string;
  text: string;
  published: boolean;
  /** The thread's subject record went out with it: not sent again. */
  subjectSent?: boolean;
  /**
   * The comment went out but the thread's subject record with it didn't:
   * still to send, until a search shows the thread has one (anyone's).
   */
  subjectPending?: boolean;
}

/** A tip paid here, kept until its record and its comment are out. */
export interface OwnSubwireTip extends SubwireTipRecord {
  /** A local key, stable while the signature and identifier change. */
  key: string;
  /**
   * recording: being published. recorded: all of it is out. unrecorded:
   * the payment went through but something didn't.
   */
  status: 'recording' | 'recorded' | 'unrecorded';
  /** The tipper's address, which paid. */
  sender: string;
  /** The author's address, which was paid. */
  recipient: string;
  /** When the send started, to find the payment again. */
  since: number;
  /** The record is out (the comment may still wait). */
  recordPublished?: boolean;
  /** Words sent with the tip, published as a comment on the article. */
  tipComment?: SubwireTipComment;
}

type StoredTip = Omit<OwnSubwireTip, 'identifier' | 'status'> & {
  identifier?: string;
};

const ownTips = new Map<string, OwnSubwireTip[]>();
const listeners = new Set<() => void>();
const EMPTY: OwnSubwireTip[] = [];
let restored = false;

const isTipComment = (value: unknown): value is SubwireTipComment => {
  if (!value || typeof value !== 'object') return false;
  const comment = value as Record<string, unknown>;
  return (
    typeof comment.C === 'string' &&
    COMMENT_ID.test(comment.C) &&
    typeof comment.text === 'string' &&
    comment.text.trim() !== '' &&
    typeof comment.published === 'boolean' &&
    (comment.subjectSent === undefined ||
      typeof comment.subjectSent === 'boolean') &&
    (comment.subjectPending === undefined ||
      typeof comment.subjectPending === 'boolean')
  );
};

const isStoredTip = (value: unknown): value is StoredTip => {
  if (!value || typeof value !== 'object') return false;
  const tip = value as Record<string, unknown>;
  if (tip.tipComment !== undefined && !isTipComment(tip.tipComment)) {
    return false;
  }
  if (
    tip.recordPublished !== undefined &&
    typeof tip.recordPublished !== 'boolean'
  ) {
    return false;
  }
  if (tip.identifier !== undefined && typeof tip.identifier !== 'string') {
    return false;
  }
  return (
    ['key', 'name', 'article', 'author', 'sender', 'recipient'].every(
      (field) => typeof tip[field] === 'string' && tip[field] !== ''
    ) &&
    typeof tip.signature === 'string' &&
    (tip.signature === '' || SIGNATURE.test(tip.signature)) &&
    typeof tip.amount === 'number' &&
    tip.amount > 0 &&
    typeof tip.since === 'number' &&
    typeof tip.created === 'number'
  );
};

/** Too old for a record or comment sent now to count (R4's 24 hours). */
const isExpired = (tip: Pick<StoredTip, 'since'>, now: number) =>
  now - tip.since > PAYMENT_BEFORE_RECORD_MS - RETRY_MARGIN_MS;

/** The stored tips, as they are now (another tab may have changed them). */
function readStoredTips(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || '{}'
    );
    return stored && typeof stored === 'object'
      ? (stored as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Bring back the tips a reload left unfinished, once. */
function restoreOwnTips() {
  if (restored) return;
  restored = true;
  const now = Date.now();
  for (const list of Object.values(readStoredTips())) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (!isStoredTip(tip) || isExpired(tip, now)) continue;
      const own: OwnSubwireTip = {
        ...tip,
        identifier: tip.identifier ?? '',
        status: 'unrecorded',
      };
      ownTips.set(tip.article, [...(ownTips.get(tip.article) ?? []), own]);
    }
  }
}

function saveOwnTips() {
  const now = Date.now();
  const byAddress: Record<string, StoredTip[]> = {};
  const known = new Set<string>();
  for (const list of ownTips.values()) {
    for (const tip of list) known.add(tip.key);
  }
  // Another tab keeps its tips here too: keep the ones this tab doesn't
  // know, and write over only its own.
  for (const [address, list] of Object.entries(readStoredTips())) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (!isStoredTip(tip) || known.has(tip.key) || isExpired(tip, now)) {
        continue;
      }
      (byAddress[address] ??= []).push(tip);
    }
  }
  for (const list of ownTips.values()) {
    for (const tip of list) {
      if (tip.status === 'recorded' || isExpired(tip, now)) continue;
      (byAddress[tip.sender] ??= []).push({
        key: tip.key,
        name: tip.name,
        article: tip.article,
        author: tip.author,
        signature: tip.signature,
        amount: tip.amount,
        created: tip.created,
        sender: tip.sender,
        recipient: tip.recipient,
        since: tip.since,
        ...(tip.identifier ? { identifier: tip.identifier } : {}),
        ...(tip.recordPublished ? { recordPublished: true } : {}),
        ...(tip.tipComment ? { tipComment: tip.tipComment } : {}),
      });
    }
  }
  try {
    if (Object.keys(byAddress).length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(byAddress));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage full or blocked: the tip still shows for this session.
  }
}

/** All that a paid tip still lacks is its thread's subject record. */
export const onlySubjectWaits = (
  tip: Pick<OwnSubwireTip, 'recordPublished' | 'tipComment'>
) =>
  !!tip.recordPublished &&
  !!tip.tipComment?.published &&
  !!tip.tipComment.subjectPending;

/** Record, comment and the thread's subject record are all out. */
const allOut = (tip: Pick<OwnSubwireTip, 'recordPublished' | 'tipComment'>) =>
  !!tip.recordPublished &&
  (!tip.tipComment ||
    (tip.tipComment.published && !tip.tipComment.subjectPending));

export function subscribeOwnSubwireTips(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Your own tips on one article, from this session and those a reload kept. */
export function getOwnSubwireTips(article: string): OwnSubwireTip[] {
  restoreOwnTips();
  return ownTips.get(article) ?? EMPTY;
}

function setOwnTips(article: string, next: OwnSubwireTip[]) {
  ownTips.set(article, next);
  saveOwnTips();
  listeners.forEach((listener) => listener());
}

function setOwnTip(tip: OwnSubwireTip) {
  restoreOwnTips();
  const list = ownTips.get(tip.article) ?? [];
  const index = list.findIndex((item) => item.key === tip.key);
  setOwnTips(
    tip.article,
    index === -1
      ? [...list, tip]
      : list.map((item, i) => (i === index ? tip : item))
  );
}

/** Signatures other tips already stand for, so none is used twice. */
function usedSignatures(exceptKey: string): Set<string> {
  const used = new Set<string>();
  for (const list of ownTips.values()) {
    for (const tip of list) {
      if (tip.key !== exceptKey && tip.signature) used.add(tip.signature);
    }
  }
  // Another tab's too: two tabs never tie one payment to two tips.
  for (const list of Object.values(readStoredTips())) {
    if (!Array.isArray(list)) continue;
    for (const tip of list) {
      if (isStoredTip(tip) && tip.key !== exceptKey && tip.signature) {
        used.add(tip.signature);
      }
    }
  }
  return used;
}

/** Whether rows list a tip's comment, not deleted, with its token. */
function listsTipComment(
  rows: Tqc1Row[],
  S: string,
  tip: Pick<OwnSubwireTip, 'name' | 'signature'>,
  C: string
): boolean {
  const identifier = commentIdentifier(S, '0', C);
  const sigStart = tip.signature.slice(0, TIP_SIG_START);
  return rows.some((row) => {
    if (row.identifier !== identifier) return false;
    if (lower(row.name) !== lower(tip.name)) return false;
    if ((row.size ?? Infinity) <= DELETED_SIZE) return false;
    const meta = parseDescription(row.metadata?.description);
    return !!meta && !meta.deleted && meta.tip?.sigStart === sigStart;
  });
}

/**
 * Own tips whose comment a thread search lists (published just before a
 * reload, or though Hub answered with an error) no longer offer it again.
 * Read from the rows the thread's search left, with no request of its own;
 * no rows here, nothing changes. A comment found this way may have gone
 * without the thread's subject record: unless the rows list one, it is
 * still to send. One still to send is done once they list a valid one,
 * whoever published it.
 */
export async function settleOwnSubwireTips(
  article: string,
  author: string,
  rows?: Tqc1Row[]
): Promise<void> {
  const waiting = (list: OwnSubwireTip[] | undefined) =>
    !!list?.some(
      (tip) =>
        tip.status === 'unrecorded' &&
        !!tip.signature &&
        lower(tip.author) === lower(author) &&
        (tip.tipComment?.published === false ||
          !!tip.tipComment?.subjectPending)
    );
  if (!waiting(getOwnSubwireTips(article))) return;
  const S = await threadKey(articleSubject(author, article));
  const known = rows ?? peekThreadRows(S);
  if (!known) return;
  const hasSubjectRecord = await listsSubjectRecord(S, known);
  const sent = sentRows(S, known);
  const list = ownTips.get(article);
  if (!list || !waiting(list)) return;
  let changed = false;
  const next = list.map((tip) => {
    if (
      tip.status !== 'unrecorded' ||
      !tip.signature ||
      !tip.tipComment ||
      lower(tip.author) !== lower(author)
    ) {
      return tip;
    }
    let tipComment = tip.tipComment;
    if (!tipComment.published && listsTipComment(sent, S, tip, tipComment.C)) {
      tipComment = {
        ...tipComment,
        published: true,
        ...(!tipComment.subjectSent && !hasSubjectRecord
          ? { subjectPending: true }
          : {}),
      };
    }
    if (tipComment.subjectPending && hasSubjectRecord) {
      tipComment = { ...tipComment };
      delete tipComment.subjectPending;
    }
    if (tipComment === tip.tipComment) return tip;
    changed = true;
    const updated = { ...tip, tipComment };
    return allOut(updated)
      ? { ...updated, status: 'recorded' as const }
      : updated;
  });
  if (changed) setOwnTips(article, next);
}

/** The record's resource: the identifier stays the same on every retry. */
function tipRecordResource(
  tip: OwnSubwireTip,
  timestamp: number
): Tqc1Resource {
  return {
    service: 'DOCUMENT',
    name: tip.name,
    identifier: tip.identifier,
    title: 'tip',
    description: subwireTipDescription(tip),
    data64: jsonToBase64({
      signature: tip.signature,
      article: tip.article,
      author: tip.author,
      amount: tip.amount,
      timestamp,
    }),
  };
}

/** The comment a tip comes with, ready to send: the same every time. */
function tipCommentPublish(
  tip: OwnSubwireTip,
  comment: SubwireTipComment,
  hasSubjectRecord: boolean
): Promise<PreparedTqc1Comment> {
  return prepareTqc1Comment({
    subject: articleSubject(tip.author, tip.article),
    myName: tip.name,
    text: comment.text,
    parent: null,
    subjectPublisher: tip.author,
    tags: hashtagsOf(comment.text),
    hasSubjectRecord,
    C: comment.C,
    tip: { signature: tip.signature, amount: tip.amount },
  });
}

/** Whether the article's thread has its subject record, from a fresh search. */
async function threadHasSubjectRecord(
  tip: OwnSubwireTip,
  rows?: Tqc1Row[]
): Promise<boolean> {
  try {
    const S = await threadKey(articleSubject(tip.author, tip.article));
    return await listsSubjectRecord(
      S,
      rows ?? (await fetchThreadRows(S, { fresh: true }))
    );
  } catch {
    // Unknown: send it. A second copy under one's own name does no harm.
    return false;
  }
}

/**
 * On a retry: what Hub published after all, though it answered with an error
 * or not at all. Sending it again would show the comment as edited. Also
 * hands back the thread's fresh rows when it searched them.
 */
async function markWhatIsOut(
  tip: OwnSubwireTip
): Promise<{ tip: OwnSubwireTip; rows?: Tqc1Row[] }> {
  let next = tip;
  let rows: Tqc1Row[] | undefined;
  if (!tip.recordPublished && tip.identifier) {
    try {
      const found = (await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'DOCUMENT',
        identifier: tip.identifier,
        name: tip.name,
        exactMatchNames: true,
        includeMetadata: true,
        mode: 'ALL',
        limit: 5,
      })) as SubwireTipRow[] | null;
      const out = (Array.isArray(found) ? found : []).some(
        (row) =>
          row?.identifier === tip.identifier &&
          lower(row.name || '') === lower(tip.name) &&
          parseSubwireTipDescription(row.metadata?.description)?.signature ===
            tip.signature
      );
      if (out) next = { ...next, recordPublished: true };
    } catch {
      // Unknown: send it.
    }
  }
  const pending = tip.tipComment?.published ? null : tip.tipComment;
  if (pending || tip.tipComment?.subjectPending) {
    try {
      const S = await threadKey(articleSubject(tip.author, tip.article));
      rows = await fetchThreadRows(S, { fresh: true });
      const hasSubjectRecord = await listsSubjectRecord(S, rows);
      if (pending && listsTipComment(sentRows(S, rows), S, tip, pending.C)) {
        // Out though Hub didn't say so: the thread's subject record may not
        // have gone with it. Unless the thread lists one, it is sent now.
        const tipComment: SubwireTipComment = { ...pending, published: true };
        if (!pending.subjectSent && !hasSubjectRecord) {
          tipComment.subjectPending = true;
        }
        next = { ...next, tipComment };
      } else if (!pending && hasSubjectRecord && tip.tipComment) {
        // Anyone's subject record will do: someone may have published it.
        const tipComment = { ...tip.tipComment };
        delete tipComment.subjectPending;
        next = { ...next, tipComment };
      }
    } catch {
      // Unknown: send it.
    }
  }
  return { tip: next, rows };
}

/**
 * Publish what a paid tip still lacks: its record, and the comment that came
 * with it (with the thread's subject record when the thread has none), in
 * one request. Never pays: on a retry it only looks the payment up again and
 * sends what failed, with the same identifiers and the same words. A subject
 * record that failed while its comment went out is sent on the next retry,
 * unless the thread has one by then. Resolves with the tip's new state; the
 * store is updated as it goes.
 */
async function recordTip(
  tip: OwnSubwireTip,
  hash: HashFn,
  known: { hasSubjectRecord?: boolean; retry?: boolean } = {}
): Promise<OwnSubwireTip> {
  let current: OwnSubwireTip = { ...tip, status: 'recording' };
  setOwnTip(current);
  let comment: PreparedTqc1Comment | null = null;
  let subjectOnly: PreparedTqc1Publish | null = null;
  try {
    if (!current.signature) {
      // Core may need a moment before a new payment shows in a search.
      const attempts = 3;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
        const signature = await findPaymentSignature({
          sender: current.sender,
          recipient: current.recipient,
          amount: current.amount,
          since: current.since,
          exclude: usedSignatures(current.key),
          allowEarlier: attempt === attempts - 1,
        });
        if (signature) {
          current = { ...current, signature };
          break;
        }
      }
      if (!current.signature) throw new Error('payment-not-found');
      setOwnTip(current);
    }
    let rows: Tqc1Row[] | undefined;
    if (!current.identifier) {
      const prefix = await subwireTipPrefix(hash, current.article);
      if (!prefix) throw new Error('Could not name the tip record.');
      current = { ...current, identifier: prefix + randomId(RANDOM_CHARS) };
      setOwnTip(current);
    } else if (known.retry) {
      ({ tip: current, rows } = await markWhatIsOut(current));
    }
    const timestamp = Date.now();
    const resources: Tqc1Resource[] = [];
    const recordSent = !current.recordPublished;
    if (recordSent) resources.push(tipRecordResource(current, timestamp));
    const pendingComment = current.tipComment?.published
      ? null
      : current.tipComment;
    if (pendingComment) {
      const hasSubjectRecord =
        !!pendingComment.subjectSent ||
        (known.hasSubjectRecord ??
          (await threadHasSubjectRecord(current, rows)));
      comment = await tipCommentPublish(
        current,
        pendingComment,
        hasSubjectRecord
      );
      resources.push(...comment.resources);
      addTqc1Pending(comment.S, comment.rows, 'sending');
    } else if (current.tipComment?.subjectPending) {
      // The comment is out; only the thread's subject record is left.
      subjectOnly = await prepareTqc1SubjectRecord({
        subject: articleSubject(current.author, current.article),
        myName: current.name,
      });
      resources.push(...subjectOnly.resources);
      addTqc1Pending(subjectOnly.S, subjectOnly.rows, 'sending');
    }
    const { failed } = resources.length
      ? await sendResourcesReportingFailures(resources)
      : { failed: [] as Tqc1Resource[] };
    const failedIds = new Set(failed.map((resource) => resource.identifier));
    const recordOut = !recordSent || !failedIds.has(current.identifier);
    const commentOut = !comment || !failedIds.has(comment.identifier);
    const sent = comment ?? subjectOnly;
    if (sent) {
      // Rows of resources that failed never went out; the rest did.
      for (const row of sent.rows) {
        if (failedIds.has(row.identifier)) {
          dropTqc1Pending(sent.S, row.identifier);
        } else {
          markTqc1Pending(sent.S, row.identifier, 'syncing');
        }
      }
    }
    const subjectRecord = sent?.rows.find(
      (row) => row.identifier !== comment?.identifier
    );
    const subjectOut =
      !!subjectRecord && !failedIds.has(subjectRecord.identifier);
    // Hub published the thread's subject record: no comment owes it now.
    if (sent && subjectOut) forgetOwedTqc1SubjectRecord(sent.S);
    let tipComment = current.tipComment;
    if (tipComment && pendingComment) {
      tipComment = { ...tipComment, published: commentOut };
      if (subjectRecord && subjectOut) tipComment.subjectSent = true;
      // Failed while the comment went out: kept for the next retry. Failed
      // with the comment: the retry checks the thread again anyway.
      if (subjectRecord && !subjectOut && commentOut) {
        tipComment.subjectPending = true;
      }
    } else if (tipComment && subjectOnly && subjectOut) {
      tipComment = { ...tipComment, subjectSent: true };
      delete tipComment.subjectPending;
    }
    current = {
      ...current,
      recordPublished: recordOut,
      tipComment,
      created: recordSent && recordOut ? timestamp : current.created,
      status: allOut({ recordPublished: recordOut, tipComment })
        ? 'recorded'
        : 'unrecorded',
    };
    setOwnTip(current);
    if (!commentOut) throw new Error('comment-unpublished');
    if (!recordOut) throw new Error('record-unpublished');
    // The tip and its words are out: only a retry asked for says so.
    if (known.retry && tipComment?.subjectPending) {
      throw new Error('subject-unpublished');
    }
  } catch (error) {
    const sent = comment ?? subjectOnly;
    if (sent && current.status === 'recording') {
      // Nothing went out: the comment waits for a retry, not in the thread.
      for (const row of sent.rows) dropTqc1Pending(sent.S, row.identifier);
    }
    if (current.status === 'recording') {
      current = { ...current, status: 'unrecorded' };
      setOwnTip(current);
      if (
        current.tipComment &&
        !current.tipComment.published &&
        current.signature
      ) {
        throw new Error('comment-unpublished');
      }
      if (onlySubjectWaits(current)) throw new Error('subject-unpublished');
    }
    throw error;
  }
  return current;
}

/**
 * After a payment went through: show it at once, then publish its record and
 * the comment that came with it. hasSubjectRecord: what the thread looked
 * like just before paying.
 */
export function startSubwireTipRecord(
  input: {
    name: string;
    article: string;
    author: string;
    amount: number;
    signature: string | null;
    sender: string;
    recipient: string;
    since: number;
    /** Words to publish with the tip, and their comment id (chosen before paying). */
    comment?: { C: string; text: string } | null;
    hasSubjectRecord?: boolean;
  },
  hash: HashFn
): Promise<OwnSubwireTip> {
  const text = input.comment?.text.trim();
  const tip: OwnSubwireTip = {
    key: `${input.since}-${randomId(6)}`,
    name: input.name,
    identifier: '',
    article: input.article,
    author: input.author,
    signature: input.signature ?? '',
    amount: input.amount,
    created: Date.now(),
    status: 'recording',
    sender: input.sender,
    recipient: input.recipient,
    since: input.since,
    ...(input.comment && text
      ? { tipComment: { C: input.comment.C, text, published: false } }
      : {}),
  };
  return recordTip(tip, hash, { hasSubjectRecord: input.hasSubjectRecord });
}

/** Try again what a paid tip still lacks, under the name that paid. No second payment. */
export function retrySubwireTip(
  tip: OwnSubwireTip,
  hash: HashFn
): Promise<OwnSubwireTip> {
  const latest = getOwnSubwireTips(tip.article).find(
    (item) => item.key === tip.key
  );
  if (!latest) return Promise.reject(new Error('Unknown tip'));
  // Already on its way or out: don't publish it twice.
  if (latest.status !== 'unrecorded') return Promise.resolve(latest);
  // A subject record isn't tied to the payment's window.
  if (!onlySubjectWaits(latest) && isExpired(latest, Date.now())) {
    setOwnTips(
      latest.article,
      getOwnSubwireTips(latest.article).filter(
        (item) => item.key !== latest.key
      )
    );
    return Promise.reject(new Error('tip-expired'));
  }
  return recordTip(latest, hash, { retry: true });
}

const errorCode = (error: unknown) =>
  error instanceof Error ? error.message : '';

/**
 * One retry over several tips, oldest first, publishing only what its label
 * names. 'publish' sends what records and comments lack, and leaves out tips
 * that lack only their subject record (their own retry comes after). A
 * subject record that fails after its tip's record went out doesn't stop the
 * others: its error comes when they are done. Anything else that fails stops
 * the loop. 'subject' sends only those subject records and stops at the
 * first failure: one thread, one record.
 */
export async function retrySubwireTips(
  tips: OwnSubwireTip[],
  kind: 'publish' | 'subject',
  hash: HashFn
): Promise<void> {
  const chosen = tips
    .filter(
      (tip) =>
        tip.status === 'unrecorded' &&
        (kind === 'subject' ? onlySubjectWaits(tip) : !onlySubjectWaits(tip))
    )
    .sort((a, b) => a.since - b.since);
  let subjectFailed: unknown = null;
  for (const tip of chosen) {
    try {
      await retrySubwireTip(tip, hash);
    } catch (error) {
      if (kind === 'publish' && errorCode(error) === 'subject-unpublished') {
        subjectFailed ??= error;
        continue;
      }
      throw error;
    }
  }
  if (subjectFailed) throw subjectFailed;
}

/** Why a tip's record or comment failed, in words for the reader. */
export function subwireTipErrorMessage(error: unknown): string {
  const code = errorCode(error);
  if (code === 'payment-not-found') {
    return "Your payment isn't on the network yet. Try again in a minute.";
  }
  if (code === 'tip-expired') {
    return 'Your tip was paid but can no longer be shown on the article.';
  }
  if (code === 'comment-unpublished') {
    return "Your tip was sent. Your comment isn't published yet.";
  }
  if (code === 'subject-unpublished') {
    return "Your tip and comment are published, but other apps can't tell yet which article your comment is on. Try again later.";
  }
  return "Your tip was sent, but it isn't shown on the article yet.";
}

let sendTimedOutAt = 0;

/** A SEND_COIN that timed out in the last ten minutes may still go through. */
export const tipSendMayStillGo = (now = Date.now()) =>
  sendTimedOutAt > 0 && now - sendTimedOutAt < SEND_TIMEOUT_WARNING_MS;

/**
 * Tips an article's author: their address, the thread's subject record and
 * the comment's id first, then the payment (SEND_COIN, the exact amount),
 * then the record and the words (startSubwireTipRecord). onPaid: the payment
 * went through, so the words now belong to the tip. Rejects before paying
 * with the reason (no address, declined, Core refused), or after it with
 * what didn't go out (subwireTipErrorMessage).
 */
export async function sendSubwireTip(input: {
  name: string;
  /** The tipper's address, which pays. */
  sender: string;
  article: string;
  /** The article's publisher, as published. */
  author: string;
  amount: number;
  text: string;
  hash: HashFn;
  onPaid?: () => void;
}): Promise<OwnSubwireTip> {
  if (!(input.amount > 0)) throw new Error('Choose an amount above 0.');
  const recipient = await ownerAddress(input.author);
  if (!recipient) throw new Error(`Couldn't find ${input.author}'s address.`);
  // SubWire doesn't count a tip to the tipper's own address.
  if (recipient === input.sender) throw new Error("You can't tip yourself.");
  const text = input.text.trim();
  const S = await threadKey(articleSubject(input.author, input.article));
  const hasSubjectRecord = text
    ? await fetchThreadRows(S)
        .then((rows) => listsSubjectRecord(S, rows))
        .catch(() => false)
    : undefined;
  const C = newCommentId();
  const since = Date.now();
  let result: unknown;
  try {
    result = await qortalRequest({
      action: 'SEND_COIN',
      coin: 'QORT',
      recipient,
      amount: input.amount,
    });
  } catch (error) {
    // Hub may still send it after giving up on the answer.
    if (/timed?\s?out/i.test(hubErrorText(error))) sendTimedOutAt = Date.now();
    throw error;
  }
  const refused = sendResultError(result);
  if (refused) throw refused;
  input.onPaid?.();
  return startSubwireTipRecord(
    {
      name: input.name,
      article: input.article,
      author: input.author,
      amount: input.amount,
      signature: signatureFromSendResult(result),
      sender: input.sender,
      recipient,
      since,
      comment: text ? { C, text } : null,
      hasSubjectRecord,
    },
    input.hash
  );
}

/** Tests only. keepStorage: as a reload does, read the stored tips again. */
export function resetSubwireTipStore({
  keepStorage = false,
}: { keepStorage?: boolean } = {}) {
  ownTips.clear();
  restored = false;
  sendTimedOutAt = 0;
  if (keepStorage) return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // No storage: nothing kept there.
  }
}
