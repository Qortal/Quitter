/**
 * Tips on Torq Standard comments (the standard's section 18): a comment can
 * carry QORT its writer sent the subject's publisher. The description has
 * `~tip:{amount}:{first 16 characters of the signature}~` and the body
 * `"tip": {"signature", "amount"}`; readers show the tip once the payment
 * checks out on chain. A port of SubWire's checks (its `checkCommentTips` in
 * src/utils/tipQdn.ts), with the same names so the two stay comparable.
 * No qapp-core here: the caller builds the hash.
 */
import {
  fetchPayment,
  isConfirmed,
  mapPool,
  ownerAddress,
  type PaymentTx,
} from './chainPayments';
import type { HashFn } from './superLikes';
import { parseSubwireTipDescription, parseSubwireTipRow } from './subwireTips';
import {
  parseCommentIdentifier,
  parseDescription,
  qortUnits,
  readBodyTip,
  subjectFromRows,
  subjectIdentifier,
  subjectPublisher,
  threadKey,
  TIP_SIG_START,
  tipsAgree,
  tqc1Subjects,
  TQC1_PREFIX,
  TQC1_SERVICE,
  type Tqc1Body,
  type Tqc1Node,
  type Tqc1Row,
} from './tqc1';
import { fetchTqc1BodyIfThere } from './tqc1Qdn';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** A payment may come a while before its comment (a retry), never long after. */
const PAYMENT_BEFORE_COMMENT_MS = 24 * 60 * 60 * 1000;
const PAYMENT_AFTER_COMMENT_MS = 10 * 60 * 1000;
/**
 * A comment's payment comes before it, so one still missing this long after
 * the comment never came: the tip is then left out, not shown as checking.
 */
export const MISSING_PAYMENT_GIVE_UP_MS = 30 * 60 * 1000;
/** Rows that may claim one payment, read back to find the one it counts for. */
const MAX_SIGNATURE_ROWS = 20;
/** Core lists a deleted resource ("RA==") at this size. */
const DELETED_MAX_SIZE = 32;

const lower = (name: unknown) =>
  String(name ?? '')
    .trim()
    .toLowerCase();

/** A comment's tip as a reader sees it. */
export interface CommentTip {
  name: string;
  identifier: string;
  C: string;
  /** '' while the body isn't here. */
  signature: string;
  amount: number;
  created: number;
  /**
   * ok: the payment checks out and is in a block. checking: not known yet,
   * or not in a block yet (not counted).
   */
  state: 'ok' | 'checking';
  /** A SubWire tip record for this payment passed the checks for this thread. */
  hasRecord: boolean;
}

/** Whether a payment backs a tip: sender, recipient, amount and time. */
export function paymentMatches(
  tx: PaymentTx | null,
  claim: { amount: number; created: number },
  sender: string | null,
  recipient: string | null
): boolean {
  if (!tx || tx.type !== 'PAYMENT' || !sender || !recipient) return false;
  if (tx.creatorAddress !== sender || tx.recipient !== recipient) return false;
  if (sender === recipient) return false;
  if (tx.amount == null || qortUnits(tx.amount) !== qortUnits(claim.amount)) {
    return false;
  }
  if (typeof tx.timestamp === 'number' && claim.created > 0) {
    const lead = claim.created - tx.timestamp;
    if (lead > PAYMENT_BEFORE_COMMENT_MS || lead < -PAYMENT_AFTER_COMMENT_MS) {
      return false;
    }
  }
  return true;
}

// --- One payment, one tip -----------------------------------------------------

/** null: the thread has no subject record. undefined: the search failed. */
const publishers = new Map<string, Promise<string | null | undefined>>();
const winners = new Map<string, Promise<SignatureAnswer>>();

/** Tell the claim check who a thread's publisher is, so it needn't search. */
export function knowPublisher(S: string, publisher: string) {
  if (!publishers.has(S)) publishers.set(S, Promise.resolve(publisher));
}

/** The publisher of the thread S, from its subject record. Cached. */
function threadPublisher(S: string): Promise<string | null | undefined> {
  const hit = publishers.get(S);
  if (hit) return hit;
  const found = (async () => {
    const rows = (await qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: TQC1_SERVICE,
      identifier: subjectIdentifier(S),
      mode: 'ALL',
      includeMetadata: true,
      excludeBlocked: true,
      limit: 5,
    })) as Tqc1Row[] | null;
    if (!Array.isArray(rows)) throw new Error('Subject search failed');
    const subject = await subjectFromRows(rows, S);
    return subject ? subjectPublisher(subject) : null;
  })().catch(() => undefined);
  publishers.set(S, found);
  void found.then((name) => {
    if (!name && publishers.get(S) === found) publishers.delete(S);
  });
  return found;
}

/** One place a payment is said to be a tip: a SubWire record or a comment. */
interface Claim {
  /** The thread key of the subject it tips. */
  S: string;
  publisher: string;
  name: string;
  amount: number;
  created: number;
  record: boolean;
}

