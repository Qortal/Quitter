/**
 * Reading other Q-Apps' public data from the node, for the cards Torq shows
 * for their links (qappRichLinks and the per-app modules beside it).
 */

export type SearchRow = {
  name?: string;
  identifier?: string;
  service?: string;
  size?: number;
  created?: number;
  updated?: number;
  metadata?: {
    title?: string;
    description?: string;
    category?: string;
    categoryName?: string;
    tags?: string[];
  } | null;
};

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

/** One load per key for five minutes; a failed load is forgotten. */
export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export function resetQAppDataCache() {
  cache.clear();
}

export async function searchCore(
  params: Record<string, string>
): Promise<SearchRow[]> {
  const query = new URLSearchParams({ excludeblocked: 'true', ...params });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) return [];
  const data = await response.json();
  return Array.isArray(data) ? (data as SearchRow[]) : [];
}

export async function exactRow(
  service: string,
  name: string,
  identifier: string
): Promise<SearchRow | null> {
  const rows = await searchCore({
    service,
    identifier,
    name,
    exactmatchnames: 'true',
    includemetadata: 'true',
    limit: '5',
    reverse: 'true',
  });
  return (
    rows.find(
      (row) =>
        row.identifier === identifier &&
        (row.name || '').toLowerCase() === name.toLowerCase()
    ) || null
  );
}

const UNAVAILABLE_RETRIES = [2500, 5000];

/**
 * A resource's JSON. The node answers "Data unavailable" (error 1401) while it
 * fetches a resource it has not stored yet, so that answer is retried twice.
 */
export async function rawJson<T>(
  service: string,
  name: string,
  identifier: string,
  /** One file of a resource that holds several. */
  filepath?: string
): Promise<T | null> {
  const url = `/arbitrary/${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}${
    filepath ? `?filepath=${encodeURIComponent(filepath)}` : ''
  }`;
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url);
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    const downloading =
      !response.ok &&
      (parsed as { error?: unknown } | null)?.error === 1401 &&
      attempt < UNAVAILABLE_RETRIES.length;
    if (downloading) {
      await new Promise((resolve) =>
        setTimeout(resolve, UNAVAILABLE_RETRIES[attempt])
      );
      continue;
    }
    if (!response.ok) return null;
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  }
}

/** A Core API answer as JSON, or null when it fails. */
export async function getJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** Text from someone else's JSON: a string, trimmed and cut to `max`. */
export function textField(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** A finite number from someone else's JSON, or null. */
export function numberField(value: unknown): number | null {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
}
