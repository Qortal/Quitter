import {
  fetchQTubeMetadata,
  findQTubeLinks,
  type QTubeVideoRef,
} from './qtubeLinks';

/**
 * A pasted link the composer attaches as the post's video: a Q-Tube video.
 * Subscreen titles and Q-Tube's other pages are cards (see CardEmbeds).
 */
export type PastedVideoLink = {
  source: 'qtube';
  url: string;
  ref: QTubeVideoRef;
};

export function findPastedVideoLink(text: string): PastedVideoLink | null {
  const found = findQTubeLinks(text).map((item) => ({
    source: 'qtube' as const,
    url: item.url,
    ref: item.ref,
  }));
  if (found.length === 0) return null;
  found.sort((left, right) => text.indexOf(left.url) - text.indexOf(right.url));
  return found[0];
}

export function fetchPastedVideoMetadata(
  link: PastedVideoLink
): Promise<QTubeVideoRef | null> {
  return fetchQTubeMetadata(link.ref);
}