/**
 * Claims found for a payment. incomplete: some row couldn't be read just now
 * (a lookup failed), so a later claim may have won only for that reason.
 */
interface Claims {
  claims: Claim[];
  incomplete: boolean;
}

/**
 * Whether a claim's payment checks out: right sender, recipient, amount and
 * time. null: a name's owner couldn't be looked up, so it isn't known.
 */
async function claimHolds(
  claim: Claim,
  tx: PaymentTx
): Promise<boolean | null> {
  if (lower(claim.name) === lower(claim.publisher)) return false;
  const [sender, recipient] = await Promise.all([
    ownerAddress(claim.name),
    ownerAddress(claim.publisher),
  ]);
  if (!sender || !recipient) return null;
  return paymentMatches(tx, claim, sender, recipient);
}

/** SubWire's tip records that name a payment, as claims. */
async function recordClaims(signature: string, hash: HashFn): Promise<Claims> {
  const tipHash = await hash('tip');
  if (!tipHash) return { claims: [], incomplete: true };
  // With prefix set, Core matches the description from its start too.
  const rows = (await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: 'DOCUMENT',
    identifier: tipHash,
    prefix: true,
    description: `~sig${signature}~`,
    includeMetadata: true,
    mode: 'ALL',
    excludeBlocked: true,
    limit: MAX_SIGNATURE_ROWS,
  })) as Tqc1Row[] | null;
  if (!Array.isArray(rows)) throw new Error('Tip search failed');
  const claims: Claim[] = [];
  let incomplete = false;
  for (const row of rows) {
    const fields = parseSubwireTipDescription(row?.metadata?.description);
    if (!fields || fields.signature !== signature) continue;
    const articleHash = await hash(fields.article);
    if (!articleHash) {
      incomplete = true;
      continue;
    }
    const record = parseSubwireTipRow(row, tipHash + articleHash);
    if (!record) continue;
    claims.push({
      S: await threadKey(
        tqc1Subjects.qdn('DOCUMENT', record.author, record.article)
      ),
      publisher: record.author,
      name: record.name,
      amount: record.amount,
      created: record.created,
      record: true,
    });
  }
  return { claims, incomplete };
}

/** The comments, in any thread, whose tip names a payment, as claims. */
async function commentClaims(signature: string): Promise<Claims> {
  const sigStart = signature.slice(0, TIP_SIG_START);
  const rows = (await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: TQC1_SERVICE,
    identifier: TQC1_PREFIX,
    description: `:${sigStart}~`,
    mode: 'ALL',
    includeMetadata: true,
    excludeBlocked: true,
    limit: MAX_SIGNATURE_ROWS,
  })) as Tqc1Row[] | null;
  if (!Array.isArray(rows)) throw new Error('Comment search failed');
  const claims: Claim[] = [];
  let incomplete = false;
  for (const row of rows) {
    const id = parseCommentIdentifier(row?.identifier);
    const meta = parseDescription(row?.metadata?.description);
    if (!id || !meta?.tip || meta.deleted) continue;
    if ((row.size ?? Infinity) <= DELETED_MAX_SIZE) continue;
    // Search ignores case: the signature's start must match exactly.
    if (meta.tip.sigStart !== sigStart) continue;
    const body = await fetchTqc1BodyIfThere(
      row.name,
      row.identifier,
      row.updated ?? row.created ?? null
    );
    if (body === undefined) {
      // Not fetched (yet): it may be the earliest claim.
      incomplete = true;
      continue;
    }
    const bodyTip = readBodyTip(body);
    if (!bodyTip || bodyTip.signature !== signature) continue;
    if (!tipsAgree(meta.tip, bodyTip)) continue;
    const publisher = await threadPublisher(id.S);
    if (!publisher) {
      // No subject record: skipped. The search failed: it may be the
      // earliest claim.
      if (publisher === undefined) incomplete = true;
      continue;
    }
    claims.push({
      S: id.S,
      publisher,
      name: row.name,
      amount: bodyTip.amount,
      created: row.created || 0,
      record: false,
    });
  }
  return { claims, incomplete };
}

interface SignatureAnswer {
  /** The thread the payment counts for; null when no claim was found to hold. */
  S: string | null;
  /** Threads with a SubWire record for this payment that holds. */
  recordThreads: Set<string>;
}

/**
 * The subject (thread key) one payment counts for: that of its earliest
 * claim anywhere, record or comment, whose payment checks out. Without this,
 * a reader could pay once and claim the same payment under each of the
 * publisher's subjects. One search of each kind per signature per session.
 * An answer is kept only when every claim could be read: one with a failed
 * search, an unread body, an unknown owner or no hash is used once and asked
 * again next time. With S null each comment's own check stands.
 */
