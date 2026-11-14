import { currentQortalAppName } from './hubLocation';
import { TORQ_APP_NAME } from './quitterCompat';

/** A Rev shared in a post: the link, and the Rev it opens. */
export interface RevShareLink {
  url: string;
  name: string;
  identifier: string;
}

const REV_APP_LINK_RE =
  /^qortal:\/\/APP\/([^/?#\s]+)\/rev\/([^/?#\s]+)\/([^/?#\s]+)\/?(?:[?#]\S*)?$/i;

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part).trim();
  } catch {
    return '';
  }
}

/**
 * The link a post carries for a shared Rev. It always names Torq, so the
 * post works for everyone who reads it, whichever copy of Torq shared it.
 */
export function buildRevShareLink(name: string, identifier: string): string {
  return `qortal://APP/${TORQ_APP_NAME}/rev/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

/**
 * A Rev link Torq shows as a Rev card: one into Torq, or into the copy of
 * Torq that is running (a test copy's own links). Not `rev/new`, which opens
 * the editor, and not a reply's link.
 */
export function parseRevShareLink(input: string): RevShareLink | null {
  const url = String(input || '')
    .trim()
    .replace(/[.,;:!?)\]]+$/, '');
  const match = url.match(REV_APP_LINK_RE);
  if (!match) return null;
  const app = decodePart(match[1]).toLowerCase();
  const apps = [TORQ_APP_NAME, currentQortalAppName()].map((name) =>
    name.toLowerCase()
  );
  if (!apps.includes(app)) return null;
  const name = decodePart(match[2]);
  const identifier = decodePart(match[3]);
  if (!name || !identifier || name.toLowerCase() === 'new') return null;
  return { url, name, identifier };
}

export function isRevShareLink(url: string): boolean {
  return parseRevShareLink(url) !== null;
}
