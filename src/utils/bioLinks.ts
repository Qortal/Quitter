import {
  parseQortalAppOrWebsiteLink,
  type QortalPublishedService,
} from './qortalAppLinks';
import { decodeLinkPart } from './qtubeLinks';

export type BioSegment =
  | { type: 'text'; value: string }
  | { type: 'qortal'; value: string }
  | { type: 'https'; value: string };

const BIO_LINK_RE = /(https?:\/\/[^\s]+|qortal:\/\/[^\s]+)/g;
const TRAILING_PUNCT_RE = /[.,;:!?)\]'"…]+$/;

export function peelTrailingPunctuation(raw: string): {
  url: string;
  trail: string;
} {
  const punct = raw.match(TRAILING_PUNCT_RE);
  if (!punct) {
    return { url: raw, trail: '' };
  }

  const url = raw.slice(0, -punct[0].length);
  if (!url || url === 'https://' || url === 'http://' || url === 'qortal://') {
    return { url: raw, trail: '' };
  }

  return { url, trail: punct[0] };
}

export function parseBioLinks(text: string): BioSegment[] {
  if (!text) {
    return [];
  }

  const segments: BioSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(BIO_LINK_RE)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) });
    }

    const { url, trail } = peelTrailingPunctuation(match[0]);
    segments.push({
      type: url.startsWith('qortal://') ? 'qortal' : 'https',
      value: url,
    });
    if (trail) {
      segments.push({ type: 'text', value: trail });
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}

const APP_OR_SITE_RE = /^qortal:\/\/(APP|WEBSITE)\/([^/?#\s]+)/i;

/**
 * The website or Q-App a bio link opens, shown with its icon. Deep links,
 * such as a Q-Share file, still belong to their app.
 */
export function bioAppLink(
  url: string
): { name: string; service: QortalPublishedService } | null {
  const parsed = parseQortalAppOrWebsiteLink(url);
  if (parsed) return { name: parsed.name, service: parsed.service };
  const match = url.match(APP_OR_SITE_RE);
  const name = match ? decodeLinkPart(match[2]).trim() : '';
  if (!match || !name) return null;
  return {
    name,
    service: match[1].toUpperCase() as QortalPublishedService,
  };
}
