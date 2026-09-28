import {
  decodeLinkPart,
  parseQTubeChannelLink,
  parseQTubeLink,
} from './qtubeLinks';
import { parseSubscreenLink } from './subscreenLinks';
import { parseSubwireArticleLink } from './subwireLinks';
import { isGroupJoinLink } from './qortalGroupLinks';
import { isQdnAttachmentLink } from './qdnAttachments';

export type QortalPublishedService = 'APP' | 'WEBSITE';

export interface QortalAppOrWebsiteLink {
  url: string;
  name: string;
  service: QortalPublishedService;
}

const APP_OR_SITE_RE = /^qortal:\/\/(APP|WEBSITE)\/([^/\s?#]+)(?:[/?#].*)?$/i;
const APP_OR_SITE_FIND_RE = /qortal:\/\/(?:APP|WEBSITE)\/[^\s<>"']+/gi;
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
    parseSubscreenLink(url) !== null ||
    parseSubwireArticleLink(url) !== null ||
    isGroupJoinLink(url) ||
    QORTAL_POST_RE.test(url) ||
    EMBED_RESOURCE_RE.test(url) ||
    isQdnAttachmentLink(url)
  );
}

export function parseQortalAppOrWebsiteLink(
  input: string | null | undefined
): QortalAppOrWebsiteLink | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  if (!url || isKnownRichEmbedLink(url)) {
    return null;
  }

  const match = url.match(APP_OR_SITE_RE);
  if (!match) {
    return null;
  }

  const service = match[1].toUpperCase() as QortalPublishedService;
  const name = decodeLinkPart(match[2]).trim();
  if (!name) {
    return null;
  }

  return { url, name, service };
}

export function findQortalAppOrWebsiteLinks(
  text: string
): QortalAppOrWebsiteLink[] {
  const found: QortalAppOrWebsiteLink[] = [];
  const seen = new Set<string>();
  const matches = text.match(APP_OR_SITE_FIND_RE) || [];

  for (const raw of matches) {
    const url = stripTrailingPunctuation(raw);
    const after = text[text.indexOf(url) + url.length];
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
