/** Qortal metadata descriptions are capped at 240 bytes. */
export const QDN_DESCRIPTION_MAX_BYTES = 240;
const HASHTAG_MAX_CHARS = 70;

/** Tag text without a leading hash, lowercased the same way publish stores it. */
export function hashtagToken(raw: string): string {
  return raw.trim().replace(/^#+/, '').toLowerCase();
}

/**
 * Description value for SEARCH_QDN_RESOURCES.
 * Hub appends this string as-is, so encode `#` once here.
 * A second encode searches for the literal percent-encoding and matches nothing.
 */
export function hashtagDescriptionQuery(raw: string): string | null {
  const tag = hashtagToken(raw);
  if (!tag) return null;
  return encodeURIComponent(`~#${tag}~`);
}

export function hashtagListName(raw: string): string {
  const tag = hashtagToken(raw).replace(/[^\w-]+/g, '');
  return `search-hashtag-${tag || 'tag'}`;
}

function wrappedKeyword(tag: string): string {
  return `~${tag.trim().toLowerCase()}~`;
}

/**
 * Store every hashtag that still fits beside mention and reply markers.
 * Older publishes kept only the first two, so a later tag on those posts
 * is not in the description and cannot be found by search.
 */
export function packHashtagKeywords(
  tags: string[],
  extras: string[] = []
): string {
  const seen = new Set<string>();
  const chosen: string[] = [];
  const reserved = extras.filter((part) => part.length > 0);

  for (const raw of tags) {
    const clipped = raw.trim().slice(0, HASHTAG_MAX_CHARS);
    if (!clipped) continue;
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    const keywords = [...chosen, clipped].map(wrappedKeyword).join(',');
    const description = [keywords, ...reserved].join(',');
    if (new TextEncoder().encode(description).length > QDN_DESCRIPTION_MAX_BYTES) {
      break;
    }
    seen.add(key);
    chosen.push(clipped);
  }

  return chosen.map(wrappedKeyword).join(',');
}