function signatureSubject(
  signature: string,
  tx: PaymentTx,
  hash: HashFn | null
): Promise<SignatureAnswer> {
  const hit = winners.get(signature);
  if (hit) return hit;
  const failed: Claims = { claims: [], incomplete: true };
  const found = (async () => {
    const [records, comments] = await Promise.all([
      hash
        ? recordClaims(signature, hash).catch(() => failed)
        : // Without the hash the tip records can't be searched.
          Promise.resolve(failed),
      commentClaims(signature).catch(() => failed),
    ]);
    let complete = !records.incomplete && !comments.incomplete;
    const claims = [...records.claims, ...comments.claims].sort(
      (a, b) => a.created - b.created
    );
    let S: string | null = null;
    const recordThreads = new Set<string>();
    for (const claim of claims) {
      // Past the winner only records still matter (for hasRecord).
      if (S && !claim.record) continue;
      const holds = await claimHolds(claim, tx);
      if (holds === null) complete = false;
      if (!holds) continue;
      if (!S) S = claim.S;
      if (claim.record) recordThreads.add(claim.S);
    }
    return { answer: { S, recordThreads }, complete };
  })().catch(() => ({
    answer: { S: null, recordThreads: new Set<string>() },
    complete: false,
  }));
  const answer = found.then((result) => result.answer);
  winners.set(signature, answer);
  void found.then(({ answer: { S }, complete }) => {
    if ((!S || !complete) && winners.get(signature) === answer) {
      winners.delete(signature);
    }
  });
  return answer;
}

// --- Tips that come with a comment --------------------------------------------

/**
 * The tips a thread's comments carry, by comment identifier. Comments
 * missing from the answer carry none that counts (they show as plain ones).
 * bodyOf gives a comment's body: null when it was read and isn't a tqc1
 * body, undefined while it isn't here. publisher: the subject's publisher,
 * who every tip in the thread goes to; with none, no comment carries a tip.
 */
export async function checkCommentTips({
  S,
  publisher,
  nodes,
  bodyOf,
  hash,
  now = Date.now(),
}: {
  S: string;
  publisher: string | null;
  nodes: Tqc1Node[];
  bodyOf: (node: Tqc1Node) => Tqc1Body | null | undefined;
  hash: HashFn | null;
  now?: number;
}): Promise<Map<string, CommentTip>> {
  if (!publisher) return new Map();
  knowPublisher(S, publisher);
  const claimed = nodes
    .filter(
      (node) =>
        node.tip && !node.deleted && lower(node.name) !== lower(publisher)
    )
    .sort((a, b) => a.created - b.created);
  type Checked = { tip: CommentTip; tx: PaymentTx | null };
  const checked = await mapPool(
    claimed,
    4,
    async (node): Promise<Checked | null> => {
      const token = node.tip!;
      const body = bodyOf(node);
      const base = {
        name: node.name,
        identifier: node.identifier,
        C: node.C,
        created: node.created,
        hasRecord: false,
      };
      const missingFor = now - node.created;
      if (body === undefined) {
        // Not here yet. Like a missing payment, only for a while: a body
        // that never comes can't keep a badge up for good.
        return missingFor < MISSING_PAYMENT_GIVE_UP_MS
          ? {
              tip: {
                ...base,
                signature: '',
                amount: Number(token.amountText),
                state: 'checking',
              },
              tx: null,
            }
          : null;
      }
      const bodyTip = readBodyTip(body);
      if (!bodyTip || !tipsAgree(token, bodyTip)) return null;
      const tip = { ...base, ...bodyTip };
      const [tx, sender, recipient] = await Promise.all([
        fetchPayment(bodyTip.signature),
        ownerAddress(node.name),
        ownerAddress(publisher),
      ]);
      if (!tx) {
        // Not in a block yet, or never made.
        return missingFor < MISSING_PAYMENT_GIVE_UP_MS
          ? { tip: { ...tip, state: 'checking' }, tx: null }
          : null;
      }
      if (!paymentMatches(tx, tip, sender, recipient)) return null;
      // Sent but not in a block yet: it may still fail, so not counted.
      return isConfirmed(tx)
        ? { tip: { ...tip, state: 'ok' }, tx }
        : { tip: { ...tip, state: 'checking' }, tx: null };
    }
  );
  // Within the thread a payment counts once, for its earliest comment.
  const seen = new Set<string>();
  const kept: Checked[] = [];
  for (const item of checked) {
    if (!item) continue;
    const { signature } = item.tip;
    if (signature && seen.has(signature)) continue;
    if (signature) seen.add(signature);
    kept.push(item);
  }
  // Across threads and SubWire's records, the earliest valid claim decides.
  const counted = await mapPool(kept, 4, async ({ tip, tx }) => {
    if (tip.state !== 'ok' || !tx) return true;
    const answer = await signatureSubject(tip.signature, tx, hash);
    tip.hasRecord = answer.recordThreads.has(S);
    return !answer.S || answer.S === S;
  });
  return new Map(
    kept
      .filter((_, index) => counted[index])
      .map(({ tip }) => [tip.identifier, tip])
  );
}

/** Whether any tip still waits on its payment or its body. */
export const tipsStillChecking = (tips: Map<string, CommentTip>) =>
  [...tips.values()].some((tip) => tip.state === 'checking');

/** Tests only. */
export function resetTqc1TipCaches() {
  publishers.clear();
  winners.clear();
}
