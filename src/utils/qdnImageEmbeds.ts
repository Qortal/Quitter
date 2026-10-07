import { isLibraryGifIdentifier } from './libraryGifs';

/**
 * A picture another Q-App shares as `qortal://use-embed/IMAGE?name=…&identifier=…`,
 * such as a Q-MEME meme. Torq's own GIF library links are handled by
 * libraryGifs.ts and are not matched here.
 */
export type QdnImageEmbed = {
  /** The `qortal://` link; not `url`, which postImageSource would render. */
  link: string;
  name: string;
  identifier: string;
  service: 'IMAGE';
  mimeType?: string;
};

const IMAGE_EMBED_FIND_RE = /qortal:\/\/use-embed\/IMAGE\?[^\s<>"']+/gi;

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

export function parseQdnImageEmbed(input: string): QdnImageEmbed | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  const match = url.match(/^qortal:\/\/use-embed\/IMAGE\?(.+)$/i);
  if (!match) return null;
  const params = new URLSearchParams(match[1]);
  const name = (params.get('name') || '').trim();
  const identifier = (params.get('identifier') || '').trim();
  const service = (params.get('service') || 'IMAGE').trim().toUpperCase();
  if (!name || !identifier || service !== 'IMAGE') return null;
  if (isLibraryGifIdentifier(identifier)) return null;
  const mimeType = (params.get('mimeType') || '').trim().toLowerCase();
  return {
    link: url,
    name,
    identifier,
    service: 'IMAGE',
    ...(mimeType.startsWith('image/') ? { mimeType } : {}),
  };
}

export function isQdnImageEmbedUrl(url: string): boolean {
  return parseQdnImageEmbed(url) !== null;
}

export function findQdnImageEmbeds(text: string): QdnImageEmbed[] {
  const seen = new Set<string>();
  const found: QdnImageEmbed[] = [];
  for (const raw of String(text || '').match(IMAGE_EMBED_FIND_RE) || []) {
    const embed = parseQdnImageEmbed(raw);
    if (!embed) continue;
    const key = qdnImageEmbedKey(embed);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(embed);
  }
  return found;
}

export function qdnImageEmbedKey(embed: {
  name: string;
  identifier: string;
}): string {
  return `${embed.name}::${embed.identifier}`;
}

export function qdnImageResourceUrl(embed: {
  name: string;
  identifier: string;
}): string {
  return `/arbitrary/IMAGE/${encodeURIComponent(embed.name)}/${encodeURIComponent(embed.identifier)}`;
}

/** Composer chip label for a linked picture. */
export function qdnImageLabel(embed: {
  identifier: string;
  mimeType?: string;
}): string {
  if (/^meme-/i.test(embed.identifier)) return 'Meme';
  if (embed.mimeType === 'image/gif') return 'GIF';
  return 'Image';
}

/**
 * A composer tile for a linked QDN picture. It uploads nothing: on publish its
 * link goes back into the post text, which is where posts read it from.
 */
export function createQdnImageAttachment(embed: QdnImageEmbed) {
  return {
    type: 'gif' as const,
    file: new File([], embed.identifier, {
      type: embed.mimeType || 'image/jpeg',
    }),
    preview: qdnImageResourceUrl(embed),
    qdnImage: embed,
    sourceUrl: embed.link,
  };
}
