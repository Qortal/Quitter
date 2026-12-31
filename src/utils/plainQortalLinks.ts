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

const QORTAL_LINKS = /qortal:\/\/\S*/gi;

function qortalLinksIn(
  text: string
): { at: number; length: number; url: string }[] {
  return [...text.matchAll(QORTAL_LINKS)].map((match) => ({
    at: match.index ?? 0,
    length: match[0].length,
    url: normalizePlainQortalLink(match[0]),
  }));
}

/**
 * Keeps a link that was kept as text (its card taken off) as text while it
 * is edited. Each letter typed into it or taken out of it makes a link that
 * isn't on the list, which turned straight back into a card at every key.
 * `before` and `after` are one field's text either side of one edit; the
 * link the edit starts in, or runs on from, is swapped for what it became.
 */
export function followEditedPlainLinks(
  links: string[],
  before: string,
  after: string
): string[] {
  if (!links.length || before === after) return links;
  // Where the edit starts: the first place the two texts differ.
  let start = 0;
  const shortest = Math.min(before.length, after.length);
  while (start < shortest && before[start] === after[start]) start++;

  let next = links;
  for (const link of qortalLinksIn(before)) {
    if (!isPlainQortalLink(link.url, links)) continue;
    if (start < link.at || start > link.at + link.length) continue;
    const edited = qortalLinksIn(after).find((item) => item.at === link.at);
    // Taken apart past "qortal://": nothing to follow, so the old link stays
    // on the list and is text again if it is typed back as it was.
    if (!edited?.url || edited.url === link.url) continue;
    next = rememberPlainQortalLink(next, edited.url);
    const stillThere = qortalLinksIn(after).some(
      (item) => item.url === link.url
    );
    if (!stillThere) {
      next = next.filter((item) => normalizePlainQortalLink(item) !== link.url);
    }
  }
  return next;
}
