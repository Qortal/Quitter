import { parseGroupJoinLink } from './qortalGroupLinks';

/** Links in articles and cards from other Q-Apps (Subwire, Q-Blog). */
export type ContentLinkKind = 'join' | 'qortal' | 'web';

export function contentLinkKind(url: string): ContentLinkKind {
  if (parseGroupJoinLink(url)) return 'join';
  return /^qortal:\/\//i.test(url) ? 'qortal' : 'web';
}

export function contentLinkTitle(url: string): string {
  const kind = contentLinkKind(url);
  if (kind === 'join') return 'Join this group';
  if (kind === 'qortal') return 'Open in a new tab';
  return 'Copy to open in a web browser';
}
