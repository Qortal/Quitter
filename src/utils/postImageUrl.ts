/** Turn a stored post/reply image into a URL the card can render. */

function detectImageMimeType(base64: string): string {
  try {
    const binary = atob(base64.substring(0, 32));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return 'image/gif';
    }
    return 'image/webp';
  } catch {
    return 'image/webp';
  }
}

function resourceImageUrl(image: Record<string, unknown>): string {
  const name = typeof image.name === 'string' ? image.name.trim() : '';
  const identifier =
    typeof image.identifier === 'string' ? image.identifier.trim() : '';
  if (!name || !identifier) return '';
  const service =
    typeof image.service === 'string' && image.service.trim()
      ? image.service.trim()
      : 'IMAGE';
  return `/arbitrary/${encodeURIComponent(service)}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

/** Raw base64, a data/blob/http URL, or a QDN image reference. */
export function postImageSource(image: unknown): string {
  if (typeof image === 'string') return image.trim();
  if (!image || typeof image !== 'object') return '';
  const record = image as Record<string, unknown>;
  for (const key of ['src', 'data', 'base64', 'url', 'image']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return resourceImageUrl(record);
}

/**
 * A leading slash is not enough to call this a URL. JPEG base64 starts with
 * `/9j/`, and handing that string to an img tag requests it as a page path.
 */
function isDirectImageUrl(source: string): boolean {
  return (
    /^(data:|blob:|https?:|qortal:)/i.test(source) ||
    source.startsWith('/arbitrary/')
  );
}

export function postImageDisplayUrl(image: unknown): string {
  const source = postImageSource(image);
  if (!source) return '';
  if (isDirectImageUrl(source)) return source;
  const compact = source.replace(/\s/g, '');
  if (!compact) return '';
  return `data:${detectImageMimeType(compact)};base64,${compact}`;
}

/**
 * A picture stored in the post itself, as base64 (bare, or in a data: URL),
 * with its type; null for a picture behind a URL.
 */
export function inlinePostImage(
  image: unknown
): { source: string; base64: string; mime: string } | null {
  const source = postImageSource(image);
  if (!source) return null;
  if (/^data:/i.test(source)) {
    const match = source.match(/^data:([^;,]+)?((?:;[^;,]*)*?);base64,/i);
    if (!match) return null;
    const base64 = source.slice(match[0].length).replace(/\s/g, '');
    return base64
      ? {
          source,
          base64,
          mime: match[1] || detectImageMimeType(base64),
        }
      : null;
  }
  if (isDirectImageUrl(source)) return null;
  const base64 = source.replace(/\s/g, '');
  return base64 ? { source, base64, mime: detectImageMimeType(base64) } : null;
}

export function postImageDisplayUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images
    .map((image) => postImageDisplayUrl(image))
    .filter((url) => url.length > 0);
}
