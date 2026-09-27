const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

export function normalizePlainQortalLink(url: string): string {
  return String(url || '').trim().replace(TRAILING_PUNCTUATION, '');
}

export function publishedPlainLinks(
  links: string[] | undefined,
  text: string
): string[] | undefined {
  const source = text || '';
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const link of links || []) {
    const url = normalizePlainQortalLink(link);
    if (!url || seen.has(url) || !source.includes(url)) continue;
    seen.add(url);
    kept.push(url);
  }
  return kept.length ? kept : undefined;
}

export function isPlainQortalLink(
  url: string,
  links?: string[] | null
): boolean {
  const normalized = normalizePlainQortalLink(url);
  if (!normalized || !links?.length) return false;
  return links.some((link) => normalizePlainQortalLink(link) === normalized);
}

export function rememberPlainQortalLink(links: string[], url: string): string[] {
  const normalized = normalizePlainQortalLink(url);
  if (!normalized || isPlainQortalLink(normalized, links)) return links;
  return [...links, normalized];
}

export function prunePlainQortalLinks(links: string[], text: string): string[] {
  return publishedPlainLinks(links, text) || [];
}
