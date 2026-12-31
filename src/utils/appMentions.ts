import { peelTrailingPunctuation } from './bioLinks';
import { decodeLinkPart } from './qtubeLinks';
import type { QortalPublishedService } from './qortalAppLinks';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/**
 * What a name after "@" can stand for besides the person: their Q-App,
 * website or widget. A widget is a Q-App too, published as an APP resource
 * tagged `go-widget` under an identifier of its own, as Qortal Hub and GO
 * find them.
 */
export type MentionService = QortalPublishedService | 'WIDGET';

export const WIDGET_TAG = 'go-widget';

/** A Q-App, website or widget offered after "@" in the composer. */
export interface AppMentionSuggestion {
  name: string;
  service: MentionService;
  /** The title it was published with, or its name. */
  title: string;
  /** A widget's APP identifier, such as `go-widget-news`. */
  identifier?: string;
}

/** The order a name's choices are offered in, after the person. */
export const MENTION_SERVICE_ORDER: MentionService[] = [
  'APP',
  'WEBSITE',
  'WIDGET',
];

export function mentionServiceLabel(service: MentionService): string {
  if (service === 'WEBSITE') return 'Website';
  if (service === 'WIDGET') return 'Widget';
  return 'Q-App';
}

/**
 * A name or identifier in a link, encoded as Hub does: `!'()*` and dots at
 * the end escaped too, so punctuation a sentence leaves after a link is never
 * taken for part of the name (Hub and Torq both drop it).
 */
