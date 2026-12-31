import { HIDDEN_USERS_STORAGE_KEY } from '../state/global/settings';
import { isHiddenUser, normalizeHiddenUser } from './contentFilters';

const revealedPublishers = new Set<string>();
let keepHiddenPublishers = 0;
const MAX_HIDDEN_PAGES = 8;

function publisherKey(name: string): string {
  return normalizeHiddenUser(name).toLowerCase();
}

/** Names saved on this device. Available before React hydrates the settings atom. */
export function readStoredHiddenUsers(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HIDDEN_USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

/** Profile "view this visit" may load that one name. Home searches stay filtered. */
export function revealHiddenPublisher(name: string) {
  const key = publisherKey(name);
  if (key) revealedPublishers.add(key);
}

export function concealHiddenPublisher(name: string) {
  const key = publisherKey(name);
  if (key) revealedPublishers.delete(key);
}

export function resetRevealedHiddenPublishers() {
  revealedPublishers.clear();
}

/**
 * Reply threads ask for one parent on purpose, including people you hid,
 * so their comments can still show on your own posts.
 */
export async function includingHiddenPublishers<T>(
  run: () => Promise<T>
): Promise<T> {
  keepHiddenPublishers += 1;
  try {
    return await run();
  } finally {
    keepHiddenPublishers -= 1;
  }
}

function searchNamesThisPublisher(params: Record<string, unknown>): boolean {
  if (typeof params.name !== 'string' || !params.name) return false;
  return revealedPublishers.has(publisherKey(params.name));
}

/**
 * A profile, follow list, or other search that names one publisher.
 * Those lists stay intact so "view this visit" can still open them.
 */
function namesOnePublisher(params: Record<string, unknown>): boolean {
  return typeof params.name === 'string' && params.name.trim().length > 0;
}

/** Feed searches. Not likes, follows, mentions, or a single profile. */
export function feedSearchHidesPublishers(
  params: Record<string, unknown>
): boolean {
  if (keepHiddenPublishers > 0) return false;
  if (namesOnePublisher(params)) return false;
  if (typeof params.description === 'string' && params.description) return false;
  const identifier =
    typeof params.identifier === 'string' ? params.identifier : '';
  // Likes and follows are one raw hash. Quitter posts use a dashed prefix.
  if (identifier && !identifier.includes('-') && params.prefix !== true) {
    return false;
  }
  if (searchNamesThisPublisher(params)) return false;
  return readStoredHiddenUsers().length > 0;
}

/**
 * Drop hidden publishers from a Quitter content search. If a whole page is
 * hidden, keep walking older results so the feed still fills with everyone else.
 * The decision is taken before the request returns, so a reply search that
 * starts while this one is in flight cannot let hidden accounts back in.
 */
export async function searchOmittingHiddenPublishers(
  original: (params: Record<string, unknown>) => Promise<unknown>,
  params: Record<string, unknown>,
  pagesLeft = MAX_HIDDEN_PAGES,
  omit = feedSearchHidesPublishers(params)
): Promise<unknown> {
  const result = await original(params);
  if (!Array.isArray(result) || !omit) return result;

  const visible = result.filter((item) => !isHiddenPublisher(item));
  if (visible.length > 0 || result.length === 0 || pagesLeft <= 1) return visible;

  const last = result[result.length - 1] as { created?: unknown };
  if (typeof last?.created !== 'number' || last.created === params.before) {
    return visible;
  }

  return searchOmittingHiddenPublishers(
    original,
    { ...params, before: last.created },
    pagesLeft - 1,
    true
  );
}

function publisherName(item: unknown): string | null {
  if (!item || typeof item !== 'object') return null;
  const record = item as {
    name?: unknown;
    qortalMetadata?: { name?: unknown };
  };
  if (typeof record.name === 'string' && record.name) return record.name;
  const nested = record.qortalMetadata?.name;
  if (typeof nested === 'string' && nested) return nested;
  return null;
}

/**
 * Names for the “New posts” chip beside the Torq logo.
 * Own posts and hidden accounts stay out of that preview.
 */
export function newPostPreviewNames(
  resources: Array<{ name?: string; identifier?: string }>,
  ownName: string | undefined,
  hiddenUsers: string[]
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const resource of resources) {
    const name = resource?.name;
    if (!name || name === ownName) continue;
    if (resource.identifier) {
      if (seen.has(resource.identifier)) continue;
      seen.add(resource.identifier);
    }
    if (isHiddenUser(name, hiddenUsers)) continue;
    names.push(name);
  }
  return names;
}

function isHiddenPublisher(item: unknown): boolean {
  const name = publisherName(item);
  if (!name) return false;
  return isHiddenUser(name, readStoredHiddenUsers());
}

const LIST_FILTER = Symbol.for('torq.hiddenListFilter');

type ListSearch = (...args: unknown[]) => Promise<unknown>;

/**
 * Home, hashtag, and group lists. A named profile search is left alone.
 * Reply and like lookups use a different list method and are not wrapped.
 */
export function omitHiddenFromResourceList(
  params: unknown,
  items: unknown
): unknown {
  if (!Array.isArray(items) || !resourceListOmitsHidden(params)) return items;
  return items.filter((item) => !isHiddenPublisher(item));
}

function resourceListOmitsHidden(params: unknown): boolean {
  if (keepHiddenPublishers > 0) return false;
  const record =
    params && typeof params === 'object'
      ? (params as Record<string, unknown>)
      : {};
  if (namesOnePublisher(record) || searchNamesThisPublisher(record)) return false;
  return readStoredHiddenUsers().length > 0;
}

/** Strip hidden accounts before qapp-core turns search hits into skeleton rows. */
export function installHiddenPublisherListFilter(
  lists: object | null | undefined
): void {
  if (!lists) return;
  const record = lists as Record<string, unknown>;
  const current = record.fetchResourcesWithPriority;
  if (typeof current !== 'function') return;
  if ((current as ListSearch & { [LIST_FILTER]?: boolean })[LIST_FILTER]) return;

  const wrapped: ListSearch = async (...args) => {
    const omit = resourceListOmitsHidden(args[0]);
    const result = await (current as ListSearch)(...args);
    if (!omit || !Array.isArray(result)) return result;
    return result.filter((item) => !isHiddenPublisher(item));
  };
  (wrapped as ListSearch & { [LIST_FILTER]?: boolean })[LIST_FILTER] = true;
  record.fetchResourcesWithPriority = wrapped;
}
