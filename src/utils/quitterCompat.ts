import { isValidPoll, type PostPoll } from './polls';
import { isGroupJoinLink } from './qortalGroupLinks';
import { isChainLink } from './chainLinks';
import {
  findQTubeLinks,
  isQTubeChannelLink,
  parseQTubeLink,
  removeUrlFromText,
  decodeLinkPart,
} from './qtubeLinks';
import { findSubscreenLinks } from './subscreenLinks';
import { isSubwireArticleLink } from './subwireLinks';
import { isQortalAppOrWebsiteLink } from './qortalAppLinks';
import { isPlainQortalLink } from './plainQortalLinks';
import { findLibraryGifEmbeds, isLibraryGifEmbedUrl } from './libraryGifs';
import { findQdnImageEmbeds, isQdnImageEmbedUrl } from './qdnImageEmbeds';
import {
  findAttachmentRefsInText,
  isAttachmentEmbedMarker,
  isAttachmentEmbedUrl,
  isQdnAttachmentLink,
  isQshareShareLink,
} from './qdnAttachments';
import {
  resolvePublishedRichText,
  richTextToPlainText,
  stripHiddenUrlsFromRichText,
} from './postRichText';

export const TORQ_APP_NAME = 'Torq';

export interface TorqPostLink {
  url: string;
  name: string;
  identifier: string;
  focusId?: string;
}

