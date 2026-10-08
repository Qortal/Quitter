export interface HashtagTrend {
  topic: string;
  posts: number;
}

export const HASHTAG_TREND_PAGE_SIZE = 100;
/** Four pages per prefix. Home shows the first page immediately; a longer crawl stalls Hub. */
export const HASHTAG_TREND_MAX_PAGES = 4;
export const HASHTAG_TREND_CACHE_MS = 15 * 60 * 1000;
export const MIN_HASHTAG_MENTIONS = 2;

const WRAPPED_HASHTAG = /~#([a-zA-Z0-9_]+)~/g;
const RAW_HASHTAG = /(?:^|[\s,])#([a-zA-Z0-9_]+)/g;

export function getResourceDescription(resource: unknown): string {
  if (!resource || typeof resource !== 'object') return '';
  const item = resource as {
    description?: unknown;
    metadata?: { description?: unknown; title?: unknown };
  };
  return [item.metadata?.description, item.description, item.metadata?.title]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(',');
}

export function extractHashtagsFromText(text: string): string[] {
  if (!text) return [];
  const tags = new Set<string>();

  for (const pattern of [WRAPPED_HASHTAG, RAW_HASHTAG]) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const tag = match[1]?.toLowerCase();
      if (tag) tags.add(`#${tag}`);
    }
  }

  return [...tags];
}

export function countHashtagsFromResources(
  resources: unknown[]
): HashtagTrend[] {
  const topicCounts = new Map<string, number>();

  for (const resource of resources) {
    const tags = extractHashtagsFromText(getResourceDescription(resource));
    for (const topic of tags) {
      topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
    }
  }

  return Array.from(topicCounts.entries())
    .filter(([, posts]) => posts >= MIN_HASHTAG_MENTIONS)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([topic, posts]) => ({ topic, posts }));
}

