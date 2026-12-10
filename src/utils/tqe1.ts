/**
 * Torq Standard: Embeds v1 (`tqe1`). An app or website publishes one
 * manifest, the JSON resource `{name}/tqe1`, that says how its
 * `qortal://APP/{name}/{path}` or `qortal://WEBSITE/{name}/{path}` links map
 * to QDN resources and card fields; readers then show such links as cards. The spec is docs/torq-standard-embeds.md. The helpers up to
 * commentsSubject are Torq's copy of its reference code; the rest loads
 * manifests and resources through qortalRequest, and caches them.
 */
import type { Tqc1CommentsTarget } from '../components/tqc1/Tqc1CommentsButton';
import { normalizeSubject, tqc1Subjects } from './tqc1';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export const MANIFEST_SERVICE = 'JSON';
export const MANIFEST_IDENTIFIER = 'tqe1';
export const CARD_KINDS = [
  'video',
  'audio',
  'image',
  'article',
  'product',
  'profile',
  'event',
  'item',
] as const;
export type Tqe1CardKind = (typeof CARD_KINDS)[number];

const LIMITS = { title: 120, text: 300, kicker: 40, badge: 24, author: 40 };
type TextField = keyof typeof LIMITS;
const IMAGE_SERVICES = new Set(['IMAGE', 'THUMBNAIL']);

const hasOwn = (value: object, key: PropertyKey) =>
  Object.prototype.hasOwnProperty.call(value, key);

/** A route's variables: `{name}` in `video/{name}/{id}` -> "Simon James". */
export type Tqe1Vars = Record<string, string>;

/**
 * A route as an app's manifest writes it. Everything but `path` comes from
 * another app unchecked, so each value is checked where it is read.
 */
export interface Tqe1Route {
  path: string;
  /** `APP` or `WEBSITE` keeps the route to that kind of link; none, both. */
  service?: unknown;
  resource?: {
    service?: unknown;
    name?: unknown;
    identifier?: unknown;
  } | null;
  card?: unknown;
  fields?: Record<string, unknown> | null;
  comments?: unknown;
}

export interface Tqe1Manifest {
  routes: Tqe1Route[];
  /** The name that published it, spelled as registered (set by loadAppManifest). */
  name?: string;
}

/** The kinds of link a manifest speaks for. */
export type Tqe1LinkService = 'APP' | 'WEBSITE';

export interface Tqe1AppLink {
  service: Tqe1LinkService;
  /** The app's or website's name. */
  app: string;
  segments: string[];
}

export interface Tqe1RouteMatch {
  route: Tqe1Route;
  vars: Tqe1Vars;
}

/** What a route's resource names: the identifiers are tried in order. */
export interface Tqe1RouteResource {
  service: string;
  name: string;
  identifiers: string[];
}

/** The resource a link shows: the first of its identifiers that exists. */
export interface Tqe1Resource {
  service: string;
  name: string;
  identifier: string;
}

export interface Tqe1Card {
  kind: Tqe1CardKind;
  title: string | null;
  text: string | null;
  /** A data URL, or `qortal://IMAGE|THUMBNAIL/{name}/{identifier}`. */
  image: string | null;
  kicker: string | null;
  badge: string | null;
  /** Seconds. */
  duration: number | null;
  author: string | null;
}

