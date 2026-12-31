/**
 * What a Torq post link's card shows on a Rev: who wrote the post or reply,
 * its words, and a small copy of its first picture. Built on the loaders
 * Torq's own post cards use, and cached, so a card seen twice loads once.
 */
import { fetchPost, fileToBase64, type Post } from './postQdn';
import { appLinksAsNames } from './appMentions';
import { findQdnImageEmbeds, type QdnImageEmbed } from './qdnImageEmbeds';
import {
  gifsFromPostSources,
  libraryGifResourceUrl,
  type PostLibraryGif,
} from './libraryGifs';
import { attachmentsFromPostSources } from './qdnAttachments';
import { postImageDisplayUrls } from './postImageUrl';
import {
  parseTorqPostLink,
  visiblePostText,
  visibleRichPostText,
  type HiddenCompatLinkOptions,
} from './quitterCompat';
import { readQdnJson } from './qtubeLinks';
import { readReplyLocation } from './replyAncestry';
import { encodeCanvas, loadImage } from './revMedia';
import {
  REV_POST_IMAGE_MAX_BYTES,
  REV_POST_TEXT_CHARS,
  cleanRevText,
  isRevMentionName,
  isRevPostImage,
  isRevPostTime,
  type RevPostSnapshot,
} from './revLayers';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

interface PostLinkParts {
  name: string;
  identifier: string;
  focusId?: string;
}

/** The reply a link focuses, if it names one besides the post itself. */
export function revPostReplyId(link: PostLinkParts): string | undefined {
  return link.focusId && link.focusId !== link.identifier
    ? link.focusId
    : undefined;
}

/** Where Torq shows a post link: the post, with its reply in focus. */
export function revPostPath(link: PostLinkParts): string {
  const path = `/post/${encodeURIComponent(link.name)}/${encodeURIComponent(link.identifier)}`;
  const reply = revPostReplyId(link);
  return reply ? `${path}/reply/${encodeURIComponent(reply)}` : path;
}

/** Text cut to `max` characters on a word, with an ellipsis. */
export function clipPostText(text: string, max = REV_POST_TEXT_CHARS): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max - 1).join('');
  const space = cut.search(/\s\S*$/);
  // Kept whole when it ends on a word, and a long word is cut where it is
  // rather than lose most of the text.
  const kept =
    /\s/.test(chars[max - 1]) || space <= cut.length * 0.6
      ? cut
      : cut.slice(0, space);
  return `${kept.trimEnd()}…`;
}

/** The words a post card shows: what Torq shows of the post, as plain text. */
function postText(
  post: Post,
  embeds: QdnImageEmbed[],
  gifCount: number
): string {
  const options: HiddenCompatLinkOptions = {
    hasEmbeddedAttachment:
      attachmentsFromPostSources({
        attachments: post.attachments,
        text: post.text,
        richText: post.richText,
      }).length > 0,
    hasEmbeddedGif: gifCount > 0,
    hasEmbeddedImage: embeds.length > 0,
    hasEmbeddedVideo: Boolean(post.videos?.length),
    plainLinks: post.plainLinks,
  };
  const rich = [post.richText, post.richTextAfter]
    .filter((html): html is string => typeof html === 'string' && !!html)
    .map((html) => visibleRichPostText(appLinksAsNames(html), options))
    .join('\n')
    .trim();
  return (rich || visiblePostText(appLinksAsNames(post.text || ''), options))
    .replace(/qortal:\/\/use-embed\/ATTACHMENT\?\S*/gi, '')
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A posted video's poster, from its Q-Tube style metadata document. */
async function videoPoster(post: Post): Promise<string | undefined> {
  const video = post.videos?.[0];
  if (!video?.name || !video.identifier) return undefined;
  try {
    const metadata = readQdnJson(
      await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name: video.name,
        service: video.service || 'DOCUMENT',
        identifier: video.identifier,
      })
    );
    const poster = metadata?.videoImage;
    return typeof poster === 'string' && poster.startsWith('data:image/')
      ? poster
      : undefined;
  } catch {
    return undefined;
  }
}

