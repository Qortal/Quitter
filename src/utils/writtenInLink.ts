/**
 * Where a comment written in another app can be seen in that app: a
 * `qortal://APP/...` link to the item its thread is about, for the apps whose
 * pages Torq knows (SubWire's articles, Q-Tube's videos, playlists and TV
 * series), or that app's front page for any other.
 */
import { QTUBE_QDN_SUBJECT, QTUBE_SERIES_SUBJECT } from './qtubeShareLinks';
import { SUBWIRE_APP_NAMES, SUBWIRE_ARTICLE_ID_PREFIX } from './subwireLinks';

const encode = encodeURIComponent;

/** Q-Tube, and the new Q-Tube while it runs as NewPipe. */
const QTUBE_APPS = /^(?:q-?tube|newpipe)$/i;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A subject keeps names in lower case; the publisher has it as registered. */
const writtenAs = (lowerName: string, publisher: string | null | undefined) =>
  publisher && sameName(publisher, lowerName) ? publisher : lowerName;

/** The QDN item a subject names: `SERVICE:name` and its identifier. */
function qdnSubject(subject: string) {
  const qdn = /^([A-Z][A-Z0-9_]*):([^\n]+)\n(\S+)$/.exec(subject);
  return qdn ? { service: qdn[1], name: qdn[2], identifier: qdn[3] } : null;
}

function pagePath(
  app: string,
  subject: string,
  publisher: string | null | undefined
): string | null {
  if (SUBWIRE_APP_NAMES.some((name) => sameName(name, app))) {
    const item = qdnSubject(subject);
    if (
      item?.service === 'DOCUMENT' &&
      item.identifier.startsWith(SUBWIRE_ARTICLE_ID_PREFIX)
    ) {
      return `article/${encode(writtenAs(item.name, publisher))}/${encode(item.identifier)}`;
    }
    return null;
  }
  if (QTUBE_APPS.test(app)) {
    const series = QTUBE_SERIES_SUBJECT.exec(subject);
    if (series) return `title/PLAYLIST/subscreen/${encode(series[1])}`;
    const item = QTUBE_QDN_SUBJECT.exec(subject);
    if (!item) return null;
    const [, service, lowerName, identifier] = item;
    const where = `${encode(writtenAs(lowerName, publisher))}/${encode(identifier)}`;
    return service === 'DOCUMENT' ? `video/${where}` : `playlist/${where}`;
  }
  return null;
}

/**
 * The link that opens, in the app it was written in, the place a comment
 * was written: the item its thread is about when Torq knows that app's
 * pages, otherwise the app itself. Null without an app's name.
 */
export function writtenInLink(
  app: string | null | undefined,
  subject: string | null | undefined,
  publisher?: string | null
): string | null {
  const name = String(app ?? '').trim();
  if (!name) return null;
  const home = `qortal://APP/${encode(name)}`;
  const path = subject ? pagePath(name, subject.trim(), publisher) : null;
  return path ? `${home}/${path}` : home;
}
