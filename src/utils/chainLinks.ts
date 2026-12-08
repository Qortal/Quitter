/**
 * Links to things on the Qortal chain: a transaction by its signature, a
 * cross-chain trade by its AT address, or a block by its height or
 * signature. In Torq they show as live cards. Any other Qortal app opens
 * them in Torq, on that thing's page.
 */

/** Not imported from quitterCompat, which imports this file's readers. */
const TORQ = 'Torq';

const BASE58 = '1-9A-HJ-NP-Za-km-z';
/** A 64-byte signature in base58 is 86 to 88 characters. */
const SIGNATURE_RE = new RegExp(`^[${BASE58}]{80,90}$`);
/** An AT's address: `A`, then 33 more (25 bytes in base58). */
const AT_ADDRESS_RE = new RegExp(`^A[${BASE58}]{32,33}$`);
/** A block's 128-byte signature in base58 is about 175 characters. */
const BLOCK_SIGNATURE_RE = new RegExp(`^[${BASE58}]{165,180}$`);
const BLOCK_HEIGHT_RE = /^[1-9]\d{0,9}$/;

const LINK_RE =
  /^qortal:\/\/APP\/([^/\s?#]+)\/(tx|trade|block)\/([^/\s?#]+)\/?$/i;
const LINK_FIND_RE =
  /qortal:\/\/APP\/[^/\s?#]+\/(?:tx|trade|block)\/[^\s<>"']+/gi;

export type ChainLink =
  | { kind: 'tx'; url: string; signature: string }
  | { kind: 'trade'; url: string; atAddress: string }
  /** `ref` is the block's height or its signature. */
  | { kind: 'block'; url: string; ref: string };

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function isTransactionSignature(value: string): boolean {
  return SIGNATURE_RE.test(value);
}

export function isAtAddress(value: string): boolean {
  return AT_ADDRESS_RE.test(value);
}

export function isBlockSignature(value: string): boolean {
  return BLOCK_SIGNATURE_RE.test(value);
}

function isBlockRef(value: string): boolean {
  return BLOCK_HEIGHT_RE.test(value) || isBlockSignature(value);
}

export function buildBlockLink(ref: string | number): string {
  return `qortal://APP/${TORQ}/block/${ref}`;
}

export function buildTransactionLink(signature: string): string {
  return `qortal://APP/${TORQ}/tx/${signature}`;
}

export function buildTradeLink(atAddress: string): string {
  return `qortal://APP/${TORQ}/trade/${atAddress}`;
}

export function parseChainLink(
  input: string | null | undefined
): ChainLink | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  const match = url.match(LINK_RE);
  if (!match || match[1].toLowerCase() !== TORQ.toLowerCase()) return null;
  const value = match[3];
  switch (match[2].toLowerCase()) {
    case 'tx':
      return isTransactionSignature(value)
        ? { kind: 'tx', url, signature: value }
        : null;
    case 'trade':
      return isAtAddress(value)
        ? { kind: 'trade', url, atAddress: value }
        : null;
    default:
      return isBlockRef(value) ? { kind: 'block', url, ref: value } : null;
  }
}

export function isChainLink(url: string): boolean {
  return parseChainLink(url) !== null;
}

/** Every chain link in the text, each once, in the order they appear. */
export function findChainLinks(text: string): ChainLink[] {
  const found: ChainLink[] = [];
  const seen = new Set<string>();
  const source = String(text || '');
  // The match runs to the next space, so a longer link is never read as
  // the shorter one it starts with.
  for (const match of source.matchAll(LINK_FIND_RE)) {
    const link = parseChainLink(match[0]);
    if (!link) continue;
    const key = chainLinkPath(link);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(link);
  }
  return found;
}

/**
 * A signature, an AT address or a block signature pasted on its own
 * becomes its link, so it shows as a card, and Quitter readers get a link
 * they can open.
 */
export function chainLinkForPaste(text: string): string | null {
  const value = String(text || '').trim();
  if (isTransactionSignature(value)) return buildTransactionLink(value);
  if (isAtAddress(value)) return buildTradeLink(value);
  if (isBlockSignature(value)) return buildBlockLink(value);
  return null;
}

/** Torq's own page for the link. */
export function chainLinkPath(link: ChainLink): string {
  switch (link.kind) {
    case 'tx':
      return `/tx/${link.signature}`;
    case 'trade':
      return `/trade/${link.atAddress}`;
    default:
      return `/block/${link.ref}`;
  }
}

/** The chain link a Torq page shows, from `/tx/…`, `/trade/…` or `/block/…`. */
export function chainLinkFromPath(pathname: string): ChainLink | null {
  const match = String(pathname || '').match(
    /^\/(tx|trade|block)\/([^/?#]+)\/?$/i
  );
  if (!match) return null;
  return parseChainLink(
    `qortal://APP/${TORQ}/${match[1].toLowerCase()}/${match[2]}`
  );
}