/** A link's card, as loadEmbedCard finds it. */
export interface Tqe1EmbedCard {
  card: Tqe1Card;
  /** The app the link opens, spelled as its name is registered. */
  appName: string;
  /** The link itself: Open opens it, so the app shows what the card showed. */
  link: string;
  /** The name that published the item's resource; null for a route without one. */
  publisher: string | null;
  comments: Tqc1CommentsTarget | null;
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * `qortal://APP/{app}/{path}` or `qortal://WEBSITE/{name}/{path}` ->
 * { service, app, segments }, or null for other links.
 */
export function parseAppLink(link: unknown): Tqe1AppLink | null {
  const m = /^qortal:\/\/(APP|WEBSITE)\/([^/?#]+)\/?([^?#]*)/i.exec(
    String(link ?? '').trim()
  );
  if (!m) return null;
  return {
    service: m[1].toUpperCase() as Tqe1LinkService,
    app: decodeSegment(m[2]),
    segments: m[3].split('/').filter(Boolean).map(decodeSegment),
  };
}

/** A route with `service` set speaks only for that kind of link. */
function routeServes(route: Tqe1Route, service?: Tqe1LinkService): boolean {
  if (!service || typeof route.service !== 'string') return true;
  const wanted = route.service.trim().toUpperCase();
  return wanted === '' || wanted === service;
}

/** A manifest's routes, keeping only well-formed ones; null when it isn't a tqe1 manifest. */
export function parseManifest(raw: unknown): Tqe1Manifest | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const manifest = value as { tqe?: unknown; routes?: unknown } | null;
  if (
    !manifest ||
    typeof manifest !== 'object' ||
    manifest.tqe !== 1 ||
    !Array.isArray(manifest.routes)
  ) {
    return null;
  }
  const routes = manifest.routes.filter(
    (r: unknown): r is Tqe1Route =>
      !!r &&
      typeof r === 'object' &&
      typeof (r as Tqe1Route).path === 'string' &&
      (!(r as Tqe1Route).resource ||
        typeof (r as Tqe1Route).resource === 'object')
  );
  return { routes };
}

/** A route's path, split and decoded like a link's (spec, section 3). */
const pathSegments = (path: string) =>
  path.split('/').filter(Boolean).map(decodeSegment);

/**
 * The first route matching the link's segments, with its variables. With a
 * service, routes kept to the other kind of link are skipped.
 */
export function matchRoute(
  routes: Tqe1Route[],
  segments: string[],
  service?: Tqe1LinkService
): Tqe1RouteMatch | null {
  for (const route of routes) {
    if (!routeServes(route, service)) continue;
    const pattern = pathSegments(route.path);
    const vars: Tqe1Vars = {};
    let ok = true;
    for (let i = 0; i < pattern.length && ok; i += 1) {
      const p = pattern[i];
      const rest = /^\{(\w+)\*\}$/.exec(p);
      if (rest && i === pattern.length - 1) {
        // A last {var*} takes the rest of the path: one segment or more.
        // Too short a path tries the next route.
        if (segments.length <= i) {
          ok = false;
          break;
        }
        vars[rest[1]] = segments.slice(i).join('/');
        return { route, vars };
      }
      const one = /^\{(\w+)\}$/.exec(p);
      if (i >= segments.length) ok = false;
      else if (one) vars[one[1]] = segments[i];
      else if (p !== segments[i]) ok = false;
    }
    if (ok && pattern.length === segments.length) return { route, vars };
  }
  return null;
}

/** "{id}_metadata" with { id: 'abc' } -> "abc_metadata". Unknown variables leave the template unusable. */
export function fillTemplate(template: unknown, vars: Tqe1Vars): string | null {
  if (typeof template !== 'string') return null;
  let missing = false;
  const out = template.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!hasOwn(vars, key)) {
      missing = true;
      return '';
    }
    return vars[key];
  });
  return missing ? null : out;
}

/** The resource a route points at: service, name and the identifiers to try in order. */
export function routeResource(
  route: Tqe1Route,
  vars: Tqe1Vars
): Tqe1RouteResource | null {
  const r = route.resource;
  if (!r) return null;
  const service = fillTemplate(r.service, vars);
  const name = fillTemplate(r.name, vars);
  const identifiers = (
    Array.isArray(r.identifier) ? r.identifier : [r.identifier ?? 'default']
  )
    .map((t: unknown) => fillTemplate(t, vars))
    .filter((id): id is string => Boolean(id));
  return service && name && identifiers.length
    ? { service: service.toUpperCase(), name, identifiers }
    : null;
}

function jsonPath(json: unknown, path: string): unknown {
  let value = json;
  for (const key of path.slice(2).split('.').filter(Boolean)) {
    if (value === null || typeof value !== 'object') return undefined;
    const prop = /^\d+$/.test(key) && Array.isArray(value) ? Number(key) : key;
    if (!hasOwn(value, prop)) return undefined;
    value = (value as Record<string | number, unknown>)[prop];
  }
  return value;
}