export function encodeLinkPart(value: string): string {
  const encoded = encodeURIComponent(value).replace(
    /[!'()*]/g,
    (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`
  );
  let end = encoded.length;
  while (end > 0 && encoded[end - 1] === '.') end -= 1;
  return encoded.slice(0, end) + '%2E'.repeat(encoded.length - end);
}

/**
 * The link an @-picked Q-App, website or widget is written as. It stays a
 * link in the post text, so older Torq and other Qortal apps can still open
 * it. A widget uses Hub's form, `qortal://APP/Name?identifier=go-widget-x`.
 */
export function appMentionLink(app: {
  service: MentionService;
  name: string;
  identifier?: string;
}): string {
  const name = encodeLinkPart(app.name.trim());
  if (app.service === 'WIDGET') {
    return `qortal://APP/${name}?identifier=${encodeLinkPart(app.identifier || '')}`;
  }
  return `qortal://${app.service}/${name}`;
}

const ROOT_APP_LINK_RE =
  /^qortal:\/\/(APP|WEBSITE)\/([^/?#\s]+)\/?(?:\?identifier=([^&#\s]+))?$/i;

/**
 * A link that opens a Q-App, website or widget itself, with no page inside
 * it, so it can be shown in the text as its icon and title. A deep link,
 * such as one Q-Share file, keeps showing its address. Punctuation the
 * link was followed by comes back as `trail`.
 */
export function inlineAppLink(raw: string): {
  url: string;
  name: string;
  service: MentionService;
  identifier?: string;
  trail: string;
} | null {
  const { url, trail } = peelTrailingPunctuation(String(raw || '').trim());
  const match = url.match(ROOT_APP_LINK_RE);
  if (!match) return null;
  const name = decodeLinkPart(match[2]).trim();
  if (!name) return null;
  const service = match[1].toUpperCase() as QortalPublishedService;
  const identifier = match[3] ? decodeLinkPart(match[3]).trim() : '';
  if (!identifier) return { url, name, service, trail };
  // Only an APP resource under its own identifier is a widget.
  if (service !== 'APP' || identifier === 'default') return null;
  return { url, name, service: 'WIDGET', identifier, trail };
}

/**
 * The links in a text that open a Q-App, website or widget itself, as
 * `inlineAppLink` reads them, each once. A comment from the Torq Standard
 * can't say which links its writer kept as text, so these are the ones read
 * as part of its words: an @-picked Q-App is written as just such a link.
 */
export function inlineAppLinksIn(text: string): string[] {
  const found: string[] = [];
  for (const [raw] of String(text || '').matchAll(/qortal:\/\/[^\s<>"']+/gi)) {
    const app = inlineAppLink(raw);
    if (app && !found.includes(app.url)) found.push(app.url);
  }
  return found;
}

/** Post text with app links read as their names, for one-line previews. */
export function appLinksAsNames(text: string): string {
  return String(text || '').replace(/qortal:\/\/[^\s<>"']+/gi, (raw) => {
    const app = inlineAppLink(raw);
    return app ? `${app.name}${app.trail}` : raw;
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function hasWidgetTag(tags: unknown): boolean {
  return (
    Array.isArray(tags) &&
    tags.some(
      (tag) =>
        typeof tag === 'string' && tag.trim().toLowerCase() === WIDGET_TAG
    )
  );
}

function readIdentifier(value: unknown): string {
  const identifier = typeof value === 'string' ? value.trim() : '';
  return identifier === 'default' ? '' : identifier;
}

/**
 * Search rows as mention choices. APP rows are the name's Q-App when under
 * the default identifier, and a widget when under another one tagged
 * `go-widget`; anything else published as APP is left out.
 */
export function parseAppMentionResults(
  response: unknown,
  service: QortalPublishedService
): AppMentionSuggestion[] {
  if (!Array.isArray(response)) return [];
  const found: AppMentionSuggestion[] = [];
  for (const entry of response) {
    const row = asRecord(entry);
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!name) continue;
    const metadata = asRecord(row?.metadata);
    const title =
      (typeof metadata?.title === 'string' && metadata.title.trim()) || name;
    const identifier = readIdentifier(row?.identifier);
    if (!identifier) {
      found.push({ name, service, title });
    } else if (service === 'APP' && hasWidgetTag(metadata?.tags)) {
      found.push({ name, service: 'WIDGET', title, identifier });
    }
  }
  return found;
}

export const APP_MENTION_LIMIT = 24;

function mentionKey(app: AppMentionSuggestion) {
  return `${app.service}:${app.name.toLowerCase()}:${app.identifier || ''}`;
}

/** Closest names first: the same, then starting with it, then the rest. */
export function rankAppMentions(
  apps: AppMentionSuggestion[],
  query: string,
  limit = APP_MENTION_LIMIT
): AppMentionSuggestion[] {
  const needle = query.trim().toLowerCase();
  const seen = new Set<string>();
  const unique = apps.filter((app) => {
    const key = mentionKey(app);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const score = (app: AppMentionSuggestion) => {
    const name = app.name.toLowerCase();
    const title = app.title.toLowerCase();
    if (!needle) return 0;
    if (name === needle || title === needle) return 3;
    if (name.startsWith(needle) || title.startsWith(needle)) return 2;
    if (name.includes(needle) || title.includes(needle)) return 1;
    return -1;
  };
  return unique
    .map((app) => ({ app, score: score(app) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.app.name.length !== b.app.name.length) {
        return a.app.name.length - b.app.name.length;
      }
      const order =
        MENTION_SERVICE_ORDER.indexOf(a.app.service) -
        MENTION_SERVICE_ORDER.indexOf(b.app.service);
      if (order !== 0) return order;
      return a.app.name.localeCompare(b.app.name);
    })
    .slice(0, limit)
    .map((item) => item.app);
}

/** One row of the @ list: a name, and what else it can be mentioned as. */
export interface MentionRow {
  name: string;
  services: AppMentionSuggestion[];
}

/**
 * The people found, each with the Q-App, website and widgets published
 * under their name, then any name found only by what it published.
 */
export function mentionRows(
  names: string[],
  apps: AppMentionSuggestion[]
): MentionRow[] {
  const byName = new Map<string, AppMentionSuggestion[]>();
  const firstSpelling = new Map<string, string>();
  for (const app of apps) {
    const key = app.name.toLowerCase();
    if (!byName.has(key)) {
      byName.set(key, []);
      firstSpelling.set(key, app.name);
    }
    byName.get(key)!.push(app);
  }
  const sortServices = (list: AppMentionSuggestion[]) =>
    [...list].sort(
      (a, b) =>
        MENTION_SERVICE_ORDER.indexOf(a.service) -
        MENTION_SERVICE_ORDER.indexOf(b.service)
    );
  const rows: MentionRow[] = [];
  const listed = new Set<string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (listed.has(key)) continue;
    listed.add(key);
    rows.push({ name, services: sortServices(byName.get(key) || []) });
  }
  for (const [key, list] of byName) {
    if (listed.has(key)) continue;
    listed.add(key);
    rows.push({ name: firstSpelling.get(key)!, services: sortServices(list) });
  }
  return rows;
}

const searchCache = new Map<
  string,
  { at: number; apps: AppMentionSuggestion[] }
>();
const SEARCH_TTL_MS = 3 * 60 * 1000;

async function searchService(
  service: QortalPublishedService,
  query: string
): Promise<AppMentionSuggestion[]> {
  const response = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    service,
    name: query,
    exactMatchNames: false,
    // Every APP identifier, so widgets come with the apps; a website is
    // only ever its default one.
    ...(service === 'WEBSITE' ? { default: true } : {}),
    includeMetadata: true,
    mode: 'ALL',
    limit: service === 'APP' ? 40 : 12,
    offset: 0,
  });
  return parseAppMentionResults(response, service);
}

/** Q-Apps, websites and widgets whose name has the query in it. */
export async function fetchAppMentionSuggestions(
  query: string
): Promise<AppMentionSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const key = trimmed.toLowerCase();
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.apps;

  const settled = await Promise.allSettled([
    searchService('APP', trimmed),
    searchService('WEBSITE', trimmed),
  ]);
  const found = settled.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : []
  );
  const apps = rankAppMentions(found, trimmed);
  if (settled.some((result) => result.status === 'fulfilled')) {
    searchCache.set(key, { at: Date.now(), apps });
  }
  return apps;
}

/** What a widget was published with. */
export interface WidgetDetails {
  title: string | null;
  description: string;
  /** Still tagged go-widget: untagged, its publisher retired it. */
  isWidget: boolean;
}

const widgetDetails = new Map<string, Promise<WidgetDetails | null>>();

/**
 * A widget's title and description, looked up once per name and identifier.
 * null when the name has nothing under that identifier, or the node failed
 * (then it is asked again next time).
 */
export function fetchWidgetDetails(
  name: string,
  identifier: string
): Promise<WidgetDetails | null> {
  const key = `${name.toLowerCase()}:${identifier}`;
  let pending = widgetDetails.get(key);
  if (!pending) {
    pending = qortalRequest({
      action: 'SEARCH_QDN_RESOURCES',
      service: 'APP',
      name,
      identifier,
      exactMatchNames: true,
      includeMetadata: true,
      mode: 'ALL',
      limit: 20,
      offset: 0,
    })
      .then((response) => {
        // Core matches part of an identifier: only the exact one is it.
        const row = (Array.isArray(response) ? response : [])
          .map(asRecord)
          .find(
            (entry) =>
              entry?.identifier === identifier &&
              typeof entry?.name === 'string' &&
              entry.name.trim().toLowerCase() === name.toLowerCase()
          );
        if (!row) return null;
        const metadata = asRecord(row.metadata);
        const title =
          typeof metadata?.title === 'string' && metadata.title.trim()
            ? metadata.title.trim()
            : null;
        const description =
          typeof metadata?.description === 'string'
            ? metadata.description.trim()
            : '';
        return { title, description, isWidget: hasWidgetTag(metadata?.tags) };
      })
      .catch(() => {
        widgetDetails.delete(key);
        return null;
      });
    widgetDetails.set(key, pending);
  }
  return pending;
}

/** A widget's published title. */
export function fetchWidgetTitle(
  name: string,
  identifier: string
): Promise<string | null> {
  return fetchWidgetDetails(name, identifier).then(
    (details) => details?.title ?? null
  );
}

/**
 * The link that opens a widget's page in Hub's library, where the user can
 * add it to Home (`qortal://use-app-page/APP/<name>?identifier=<id>`).
 */
export function widgetPageLink(name: string, identifier: string): string {
  return `qortal://use-app-page/APP/${encodeLinkPart(name.trim())}?identifier=${encodeLinkPart(identifier)}`;
}

/**
 * Opens a widget's page in Hub's library, where the reader can look at it
 * and add it to Home. A Hub that can't open widget pages from a link refuses
 * it; then the widget itself opens, as its link would.
 */
export async function openWidgetPage(
  name: string,
  identifier: string,
  widgetUrl: string
): Promise<void> {
  try {
    await qortalRequest({
      action: 'OPEN_NEW_TAB',
      qortalLink: widgetPageLink(name, identifier),
    });
  } catch (error) {
    console.warn('Hub could not open the widget page:', error);
    await qortalRequest({ action: 'OPEN_NEW_TAB', qortalLink: widgetUrl });
  }
}

export function clearAppMentionCache() {
  searchCache.clear();
  widgetDetails.clear();
}
