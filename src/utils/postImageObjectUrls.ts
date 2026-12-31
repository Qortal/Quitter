import {
  inlinePostImage,
  postImageDisplayUrl,
  postImageSource,
} from './postImageUrl';

/**
 * Pictures stored inside a post (as base64) are shown through blob: URLs.
 * A data: URL put a second copy of the picture into the page, as text, for
 * every card that showed it. A blob: URL is made once per picture, shared by
 * every card showing it, and let go a minute after the last of them leaves.
 */

type Entry = {
  source: string;
  url: string;
  holders: number;
  timer: ReturnType<typeof setTimeout> | null;
};

const KEEP_UNUSED_MS = 60_000;
const bySource = new Map<string, Entry>();
const byUrl = new Map<string, Entry>();

function canMakeObjectUrls() {
  return (
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof Blob !== 'undefined'
  );
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Let go of an unheld picture after a while, unless a card takes it again. */
function forgetLater(entry: Entry) {
  if (entry.timer !== null) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    entry.timer = null;
    if (entry.holders > 0) return;
    bySource.delete(entry.source);
    byUrl.delete(entry.url);
    URL.revokeObjectURL(entry.url);
  }, KEEP_UNUSED_MS);
}

/** The URL a card shows this picture with. */
export function shownPostImageUrl(image: unknown): string {
  if (!canMakeObjectUrls()) return postImageDisplayUrl(image);
  const known = bySource.get(postImageSource(image));
  if (known) return known.url;
  const inline = inlinePostImage(image);
  if (!inline) return postImageDisplayUrl(image);
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(inline.base64);
  } catch {
    // Not valid base64: show it the old way, as the card always did.
    return postImageDisplayUrl(image);
  }
  const entry: Entry = {
    source: inline.source,
    url: URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: inline.mime })
    ),
    holders: 0,
    timer: null,
  };
  bySource.set(entry.source, entry);
  byUrl.set(entry.url, entry);
  // Made while rendering: if no card ends up holding it, it goes again.
  forgetLater(entry);
  return entry.url;
}

/**
 * The picture a blob: URL from here stands for (its base64 or data: URL),
 * else the URL itself. A picture shown again after it was let go gets a new
 * blob: URL; this stays the same, so what is remembered about the picture
 * (such as its shape) still applies.
 */
export function postImageSourceOf(url: string): string {
  return byUrl.get(url)?.source ?? url;
}

/** Keeps these pictures' blob: URLs alive until the returned call. */
export function holdPostImageUrls(urls: readonly string[]): () => void {
  const held = urls
    .map((url) => byUrl.get(url))
    .filter((entry): entry is Entry => !!entry);
  for (const entry of held) {
    entry.holders += 1;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
  }
  return () => {
    for (const entry of held) {
      entry.holders -= 1;
      if (entry.holders === 0) forgetLater(entry);
    }
  };
}

/** Tests: let go of every picture now. */
export function resetPostImageObjectUrls() {
  for (const entry of bySource.values()) {
    if (entry.timer !== null) clearTimeout(entry.timer);
    URL.revokeObjectURL?.(entry.url);
  }
  bySource.clear();
  byUrl.clear();
}
