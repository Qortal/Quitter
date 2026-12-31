import {
  decodeLinkPart,
  parseQTubeChannelLink,
  parseQTubeLink,
} from './qtubeLinks';
import { parseSubwireArticleLink } from './subwireLinks';
import { isGroupJoinLink } from './qortalGroupLinks';
import { isQdnAttachmentLink } from './qdnAttachments';
import { isChainLink } from './chainLinks';

export type QortalPublishedService = 'APP' | 'WEBSITE';

export interface QortalAppOrWebsiteLink {
  url: string;
  name: string;
  service: QortalPublishedService;
}

const APP_OR_SITE_RE = /^qortal:\/\/(APP|WEBSITE)\/([^/\s?#]+)(?:[/?#].*)?$/i;
/** Hub opens `qortal://Name`, with no service, as that name's website. */
const BARE_SITE_RE = /^qortal:\/\/(?!use-)([^/\s?#]+)$/i;
/** Hub's page about an app, website or widget, not the thing itself. */
const APP_PAGE_RE =
  /^qortal:\/\/use-app-page\/(APP|WEBSITE)\/([^/\s?#]+)\/?(?:\?identifier=([^&#\s]*))?$/i;
const APP_OR_SITE_FIND_RE = /qortal:\/\/[^\s<>"']+/gi;
const QORTAL_POST_RE = /^qortal:\/\/APP\/(?:Torq|Quitter)\/post\//i;
const EMBED_RESOURCE_RE =
  /^qortal:\/\/(?:use-embed\/)?(?:VIDEO|DOCUMENT|IMAGE|AUDIO|FILE|ATTACHMENT)(?:\/|\?)/i;

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function isKnownRichEmbedLink(url: string): boolean {
  return (
    parseQTubeLink(url) !== null ||
    parseQTubeChannelLink(url) !== null ||
    parseSubwireArticleLink(url) !== null ||
    isGroupJoinLink(url) ||
    QORTAL_POST_RE.test(url) ||
    isChainLink(url) ||
    EMBED_RESOURCE_RE.test(url) ||
    isQdnAttachmentLink(url)
  );
}

export interface QortalAppPageLink extends QortalAppOrWebsiteLink {
  /** A Home widget's own identifier; empty for an app or website. */
  identifier: string;
  /** Opens the app, website or widget itself. */
  openUrl: string;
}

/**
 * A link to the page Hub's library has about an app or website:
 * `qortal://use-app-page/APP/<name>`, and with `?identifier=` a widget's.
 */
export function parseAppPageLink(
  input: string | null | undefined
): QortalAppPageLink | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  const match = url.match(APP_PAGE_RE);
  if (!match) return null;
  // Hub writes a space in a name as %20 or as +.
  const name = decodeLinkPart(match[2].replace(/\+/g, '%20')).trim();
  if (!name) return null;
  const service = match[1].toUpperCase() as QortalPublishedService;
  const own = decodeLinkPart((match[3] || '').replace(/\+/g, '%20')).trim();
  // An app is its name's default resource, whatever the link calls that.
  const identifier =
    service === 'APP' && !/^(default|null)$/.test(own) ? own : '';
  const openUrl = `qortal://${service}/${encodeURIComponent(name)}${
    identifier ? `/${encodeURIComponent(identifier)}` : ''
  }`;
  return { url, name, service, identifier, openUrl };
}

export function parseQortalAppOrWebsiteLink(
  input: string | null | undefined
): QortalAppOrWebsiteLink | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  if (!url || isKnownRichEmbedLink(url)) {
    return null;
  }

  const page = parseAppPageLink(url);
  if (page) return { url, name: page.name, service: page.service };

  const match = url.match(APP_OR_SITE_RE);
  if (!match) {
    const bare = url.match(BARE_SITE_RE);
    const name = bare ? decodeLinkPart(bare[1]).trim() : '';
    return name ? { url, name, service: 'WEBSITE' } : null;
  }

  const service = match[1].toUpperCase() as QortalPublishedService;
  const name = decodeLinkPart(match[2]).trim();
  if (!name) {
    return null;
  }

  return { url, name, service };
}

/**
 * The link to open. A bare `qortal://Name` becomes `qortal://WEBSITE/Name`,
 * which every Qortal client opens, not only Hub.
 */
export function openableQortalLink(url: string): string {
  const trimmed = stripTrailingPunctuation(String(url || '').trim());
  if (APP_OR_SITE_RE.test(trimmed)) return trimmed;
  const bare = trimmed.match(BARE_SITE_RE);
  return bare ? `qortal://WEBSITE/${bare[1]}` : trimmed;
}

export function findQortalAppOrWebsiteLinks(
  text: string
): QortalAppOrWebsiteLink[] {
  const found: QortalAppOrWebsiteLink[] = [];
  const seen = new Set<string>();

  // Where this link ends, not where the same text first appears: a link
  // can be the start of a longer one earlier in the post.
  for (const match of text.matchAll(APP_OR_SITE_FIND_RE)) {
    const url = stripTrailingPunctuation(match[0]);
    // A full stop or comma after the link, as at the end of a sentence,
    // still ends it: only what follows the whole match counts.
    const after = text[match.index + match[0].length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const parsed = parseQortalAppOrWebsiteLink(url);
    if (!parsed) {
      continue;
    }
    const key = parsed.url.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    found.push(parsed);
  }

  return found;
}

export function isQortalAppOrWebsiteLink(url: string): boolean {
  return parseQortalAppOrWebsiteLink(url) !== null;
}
