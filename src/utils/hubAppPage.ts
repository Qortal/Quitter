import {
  cached,
  numberField,
  rawJson,
  searchCore,
  textField,
} from './qappData';
import type { QortalPublishedService } from './qortalAppLinks';

/**
 * The page Hub's library shows about an app or website. Its publisher keeps
 * it under the app's name: JSON `qhub_app_page_v1_<SERVICE>` with the words,
 * and IMAGE `qhub_app_shots_v1_<SERVICE>` with up to five screenshots and
 * their list, `shots.json`. Limits and checks are Hub's own.
 */

const PREFIX = 'qhub_app_';
const SHOTS_FILE = 'shots.json';
const MAX_SHOTS = 5;
const SHOT_FILE_RE = /^[1-9][0-9]?\.(webp|png|jpe?g)$/i;
const LINK_KINDS = ['website', 'source', 'support'] as const;

export interface AppPageShot {
  url: string;
  caption: string;
  /** Width over height; 0 when the list doesn't say. */
  ratio: number;
}

export interface AppPageDetails {
  about: string;
  whatsNew: string;
  version: string;
  links: Array<{ kind: (typeof LINK_KINDS)[number]; url: string }>;
  shots: AppPageShot[];
}

/**
 * Publishers write these as plain text or simple Markdown. Its marks would
 * show as they are, so headings and bold lose them and lists get dots.
 */
export function plainPageText(value: unknown, max: number): string {
  return textField(value, max)
    .replace(/\r\n?/g, '\n')
    .replace(/^#{1,6}[ \t]+/gm, '')
    .replace(/^([ \t]*)[-*][ \t]+/gm, '$1• ')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** http(s) or qortal://, and nothing a card shouldn't follow. */
function pageLink(value: unknown): string | null {
  const url = textField(value, 301);
  // eslint-disable-next-line no-control-regex
  if (!url || url.length > 300 || /[\s\u0000-\u001f\u007f]/.test(url)) {
    return null;
  }
  if (/^qortal:\/\/\S/i.test(url)) return url;
  try {
    const web = new URL(url);
    return /^https?:$/.test(web.protocol) ? web.href : null;
  } catch {
    return null;
  }
}

export function readAppPage(
  value: unknown
): Omit<AppPageDetails, 'shots'> | null {
  const page = value as Record<string, unknown> | null;
  if (!page || typeof page !== 'object' || page.v !== 1) return null;
  const links = (page.links ?? {}) as Record<string, unknown>;
  return {
    about: plainPageText(page.about, 4000),
    // The card has this heading itself.
    whatsNew: plainPageText(page.whatsNew, 1500).replace(
      /^what.?s new[^\n]*\n+/i,
      ''
    ),
    version: textField(page.version, 32),
    links: LINK_KINDS.flatMap((kind) => {
      const url = pageLink(links[kind]);
      return url ? [{ kind, url }] : [];
    }),
  };
}

export function readAppShots(
  value: unknown,
  urlOf: (file: string) => string
): AppPageShot[] {
  const list = value as { v?: unknown; shots?: unknown } | null;
  if (!list || list.v !== 1 || !Array.isArray(list.shots)) return [];
  const seen = new Set<string>();
  const shots: AppPageShot[] = [];
  for (const entry of list.shots as Array<Record<string, unknown> | null>) {
    const file = entry?.file;
    if (typeof file !== 'string' || !SHOT_FILE_RE.test(file)) continue;
    if (seen.has(file) || shots.length >= MAX_SHOTS) continue;
    seen.add(file);
    const width = numberField(entry?.width) ?? 0;
    const height = numberField(entry?.height) ?? 0;
    shots.push({
      url: urlOf(file),
      caption: textField(entry?.caption, 80),
      ratio: width > 0 && height > 0 ? width / height : 0,
    });
  }
  return shots;
}

/**
 * One of the page's resources. Asked for by service and in full: a search for
 * all that starts with `qhub_app_` can take the node most of a minute.
 */
async function findPart(service: string, name: string, identifier: string) {
  const rows = await searchCore({
    service,
    name,
    exactmatchnames: 'true',
    identifier,
    // By default the node keeps one resource per name and service, so a
    // newer picture of the same name would hide the screenshots.
    mode: 'ALL',
    limit: '20',
  });
  return rows.find((row) => row.identifier === identifier);
}

/** Everything the page adds to the app's own title and description. */
export function loadAppPage(
  service: QortalPublishedService,
  name: string
): Promise<AppPageDetails> {
  return cached(`app-page:${service}:${name.toLowerCase()}`, async () => {
    const pageId = `${PREFIX}page_v1_${service}`;
    const shotsId = `${PREFIX}shots_v1_${service}`;
    const [page, shots] = await Promise.all([
      findPart('JSON', name, pageId),
      findPart('IMAGE', name, shotsId),
    ]);
    // The name as published: a link may write it in other letters.
    const [words, list] = await Promise.all([
      page
        ? rawJson('JSON', page.name || name, pageId).catch(() => null)
        : null,
      shots
        ? rawJson('IMAGE', shots.name || name, shotsId, SHOTS_FILE).catch(
            () => null
          )
        : null,
    ]);
    const root = `/arbitrary/IMAGE/${encodeURIComponent(shots?.name || name)}/${shotsId}`;
    const version = shots?.updated || shots?.created || 0;
    return {
      about: '',
      whatsNew: '',
      version: '',
      links: [],
      ...readAppPage(words),
      // The version makes a replaced screenshot load again.
      shots: readAppShots(
        list,
        (file) => `${root}?filepath=${encodeURIComponent(file)}&v=${version}`
      ),
    };
  });
}