/** A field value from "$.path" in the resource's JSON, or a template of route variables. */
export function readField(
  spec: unknown,
  json: unknown,
  vars: Tqe1Vars
): unknown {
  if (typeof spec !== 'string') return undefined;
  return spec.startsWith('$.')
    ? jsonPath(json, spec)
    : (fillTemplate(spec, vars) ?? undefined);
}

/** Pictures only from Qortal: data URLs of common types, or IMAGE/THUMBNAIL resources. */
export function isAllowedImage(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    return true;
  }
  const m = /^qortal:\/\/([A-Z_]+)\/[^/]+\/[^/]+/.exec(value);
  return Boolean(m && IMAGE_SERVICES.has(m[1]));
}

/** One line of text within `max` characters, never cutting a character in two. */
function clip(value: unknown, max: number): string {
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

const clipText = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? clip(value, max) : null;

export interface Tqe1CardSources {
  /** The resource's JSON, when the route reads fields from it. */
  json?: unknown;
  /** The resource's QDN metadata: used for a missing title or text. */
  metadata?: { title?: unknown; description?: unknown } | null;
  /** A `qortal://THUMBNAIL/…` link that exists, for a missing picture. */
  thumbnail?: string | null;
  /** The resource's name: the author when the route names none. */
  name?: string | null;
}

/** The card for a matched route. */
export function buildCard(
  route: Tqe1Route,
  vars: Tqe1Vars,
  {
    json = null,
    metadata = null,
    thumbnail = null,
    name = null,
  }: Tqe1CardSources = {}
): Tqe1Card {
  const fields: Record<string, unknown> =
    route.fields && typeof route.fields === 'object' ? route.fields : {};
  const text = (key: TextField) =>
    clipText(readField(fields[key], json, vars), LIMITS[key]);
  const image = readField(fields.image, json, vars);
  // Text or a number, as the spec says: not a list or a yes/no.
  const rawDuration = readField(fields.duration, json, vars);
  const duration =
    typeof rawDuration === 'number' || typeof rawDuration === 'string'
      ? Number(rawDuration)
      : NaN;
  return {
    kind: CARD_KINDS.find((kind) => kind === route.card) ?? 'item',
    title: text('title') || clipText(metadata?.title, LIMITS.title),
    text: text('text') || clipText(metadata?.description, LIMITS.text),
    image: isAllowedImage(image) ? image : thumbnail,
    kicker: text('kicker'),
    badge: text('badge'),
    duration:
      Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    author: text('author') || name,
  };
}

/** The comment thread's subject (Comments standard, section 2), or null. */
export function commentsSubject(
  route: Tqe1Route,
  vars: Tqe1Vars,
  resource: Tqe1Resource | null
): string | null {
  if (route.comments === true) {
    return resource
      ? tqc1Subjects.qdn(resource.service, resource.name, resource.identifier)
      : null;
  }
  return typeof route.comments === 'string'
    ? normalizeSubject(fillTemplate(route.comments, vars))
    : null;
}

// ---------------------------------------------------------------------------
// Loading from QDN
// ---------------------------------------------------------------------------

const MANIFEST_TTL_MS = 24 * 60 * 60_000;
/** After a network error, ask again sooner than a day. */
const MANIFEST_RETRY_MS = 10 * 60_000;
const CARD_TTL_MS = 5 * 60_000;
/** Core lists a one-byte file at 32: how Qortal apps delete. */
const DELETED_SIZE = 32;
/** A route may list more; only these are searched, one by one. */
const MAX_IDENTIFIERS = 5;
/** Fields aren't read from a larger resource: a route could point at a video. */
const JSON_MAX_SIZE = 1024 * 1024;
/** Cards kept at most; the oldest go first. */
const MAX_CARDS = 200;

interface QdnRow {
  name: string;
  identifier?: string | null;
  size?: number;
  metadata?: { title?: unknown; description?: unknown } | null;
}

interface CardEntry {
  value: Promise<Tqe1EmbedCard | null>;
  expires: number;
  /** The last answer, kept while a newer one loads. */
  settled?: { embed: Tqe1EmbedCard | null };
}

const manifests = new Map<
  string,
  { manifest: Tqe1Manifest | null; expires: number }
>();
const manifestsInflight = new Map<string, Promise<Tqe1Manifest | null>>();
const cards = new Map<string, CardEntry>();

/** Forgets every manifest and card (tests). */
export function resetTqe1Cache() {
  manifests.clear();
  manifestsInflight.clear();
  cards.clear();
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

async function searchRows(params: Record<string, unknown>): Promise<QdnRow[]> {
  const result = await qortalRequest({
    action: 'SEARCH_QDN_RESOURCES',
    ...params,
  });
  return (Array.isArray(result) ? result : []).filter(
    (row): row is QdnRow => !!row && typeof (row as QdnRow).name === 'string'
  );
}

/** The node's answer when it can't serve a resource yet: `{ error, message }`. */
function isNodeError(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.includes('error') &&
    keys.every((key) => key === 'error' || key === 'message')
  );
}

/** A resource's JSON: FETCH_QDN_RESOURCE answers with an object or its text. */
async function fetchJson(
  service: string,
  name: string,
  identifier: string
): Promise<unknown> {
  const raw = await qortalRequest({
    action: 'FETCH_QDN_RESOURCE',
    service,
    name,
    identifier,
  });
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
  }
  if (isNodeError(value)) throw new Error(`${service}/${name} is unavailable`);
  return value && typeof value === 'object' ? value : null;
}

