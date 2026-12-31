/**
 * Posts stored on the chain.
 *
 * Qortal Core keeps a QDN resource made of one file of 239 bytes or less
 * inside its transaction, so every node has it at once. Anything longer is a
 * QDN file. A post of words alone that is stored on the chain shows them a
 * quarter larger, in the composer while it fits and in the feed: a nudge
 * towards short posts. The size is the bytes Torq publishes, not a count of
 * characters: an emoji takes 4 bytes, and many alphabets 2 or 3 a letter.
 */
import { publishedPlainLinks } from './plainQortalLinks';
import { resolveCompatPublishedRichText } from './quitterCompat';
// One definition for posts and Torq Standard comments: the largest file Core
// keeps inside the transaction (239 bytes), and the size a search lists for
// it (256: Core's AES adds an IV and pads to whole blocks).
import { ON_CHAIN_MAX_BYTES, ON_CHAIN_MAX_LISTED_SIZE } from './tqc1';

export { ON_CHAIN_MAX_BYTES, ON_CHAIN_MAX_LISTED_SIZE };

/** Words stored on the chain show this much larger: about a quarter. */
export const ON_CHAIN_TEXT_SCALE = 1.25;

/** Stands in for the Date.now() a post goes out with: 13 digits too. */
const SENT_AT = 1_765_000_000_000;

const encoder = new TextEncoder();

/** The bytes `value` takes as UTF-8, as the published file has it. */
export function utf8ByteLength(value: string): number {
  return encoder.encode(value).length;
}

function jsonFitsOnChain(value: unknown): boolean {
  const json = JSON.stringify(value);
  if (typeof json !== 'string') return false;
  // Every UTF-16 unit takes at least a byte, so a long one needs no encoding.
  return (
    json.length <= ON_CHAIN_MAX_BYTES &&
    utf8ByteLength(json) <= ON_CHAIN_MAX_BYTES
  );
}

/** The post a reply answers. The reply's body names it as its `location`. */
export type ReplyTarget = { name: string; identifier: string };

export type TextPostInput = {
  /** The words as the composer hands them to publishPost or publishReply. */
  text: string;
  richText?: string;
  richTextAfter?: string;
  plainLinks?: string[];
  layout?: string[];
  /** The name it is published under. */
  name: string;
  /** For a reply: the post it answers. */
  replyTo?: ReplyTarget;
  /** When it went out. A 13-digit stand-in when left out. */
  timestamp?: number;
};

/**
 * The words as publishPost and publishReply store them.
 * applyQuitterCompatText takes the post's own link out of them, which a
 * post without media never has, and removeUrlFromText tidies what is left:
 * this is that tidying.
 */
export function publishedPostText(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Whether words this long could still fit, whatever else the post holds. A
 * cheap look before reading the composer's formatting.
 */
export function textMayFitOnChain(text: string): boolean {
  return publishedPostText(text).length <= ON_CHAIN_MAX_BYTES;
}

/**
 * The body publishPost builds for a public post with no photos, videos,
 * GIFs, files, poll or Revs, or publishReply builds for such a reply, given
 * `replyTo`: their "Standard public post" and "Public reply" objects, in the
 * same order. The tests publish through both and compare the bytes.
 */
export function textPostBody(post: TextPostInput): Record<string, unknown> {
  const text = publishedPostText(post.text);
  const hidden = { postName: post.name, plainLinks: post.plainLinks };
  const richText = resolveCompatPublishedRichText(post.richText, hidden);
  const richTextAfter = resolveCompatPublishedRichText(
    post.richTextAfter,
    hidden
  );
  const plainLinks = publishedPlainLinks(post.plainLinks, text);
  return {
    text,
    timestamp: post.timestamp ?? SENT_AT,
    name: post.name,
    ...(richText && { richText }),
    ...(richTextAfter && { richTextAfter }),
    ...(plainLinks && { plainLinks }),
    ...(post.layout?.length ? { layout: post.layout } : {}),
    ...(post.replyTo && {
      location: {
        name: post.replyTo.name,
        identifier: post.replyTo.identifier,
        service: 'DOCUMENT',
      },
    }),
  };
}

/** The bytes of the file a post of words alone is published as. */
export function postBodyBytes(post: TextPostInput): number {
  return utf8ByteLength(JSON.stringify(textPostBody(post)));
}

/** Whether a post of words alone would be stored on the chain. */
export function postBodyFitsOnChain(post: TextPostInput): boolean {
  if (!textMayFitOnChain(post.text)) return false;
  return jsonFitsOnChain(textPostBody(post));
}

/** A post as the feed holds it: see PostData. */
export type ListedPost = {
  data?: unknown;
  qortalMetadata?: { size?: unknown } | null;
  /** Set when the card shows a repost with its original's words. */
  reposterName?: string;
};

/** The body as it was published, without what the card added to it. */
function publishedBody(post: ListedPost): object | null {
  const data = post.data;
  if (!data || typeof data !== 'object') return null;
  const body = data as Record<string, unknown>;
  // Every post body has these. One without them stands in for a body still
  // loading, such as a reply's one-line preview, and is shorter than it.
  if (
    typeof body.text !== 'string' ||
    typeof body.timestamp !== 'number' ||
    typeof body.name !== 'string'
  ) {
    return null;
  }
  // A repost shows its original's body with the repost's link added.
  if (!post.reposterName || !('repostMetadata' in body)) return body;
  const { repostMetadata: _repost, ...original } = body;
  return original;
}

/**
 * Whether a post in the feed is stored on the chain. Its search row's size
 * says so (256 or less), and so must its body as it is shown: the row keeps
 * the size from before an edit until it is searched again. A post with no
 * size (just published, or read by its name) has only its body to go on.
 */
export function postStoredOnChain(post: ListedPost): boolean {
  const body = publishedBody(post);
  if (!body) return false;
  const size = post.qortalMetadata?.size;
  if (typeof size === 'number' && size > ON_CHAIN_MAX_LISTED_SIZE) {
    return false;
  }
  return jsonFitsOnChain(body);
}

/** A CSS font size a quarter larger than `size`, for words on the chain. */
export function onChainFontSize(size: string | number | undefined): string {
  return typeof size === 'number'
    ? `${size * ON_CHAIN_TEXT_SCALE}px`
    : `calc(${size || '1rem'} * ${ON_CHAIN_TEXT_SCALE})`;
}