/** Closest tags first, then the ones people mention most. */
export function suggestHashtags(
  trends: HashtagTrend[],
  query: string,
  limit = 8
): HashtagTrend[] {
  const raw = query.trim();
  const needle = raw.replace(/^#+/, '').trim().toLowerCase();
  const byMentions = (left: HashtagTrend, right: HashtagTrend) =>
    right.posts - left.posts || left.topic.localeCompare(right.topic);

  if (!needle) {
    if (!raw.startsWith('#')) return [];
    return [...trends].sort(byMentions).slice(0, limit);
  }

  const ranked: Array<{ trend: HashtagTrend; rank: number }> = [];
  for (const trend of trends) {
    const tag = trend.topic.replace(/^#/, '').toLowerCase();
    const rank = tag === needle ? 0 : tag.startsWith(needle) ? 1 : tag.includes(needle) ? 2 : -1;
    if (rank < 0) continue;
    ranked.push({ trend, rank });
  }
  ranked.sort(
    (left, right) =>
      left.rank - right.rank || byMentions(left.trend, right.trend)
  );
  return ranked.slice(0, limit).map((item) => item.trend);
}

export function formatMentionCount(count: number): string {
  const formatted = count.toLocaleString();
  return count === 1 ? '1 mention' : `${formatted} mentions`;
}

/**
 * Where trends look: an identifier prefix whose descriptions start with
 * their tags, or one (such as Revs') whose tags come later. Core's `prefix`
 * flag anchors the description too, so the second kind searches without it.
 */
export type HashtagTrendSource =
  | string
  | { identifier: string; tagsAnywhere: true };

function sourceParts(source: HashtagTrendSource) {
  return typeof source === 'string'
    ? { identifier: source, anchored: true }
    : { identifier: source.identifier, anchored: false };
}

export function buildHashtagSearchUrl(
  source: HashtagTrendSource,
  offset: number,
  limit: number = HASHTAG_TREND_PAGE_SIZE
): string {
  const { identifier, anchored } = sourceParts(source);
  const params = new URLSearchParams({
    service: 'DOCUMENT',
    identifier,
    description: '~#',
    prefix: anchored ? 'true' : 'false',
    includemetadata: 'true',
    limit: String(limit),
    offset: String(offset),
    reverse: 'true',
    mode: 'ALL',
  });
  return `/arbitrary/resources/search?${params.toString()}`;
}

function resourceKey(resource: unknown, fallback: number): string {
  if (!resource || typeof resource !== 'object') return `anon:${fallback}`;
  const item = resource as { name?: unknown; identifier?: unknown };
  return `${String(item.name ?? '')}::${String(item.identifier ?? fallback)}`;
}

export async function fetchHashtagResourcesPaged(
  prefixes: HashtagTrendSource[],
  onBatch?: (resources: unknown[]) => void,
  fetcher: typeof fetch = fetch,
  maxPages: number = HASHTAG_TREND_MAX_PAGES
): Promise<unknown[]> {
  const bySource = new Map<string, HashtagTrendSource>();
  for (const source of prefixes) {
    const { identifier } = sourceParts(source);
    if (identifier && !bySource.has(identifier)) {
      bySource.set(identifier, source);
    }
  }
  const uniquePrefixes = [...bySource.values()];
  const seen = new Set<string>();
  const collected: unknown[] = [];

  for (const prefix of uniquePrefixes) {
    for (let page = 0; page < maxPages; page++) {
      const response = await fetcher(
        buildHashtagSearchUrl(prefix, page * HASHTAG_TREND_PAGE_SIZE)
      );
      if (!response?.ok) break;

      const data = await response.json();
      if (!Array.isArray(data) || data.length === 0) break;

      let added = 0;
      data.forEach((item, index) => {
        const key = resourceKey(
          item,
          collected.length + index
        );
        if (seen.has(key)) return;
        seen.add(key);
        collected.push(item);
        added += 1;
      });

      if (added > 0) onBatch?.([...collected]);
      if (data.length < HASHTAG_TREND_PAGE_SIZE) break;
    }
  }

  return collected;
}

let cachedTrends: { trends: HashtagTrend[]; at: number } | null = null;
let trendInflight: Promise<HashtagTrend[]> | null = null;
const trendListeners = new Set<(trends: HashtagTrend[]) => void>();

export function invalidateHashtagTrendCache() {
  cachedTrends = null;
  trendInflight = null;
}

export function resetHashtagTrendCache() {
  invalidateHashtagTrendCache();
  trendListeners.clear();
}

export function peekHashtagTrends(): HashtagTrend[] | null {
  if (!cachedTrends) return null;
  if (Date.now() - cachedTrends.at > HASHTAG_TREND_CACHE_MS) return null;
  return cachedTrends.trends;
}

export function subscribeHashtagTrends(
  listener: (trends: HashtagTrend[]) => void
) {
  trendListeners.add(listener);
  return () => {
    trendListeners.delete(listener);
  };
}

function publishTrends(trends: HashtagTrend[]) {
  trendListeners.forEach((listener) => listener(trends));
}

export function loadHashtagTrends(
  prefixes: HashtagTrendSource[],
  fetcher: typeof fetch = fetch,
  maxPages: number = HASHTAG_TREND_MAX_PAGES
): Promise<HashtagTrend[]> {
  const fresh = fetcher === fetch ? peekHashtagTrends() : null;
  if (fresh) return Promise.resolve(fresh);
  if (trendInflight && fetcher === fetch) return trendInflight;

  const run = fetchHashtagResourcesPaged(
    prefixes,
    (resources) => publishTrends(countHashtagsFromResources(resources)),
    fetcher,
    maxPages
  ).then((resources) => {
    const trends = countHashtagsFromResources(resources);
    if (fetcher === fetch) {
      cachedTrends = { trends, at: Date.now() };
    }
    publishTrends(trends);
    return trends;
  });

  if (fetcher !== fetch) return run;

  trendInflight = run.finally(() => {
    trendInflight = null;
  });
  return trendInflight;
}