async function readManifest(appName: string): Promise<Tqe1Manifest | null> {
  const rows = await searchRows({
    service: MANIFEST_SERVICE,
    name: appName,
    identifier: MANIFEST_IDENTIFIER,
    exactMatchNames: true,
    mode: 'ALL',
    limit: 5,
  });
  const row = rows.find(
    (r) => sameName(r.name, appName) && r.identifier === MANIFEST_IDENTIFIER
  );
  if (!row) return null;
  const manifest = parseManifest(
    await fetchJson(MANIFEST_SERVICE, row.name, MANIFEST_IDENTIFIER)
  );
  return manifest ? { ...manifest, name: row.name } : null;
}

/**
 * The app's manifest, or null when it has none. Kept for a day, "none"
 * included; after a network error, for ten minutes.
 */
export function loadAppManifest(appName: string): Promise<Tqe1Manifest | null> {
  const name = String(appName ?? '').trim();
  if (!name) return Promise.resolve(null);
  const key = name.toLowerCase();
  const hit = manifests.get(key);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.manifest);
  const inflight = manifestsInflight.get(key);
  if (inflight) return inflight;
  const remember = (manifest: Tqe1Manifest | null, ttl: number) => {
    manifests.set(key, { manifest, expires: Date.now() + ttl });
    return manifest;
  };
  const request: Promise<Tqe1Manifest | null> = readManifest(name)
    .then(
      (manifest) => remember(manifest, MANIFEST_TTL_MS),
      () => remember(null, MANIFEST_RETRY_MS)
    )
    .finally(() => {
      if (manifestsInflight.get(key) === request) manifestsInflight.delete(key);
    });
  manifestsInflight.set(key, request);
  return request;
}

/** One resource's row, if it exists and isn't deleted. */
async function findRow(
  service: string,
  name: string,
  identifier: string,
  includeMetadata: boolean
): Promise<QdnRow | null> {
  // Core keeps a resource without an identifier as "default".
  const isDefault = identifier === 'default';
  const rows = await searchRows({
    service,
    name,
    ...(isDefault ? { default: true } : { identifier, prefix: true }),
    exactMatchNames: true,
    ...(includeMetadata ? { includeMetadata: true } : {}),
    mode: 'ALL',
    limit: 20,
  });
  // Searches ignore case and match the start; identifiers don't.
  return (
    rows.find(
      (row) =>
        sameName(row.name, name) &&
        (isDefault
          ? !row.identifier || row.identifier === 'default'
          : row.identifier === identifier) &&
        row.size !== DELETED_SIZE
    ) ?? null
  );
}

/**
 * Who a subject belongs to: the name in a QDN or `name:` subject, spelled
 * as the resource spells it. Other kinds of subject have none.
 */
