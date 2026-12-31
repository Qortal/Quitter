// A mention as written: `@{Name with spaces}`, or `@name` after a space.
const MENTION = /@\{([^}\n]+)\}|(^|\s)@([a-zA-Z0-9_-]+)(?=$|[\s.,!?;:)])/g;

/** A comment's text in pieces: words, and the people it mentions. */
export function commentPieces(
  text: string
): Array<{ text: string } | { mention: string }> {
  const pieces: Array<{ text: string } | { mention: string }> = [];
  let at = 0;
  for (const match of text.matchAll(MENTION)) {
    const lead = match[2] || '';
    const start = (match.index ?? 0) + lead.length;
    const name = (match[1] || match[3] || '').trim();
    if (!name) continue;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push({ mention: name });
    at = (match.index ?? 0) + match[0].length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}