const TORQ_POST_RE =
  /^qortal:\/\/APP\/(?:Torq|Quitter)\/post\/([^/\s?#]+)\/([^/\s?#]+)/i;
const TORQ_POST_FIND_RE =
  /qortal:\/\/APP\/(?:Torq|Quitter)\/post\/[^\s<>"']+/gi;

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function buildTorqPostLink(name: string, identifier: string): string {
  return `qortal://APP/${TORQ_APP_NAME}/post/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

export function parseTorqPostLink(
  url: string
): { name: string; identifier: string; focusId?: string } | null {
  const trimmed = stripTrailingPunctuation(url.trim());
  const match = trimmed.match(TORQ_POST_RE);
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !identifier) return null;
  const replyPath = trimmed.match(/\/reply\/([^/\s?#]+)/i);
  const hash = trimmed.match(/#([^/\s?#]+)$/);
  const focusId = decodeLinkPart(replyPath?.[1] || hash?.[1] || '').trim();
  return focusId ? { name, identifier, focusId } : { name, identifier };
}

export function findTorqPostLinks(text: string): TorqPostLink[] {
  const seen = new Set<string>();
  const found: TorqPostLink[] = [];
  const matches = String(text || '').match(TORQ_POST_FIND_RE) || [];
  for (const raw of matches) {
    const url = stripTrailingPunctuation(raw);
    const parsed = parseTorqPostLink(url);
    if (!parsed) continue;
    const key = `${parsed.name}:${parsed.identifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ url, ...parsed });
  }
  return found;
}

export function extraTextWithoutPostLinks(text: string): string {
  let next = text;
  for (const { url } of findTorqPostLinks(next)) {
    next = removeUrlFromText(next, url);
  }
  return next.trim();
}

export function shouldPublishAsRepost({
  isReply,
  isEdit,
  quotedPost,
  text,
  hasMedia,
  hasPoll,
  plainLinks,
}: {
  isReply?: boolean;
  isEdit?: boolean;
  quotedPost?: { name: string; identifier: string } | null;
  text: string;
  hasMedia?: boolean;
  hasPoll?: boolean;
  plainLinks?: string[];
}): boolean {
  if (isReply || isEdit || hasMedia || hasPoll) return false;
  const quoteLinks = findTorqPostLinks(text).filter(
    (link) => !isPlainQortalLink(link.url, plainLinks)
  );
  if (!quotedPost && quoteLinks.length === 0) return false;
  let remainder = text;
  for (const link of quoteLinks) {
    remainder = removeUrlFromText(remainder, link.url);
  }
  return remainder.trim().length === 0;
}

export function isTorqPostLinkFor(
  url: string,
  name: string,
  identifier: string
): boolean {
  const parsed = parseTorqPostLink(url);
  return Boolean(
    parsed && parsed.name === name && parsed.identifier === identifier
  );
}

/**
 * A link a post shows as its attached video: a Q-Tube video. Subscreen
 * titles were attached as videos too up to Torq 2.0.1; they are cards now, and
 * an older post's one comes back through `videoLinks` below.
 */
export function isEmbeddableVideoLink(url: string): boolean {
  return parseQTubeLink(url) !== null;
}

/** Whether a link is one of `links`, as written or with its trailing punctuation off. */
function isOneOf(url: string, links: string[] | undefined): boolean {
  if (!links?.length) return false;
  const bare = stripTrailingPunctuation(url);
  return links.some((link) => link === url || link === bare);
}

export function appendLinkIfMissing(text: string, url: string): string {
  const link = url.trim();
  if (!link) return text;
  if (text.includes(link)) return text;
  const trimmed = text.replace(/\s+$/, '');
  return trimmed ? `${trimmed}\n\n${link}` : link;
}

/**
 * Quitter's media grid shows two rows of two and clips the rest, so a fifth
 * picture is never on screen there.
 */
export const QUITTER_VISIBLE_IMAGES = 4;

export type TorqOnlyContent = {
  poll?: PostPoll | null;
  imageCount?: number;
  gifCount?: number;
  attachmentCount?: number;
};

/**
 * Quitter drops `qortal://use-embed/...` links (GIFs, files, audio) from the
 * text, ignores polls, and clips large photo sets. Posts with any of those
 * carry their own Torq link so Quitter readers can open the full post.
 */
export function needsTorqPostLink({
  poll,
  imageCount = 0,
  gifCount = 0,
  attachmentCount = 0,
}: TorqOnlyContent): boolean {
  return (
    isValidPoll(poll) ||
    gifCount > 0 ||
    attachmentCount > 0 ||
    imageCount > QUITTER_VISIBLE_IMAGES
  );
}

export function applyQuitterCompatText({
  text,
  name,
  identifier,
  sourceUrls = [],
  ...content
}: {
  text: string;
  name: string;
  identifier: string;
  sourceUrls?: string[];
} & TorqOnlyContent): string {
  const postLink = buildTorqPostLink(name, identifier);
  let next = needsTorqPostLink(content)
    ? appendLinkIfMissing(text, postLink)
    : removeUrlFromText(text, postLink);

  for (const url of sourceUrls) {
    next = appendLinkIfMissing(next, url);
  }

  return next;
}

export function collectEmbedSourceUrls(
  media?: Array<{ sourceUrl?: string } | null | undefined>
): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const item of media || []) {
    const url = item?.sourceUrl?.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

const EDITOR_HIDDEN_LINK_OPTIONS: HiddenCompatLinkOptions = {
  hasPoll: true,
  hasEmbeddedVideo: true,
  hasEmbeddedGif: true,
  hasEmbeddedImage: true,
  hasEmbeddedAttachment: true,
  keepCardEmbeds: true,
};

export function stripQuitterCompatLinks(
  text: string,
  options: {
    name?: string;
    identifier?: string;
    plainLinks?: string[];
    /** Links the post's attached videos came from. See HiddenCompatLinkOptions. */
    videoLinks?: string[];
  } = {}
): string {
  let next = text;
  if (options.name && options.identifier) {
    next = removeUrlFromText(
      next,
      buildTorqPostLink(options.name, options.identifier)
    );
  }
  for (const { url } of [
    ...findQTubeLinks(next),
    // A Subscreen title is a card, unless an older post attached it as video.
    ...findSubscreenLinks(next).filter((item) =>
      isOneOf(item.url, options.videoLinks)
    ),
    ...findLibraryGifEmbeds(next),
    ...findQdnImageEmbeds(next).map((embed) => ({ url: embed.link })),
    ...findAttachmentRefsInText(next),
  ]) {
    // A link the author kept as text stays text, as the rich copy keeps it.
    if (isPlainQortalLink(url, options.plainLinks)) continue;
    next = removeUrlFromText(next, url);
  }
  return visiblePostText(next, {
    ...EDITOR_HIDDEN_LINK_OPTIONS,
    postName: options.name,
    postIdentifier: options.identifier,
    plainLinks: options.plainLinks,
    videoLinks: options.videoLinks,
  });
}

/** Visible copy from published HTML, excluding embed URLs shown as cards. */
export function visibleRichPostText(
  html: string,
  options: HiddenCompatLinkOptions = {}
): string {
  const stripped = stripHiddenUrlsFromRichText(html, (url) =>
    shouldHideQuitterCompatLink(url, options)
  );
  return visiblePostText(richTextToPlainText(stripped), options);
}

/** Drop hidden embed URLs from editor HTML when opening a post to edit. */
export function stripQuitterCompatRichText(
  html?: string | null,
  options: {
    name?: string;
    identifier?: string;
    plainLinks?: string[];
    videoLinks?: string[];
  } = {}
): string | undefined {
  if (!html) return undefined;
  const stripped = stripHiddenUrlsFromRichText(html, (url) =>
    shouldHideQuitterCompatLink(url, {
      ...EDITOR_HIDDEN_LINK_OPTIONS,
      postName: options.name,
      postIdentifier: options.identifier,
      plainLinks: options.plainLinks,
      videoLinks: options.videoLinks,
    })
  );
  return stripped || undefined;
}

/** Persist only user-facing formatting; keep machine embed URLs on `text`. */
export function resolveCompatPublishedRichText(
  html: string | undefined,
  options: HiddenCompatLinkOptions = {}
): string | undefined {
  const resolved = resolvePublishedRichText(html);
  if (!resolved) return undefined;
  return resolvePublishedRichText(
    stripHiddenUrlsFromRichText(resolved, (url) =>
      shouldHideQuitterCompatLink(url, options)
    )
  );
}

export function findVideoSourceUrl(
  text: string,
  video: { name: string; identifier: string }
): string | undefined {
  const found = [
    ...findQTubeLinks(text).map((item) => ({
      url: item.url,
      name: item.ref.name,
      identifier: item.ref.identifier,
    })),
    ...findSubscreenLinks(text).map((item) => ({
      url: item.url,
      name: item.ref.name,
      identifier: item.ref.identifier,
    })),
  ];

  const videoId = video.identifier.replace(/_metadata$/, '');
  const match = found.find((item) => {
    const itemId = item.identifier.replace(/_metadata$/, '');
    return item.name === video.name && itemId === videoId;
  });
  return match?.url;
}

export type HiddenCompatLinkOptions = {
  postName?: string;
  postIdentifier?: string;
  hasPoll?: boolean;
  hasEmbeddedVideo?: boolean;
  hasEmbeddedGif?: boolean;
  /** QDN pictures linked in the text, such as Q-MEME memes, shown as photos. */
  hasEmbeddedImage?: boolean;
  hasEmbeddedAttachment?: boolean;
  /** Photos stored on the post; past Quitter's grid they earn a Torq link. */
  imageCount?: number;
  plainLinks?: string[];
  /**
   * Keep Q-App, website, group, and article links. The editor turns them
   * back into cards; they live only in the text, so hiding them there
   * dropped them from the post on save.
   */
  keepCardEmbeds?: boolean;
  /**
   * Links the post's attached videos came from, such as a Subscreen title an
   * older post attached as its video. They show with the video, never as
   * cards of their own.
   */
  videoLinks?: string[];
};

const POST_URL_RE = /https?:\/\/[^\s<>"']+|qortal:\/\/[^\s<>"']+/gi;

export function shouldHideQuitterCompatLink(
  url: string,
  options: HiddenCompatLinkOptions = {}
): boolean {
  if (isPlainQortalLink(url, options.plainLinks)) return false;
  if (options.keepCardEmbeds && isCardEmbedUrl(url, options)) return false;
  // Shown as a Q-Share card, or as the post's attached files.
  if (isQshareShareLink(url)) return true;
  if (
    isGroupJoinLink(url) ||
    isChainLink(url) ||
    isSubwireArticleLink(url) ||
    isQTubeChannelLink(url) ||
    // Q-Tube's and Subscreen's titles, playlists and people among them.
    isQortalAppOrWebsiteLink(url)
  ) {
    return true;
  }
  if (options.hasEmbeddedGif && isLibraryGifEmbedUrl(url)) {
    return true;
  }
  if (options.hasEmbeddedImage && isQdnImageEmbedUrl(url)) {
    return true;
  }
  if (isAttachmentEmbedUrl(url)) {
    return true;
  }
  if (options.hasEmbeddedAttachment && isAttachmentEmbedMarker(url)) {
    return true;
  }
  if (options.hasEmbeddedAttachment && isQdnAttachmentLink(url)) {
    return true;
  }
  if (options.hasEmbeddedVideo && isEmbeddableVideoLink(url)) {
    return true;
  }
  if (isOneOf(url, options.videoLinks)) {
    return true;
  }
  if (parseTorqPostLink(url)) {
    if (
      options.postName &&
      options.postIdentifier &&
      isTorqPostLinkFor(url, options.postName, options.postIdentifier)
    ) {
      // The post's own link is only for Quitter readers.
      return (
        Boolean(options.hasPoll) ||
        Boolean(options.hasEmbeddedGif) ||
        Boolean(options.hasEmbeddedAttachment) ||
        (options.imageCount ?? 0) > QUITTER_VISIBLE_IMAGES
      );
    }
    return true;
  }
  return false;
}

function isCardEmbedUrl(
  url: string,
  options: HiddenCompatLinkOptions = {}
): boolean {
  if (isPlainQortalLink(url, options.plainLinks)) return false;
  if (isEmbeddableVideoLink(url)) return false;
  if (isOneOf(url, options.videoLinks)) return false;
  return (
    isGroupJoinLink(url) ||
    isChainLink(url) ||
    isSubwireArticleLink(url) ||
    isQTubeChannelLink(url) ||
    isQortalAppOrWebsiteLink(url)
  );
}

/** Split copy that sits above a link card from copy that sits under it. */
export function splitAroundCardEmbeds(
  text: string,
  options: HiddenCompatLinkOptions = {}
): { before: string; after: string; urls: string[] } {
  const source = String(text || '');
  const urls: string[] = [];
  let cut = -1;
  let cutLength = 0;
  const re = /qortal:\/\/[^\s<>"']+/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const raw = match[0];
    const url = stripTrailingPunctuation(raw);
    if (!isCardEmbedUrl(url, options)) continue;
    if (!urls.includes(url)) urls.push(url);
    if (cut < 0) {
      cut = match.index;
      cutLength = raw.length;
    }
  }
  if (cut < 0) return { before: source.trim(), after: '', urls };
  const strip = (value: string) =>
    urls.reduce((next, url) => removeUrlFromText(next, url), value).trim();
  return {
    before: strip(source.slice(0, cut)),
    after: strip(source.slice(cut + cutLength)),
    urls,
  };
}

export function cardEmbedTextParts(
  text: string,
  options: HiddenCompatLinkOptions = {}
): { before: string; after: string } {
  const split = splitAroundCardEmbeds(text, options);
  if (!split.urls.length) {
    return { before: visiblePostText(text, options), after: '' };
  }
  return {
    before: visiblePostText(split.before, options),
    after: visiblePostText(split.after, options),
  };
}

/**
 * Cuts text at the first appearance of each link `isCard` picks, whole links
 * only: one link can be the start of another. A repeat of a link just goes.
 */
function cutAtCardLinks(
  text: string,
  isCard: (url: string) => boolean
): { before: string; under: string[]; urls: string[] } {
  const source = String(text || '');
  const parts: string[] = [''];
  const urls: string[] = [];
  let from = 0;
  for (const match of source.matchAll(/qortal:\/\/[^\s<>"']+/gi)) {
    const url = stripTrailingPunctuation(match[0]);
    if (!isCard(url)) continue;
    parts[parts.length - 1] += source.slice(from, match.index);
    from = match.index + match[0].length;
    if (urls.includes(url)) continue;
    urls.push(url);
    parts.push('');
  }
  parts[parts.length - 1] += source.slice(from);
  const [before, ...under] = parts;
  return { before, under, urls };
}

function tidyCardText(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Text being written, by where it sits among its link cards: above them,
 * between each pair, and under the last.
 */
export function splitBetweenCardEmbeds(
  text: string,
  options: HiddenCompatLinkOptions = {}
): { before: string; between: string[]; after: string; urls: string[] } {
  const { before, under, urls } = cutAtCardLinks(text, (url) =>
    isCardEmbedUrl(url, options)
  );
  const tidy = under.map(tidyCardText);
  return {
    before: tidyCardText(before),
    between: tidy.slice(0, -1),
    after: tidy[tidy.length - 1] ?? '',
    urls,
  };
}

/** A post's visible text above its cards, and under each one of them. */
export function textAroundCards(
  text: string,
  cards: string[],
  options: HiddenCompatLinkOptions = {}
): { before: string; under: string[] } {
  const { before, under } = cutAtCardLinks(text, (url) => cards.includes(url));
  return {
    before: visiblePostText(before, options),
    under: under.map((part) => visiblePostText(part, options)),
  };
}

/**
 * Publish lead text, then each card link with the text written under it. The
 * text carries the order, so every reader gets the same one.
 */
export function composeAroundCardEmbeds(
  before: string,
  embeds: string[],
  after: string,
  between: string[] = []
): string {
  const lead = before.trim();
  const trail = after.trim();
  const haystack = [lead, ...between, trail].join('\n');
  const parts = [lead];
  embeds.forEach((url, index) => {
    if (url && !haystack.includes(url)) parts.push(url);
    if (index < embeds.length - 1) parts.push((between[index] || '').trim());
  });
  parts.push(trail);
  return parts.filter((part) => part.length > 0).join('\n\n');
}

/** Visible post copy, excluding embed URLs that are rendered as cards/players. */
export function visiblePostText(
  text: string,
  options: HiddenCompatLinkOptions = {}
): string {
  const next = String(text || '').replace(POST_URL_RE, (raw) => {
    const url = stripTrailingPunctuation(raw);
    return shouldHideQuitterCompatLink(url, options) ? '' : raw;
  });
  return next
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