function subjectPublisher(
  subject: string,
  resource: Tqe1Resource | null
): string | null {
  const m = /^(?:name|[A-Z_]+):([^\n]+)/.exec(subject);
  if (!m) return null;
  return resource && sameName(resource.name, m[1]) ? resource.name : m[1];
}

async function resolveEmbedCard(
  link: string,
  { service, app, segments }: Tqe1AppLink
): Promise<Tqe1EmbedCard | null> {
  const manifest = await loadAppManifest(app);
  const match = manifest
    ? matchRoute(manifest.routes, segments, service)
    : null;
  if (!manifest || !match) return null;
  const { route, vars } = match;

  let resource: Tqe1Resource | null = null;
  let row: QdnRow | null = null;
  if (route.resource) {
    const target = routeResource(route, vars);
    if (!target) return null;
    for (const identifier of target.identifiers.slice(0, MAX_IDENTIFIERS)) {
      row = await findRow(target.service, target.name, identifier, true);
      if (row) {
        resource = { service: target.service, name: row.name, identifier };
        break;
      }
    }
    if (!resource) return null;
  }

  const fields: Record<string, unknown> =
    route.fields && typeof route.fields === 'object' ? route.fields : {};
  const readsJson = Object.values(fields).some(
    (spec) => typeof spec === 'string' && spec.startsWith('$.')
  );
  const json =
    resource && readsJson && (row?.size ?? 0) <= JSON_MAX_SIZE
      ? await fetchJson(resource.service, resource.name, resource.identifier)
      : null;

  let thumbnail: string | null = null;
  if (resource && !isAllowedImage(readField(fields.image, json, vars))) {
    // Only a picture: a failed search leaves the card without one.
    const found = await findRow(
      'THUMBNAIL',
      resource.name,
      resource.identifier,
      false
    ).catch(() => null);
    if (found) {
      thumbnail = `qortal://THUMBNAIL/${encodeURIComponent(resource.name)}/${encodeURIComponent(resource.identifier)}`;
    }
  }

  const card = buildCard(route, vars, {
    json,
    metadata: row?.metadata ?? null,
    thumbnail,
    name: resource?.name ?? null,
  });
  if (!card.title) return null;
  const subject = commentsSubject(route, vars, resource);
  return {
    card,
    appName: manifest.name ?? app,
    link,
    publisher: resource?.name ?? null,
    comments: subject
      ? {
          subject,
          subjectPublisher: subjectPublisher(subject, resource),
          title: card.title,
        }
      : null,
  };
}

/**
 * The card a manifest gives a `qortal://APP/{app}/{path}` or
 * `qortal://WEBSITE/{name}/{path}` link, or null: no manifest, no route, no
 * such resource, or nothing to title it.
 * Results are kept for five minutes; a failure is forgotten, so the next
 * look tries again. A link to the app itself, with no path, has no card.
 */
export function loadEmbedCard(link: string): Promise<Tqe1EmbedCard | null> {
  const url = String(link ?? '').trim();
  const parsed = parseAppLink(url);
  if (!parsed || !parsed.segments.length) return Promise.resolve(null);
  const hit = cards.get(url);
  if (hit && hit.expires > Date.now()) return hit.value;
  const entry: CardEntry = {
    value: Promise.resolve(null),
    expires: Date.now() + CARD_TTL_MS,
    settled: hit?.settled,
  };
  entry.value = resolveEmbedCard(url, parsed).then(
    (embed) => {
      entry.settled = { embed };
      return embed;
    },
    () => {
      if (cards.get(url) === entry) cards.delete(url);
      return null;
    }
  );
  cards.delete(url);
  cards.set(url, entry);
  while (cards.size > MAX_CARDS) {
    const oldest = cards.keys().next().value;
    if (oldest === undefined) break;
    cards.delete(oldest);
  }
  return entry.value;
}

/**
 * A link's card as loadEmbedCard last found it, so a card shows at once
 * when its post mounts again; undefined when it hasn't been found yet.
 */
export function peekEmbedCard(link: string): Tqe1EmbedCard | null | undefined {
  return cards.get(String(link ?? '').trim())?.settled?.embed;
}
