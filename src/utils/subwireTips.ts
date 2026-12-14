/**
 * SubWire's tip records, read side. When a reader tips an article's author
 * in SubWire, SubWire publishes a DOCUMENT under the tipper's name:
 *   identifier  h('tip') + h(article identifier) + 8 random [A-Za-z0-9]
 *   title       tip
 *   description ~sig{signature}~,~p{article}~,~to{author}~,~a{amount}~
 *   data64      JSON {signature, article, author, amount, timestamp}
 * where h hashes with SubWire's salt (SUBWIRE_PUBLIC_SALT). Torq reads them
 * so a payment that SubWire already counts for one article can't show as a
 * tip on another. No qapp-core here: the caller builds the hash.
 */
import type { HashFn } from './superLikes';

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
