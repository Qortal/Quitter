import { isValidPoll, type PostPoll } from './polls';
import { isGroupJoinLink } from './qortalGroupLinks';
import {
  findQTubeLinks,
  parseQTubeLink,
  removeUrlFromText,
  decodeLinkPart,
} from './qtubeLinks';
import { findSubscreenLinks, parseSubscreenLink } from './subscreenLinks';
import { isSubwireArticleLink } from './subwireLinks';
import { isQortalAppOrWebsiteLink } from './qortalAppLinks';
import { findLibraryGifEmbeds, isLibraryGifEmbedUrl } from './libraryGifs';

export const TORQ_APP_NAME = 'Torq';

export interface TorqPostLink {
  url: string;
  name: string;
  identifier: string;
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
): { name: string; identifier: string } | null {
  const match = stripTrailingPunctuation(url.trim()).match(TORQ_POST_RE);
  if (!match) return null;
  const name = decodeLinkPart(match[1]).trim();
  const identifier = decodeLinkPart(match[2]).trim();
  if (!name || !identifier) return null;
  return { name, identifier };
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
}: {
  isReply?: boolean;
  isEdit?: boolean;
  quotedPost?: { name: string; identifier: string } | null;
  text: string;
  hasMedia?: boolean;
  hasPoll?: boolean;
}): boolean {
  if (isReply || isEdit || hasMedia || hasPoll) return false;
  if (!quotedPost && findTorqPostLinks(text).length === 0) return false;
  return extraTextWithoutPostLinks(text).length === 0;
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

export function isEmbeddableVideoLink(url: string): boolean {
  return parseQTubeLink(url) !== null || parseSubscreenLink(url) !== null;
}

export function appendLinkIfMissing(text: string, url: string): string {
  const link = url.trim();
  if (!link) return text;
  if (text.includes(link)) return text;
  const trimmed = text.replace(/\s+$/, '');
  return trimmed ? `${trimmed}\n\n${link}` : link;
}

export function applyQuitterCompatText({
  text,
  name,
  identifier,
  poll,
  sourceUrls = [],
}: {
  text: string;
  name: string;
  identifier: string;
  poll?: PostPoll | null;
  sourceUrls?: string[];
}): string {
  const pollLink = buildTorqPostLink(name, identifier);
  let next = isValidPoll(poll)
    ? appendLinkIfMissing(text, pollLink)
    : removeUrlFromText(text, pollLink);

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

export function stripQuitterCompatLinks(
  text: string,
  options: { name?: string; identifier?: string } = {}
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
    ...findSubscreenLinks(next),
    ...findLibraryGifEmbeds(next),
  ]) {
    next = removeUrlFromText(next, url);
  }
  return next;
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

export function shouldHideQuitterCompatLink(
  url: string,
  options: {
    postName?: string;
    postIdentifier?: string;
    hasPoll?: boolean;
    hasEmbeddedVideo?: boolean;
    hasEmbeddedGif?: boolean;
  } = {}
): boolean {
  if (
    isGroupJoinLink(url) ||
    isSubwireArticleLink(url) ||
    isQortalAppOrWebsiteLink(url)
  ) {
    return true;
  }
  if (options.hasEmbeddedGif && isLibraryGifEmbedUrl(url)) {
    return true;
  }
  if (options.hasEmbeddedVideo && isEmbeddableVideoLink(url)) {
    return true;
  }
  if (parseTorqPostLink(url)) {
    if (
      options.postName &&
      options.postIdentifier &&
      isTorqPostLinkFor(url, options.postName, options.postIdentifier)
    ) {
      return Boolean(options.hasPoll);
    }
    return true;
  }
  return false;
}
