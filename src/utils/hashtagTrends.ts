export interface HashtagTrend {
  topic: string;
  posts: number;
}

export const HASHTAG_TREND_PAGE_SIZE = 100;
export const HASHTAG_TREND_MAX_PAGES = 12;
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

export function formatMentionCount(count: number): string {
  const formatted = count.toLocaleString();
  return count === 1 ? '1 mention' : `${formatted} mentions`;
}

export function buildHashtagSearchUrl(
  identifierPrefix: string,
  offset: number,
  limit: number = HASHTAG_TREND_PAGE_SIZE
): string {
  const params = new URLSearchParams({
    service: 'DOCUMENT',
    identifier: identifierPrefix,
    description: '~#',
    prefix: 'true',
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
  prefixes: string[],
  onBatch?: (resources: unknown[]) => void,
  fetcher: typeof fetch = fetch
): Promise<unknown[]> {
  const uniquePrefixes = [...new Set(prefixes.filter(Boolean))];
  const seen = new Set<string>();
  const collected: unknown[] = [];

  for (const prefix of uniquePrefixes) {
    for (let page = 0; page < HASHTAG_TREND_MAX_PAGES; page++) {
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