/** Smaller and softer in turn, until the picture fits the size cap. */
const THUMBNAIL_STEPS = [
  { side: 480, quality: 0.7 },
  { side: 400, quality: 0.6 },
  { side: 320, quality: 0.5 },
  { side: 240, quality: 0.4 },
];
const IMAGE_WAIT_MS = 15_000;
/** Pictures tried before the card goes without one. */
const PICTURE_TRIES = 3;

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** A small WebP (or JPEG) copy of a picture as a data URL, or undefined. */
export async function makePostThumbnail(
  src: string
): Promise<string | undefined> {
  try {
    const image = await within(loadImage(src), IMAGE_WAIT_MS);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) return undefined;
    for (const step of THUMBNAIL_STEPS) {
      const scale = Math.min(1, step.side / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return undefined;
      // A see-through picture sits on white, as a JPEG would show it.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await encodeCanvas(canvas, step.quality);
      if (blob.size > REV_POST_IMAGE_MAX_BYTES) continue;
      const url = `data:${blob.type};base64,${await fileToBase64(blob)}`;
      if (isRevPostImage(url)) return url;
    }
  } catch {
    // A picture from another site can't be copied; the card goes without.
  }
  return undefined;
}

/** The first picture the post's card shows, made small. */
async function firstThumbnail(
  post: Post,
  embeds: QdnImageEmbed[],
  gifs: PostLibraryGif[]
): Promise<string | undefined> {
  const pictures = [
    ...postImageDisplayUrls([...(post.images || []), ...embeds]),
    ...gifs.map((gif) => libraryGifResourceUrl(gif)),
  ];
  for (const src of pictures.slice(0, PICTURE_TRIES)) {
    const thumbnail = await makePostThumbnail(src);
    if (thumbnail) return thumbnail;
  }
  const poster = await videoPoster(post);
  return poster ? makePostThumbnail(poster) : undefined;
}

/**
 * Who published a reply, found by its identifier alone (a reply link names
 * the post it answers, not the reply's author). Should someone copy the
 * identifier later, the first to publish it is the reply.
 */
async function findReplyAuthor(identifier: string): Promise<string | null> {
  const rows = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service: 'DOCUMENT',
    identifier,
    prefix: true,
    limit: 10,
  });
  let first: { name: string; created: number } | null = null;
  for (const row of Array.isArray(rows) ? rows : []) {
    const item = (row || {}) as Record<string, unknown>;
    const name = item.name;
    if (item.identifier !== identifier) continue;
    if (typeof name !== 'string' || !name) continue;
    const created = typeof item.created === 'number' ? item.created : Infinity;
    if (!first || created < first.created) first = { name, created };
  }
  return first?.name ?? null;
}

async function build(url: string): Promise<RevPostSnapshot | null> {
  const link = parseTorqPostLink(url);
  if (!link) return null;
  try {
    const replyId = revPostReplyId(link);
    const name = replyId ? await findReplyAuthor(replyId) : link.name;
    if (!isRevMentionName(name)) return null;
    const post = await fetchPost(name, replyId ?? link.identifier);
    if (!post) return null;
    const reply = Boolean(replyId) || readReplyLocation(post) !== null;
    // Only a time the snapshot check keeps, so the card never shows NaN.
    const at = isRevPostTime(post.timestamp)
      ? Math.round(post.timestamp)
      : undefined;
    const base = {
      name,
      ...(at !== undefined && { at }),
      ...(reply && { reply }),
    };
    // A subscribers-only post's words and pictures stay with its subscribers.
    if (post.encryptedContent) return { ...base, text: '', locked: true };
    const embeds = findQdnImageEmbeds(post.text || '');
    const gifs = gifsFromPostSources({ gifs: post.gifs, text: post.text });
    const text = clipPostText(
      cleanRevText(postText(post, embeds, gifs.length))
    );
    const image = await firstThumbnail(post, embeds, gifs);
    return { ...base, text, ...(image && { image }) };
  } catch {
    return null;
  }
}

const cache = new Map<string, Promise<RevPostSnapshot | null>>();
const ready = new Map<string, RevPostSnapshot>();

/** A Torq post link's card, or null when the post can't be found. */
export function loadRevPostCard(url: string): Promise<RevPostSnapshot | null> {
  const cached = cache.get(url);
  if (cached) return cached;
  const work = build(url);
  cache.set(url, work);
  void work.then((post) => {
    if (post) ready.set(url, post);
    // A post not on this node yet may be found later, so a miss isn't kept.
    else if (cache.get(url) === work) cache.delete(url);
  });
  return work;
}

/** The card already loaded for a link, so it draws without a wait. */
export function peekRevPostCard(url: string): RevPostSnapshot | null {
  return ready.get(url) ?? null;
}

/** Tests. */
export function resetRevPostCards() {
  cache.clear();
  ready.clear();
}
