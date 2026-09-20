import {
  fetchSubscreenPlayable,
  findSubscreenLinks,
  type SubscreenTitleRef,
} from './subscreenLinks';
import {
  fetchQTubeMetadata,
  findQTubeLinks,
  type QTubeVideoRef,
} from './qtubeLinks';

export type PastedVideoLink =
  | { source: 'qtube'; url: string; ref: QTubeVideoRef }
  | { source: 'subscreen'; url: string; ref: SubscreenTitleRef };

export function findPastedVideoLink(text: string): PastedVideoLink | null {
  const found: PastedVideoLink[] = [
    ...findQTubeLinks(text).map((item) => ({
      source: 'qtube' as const,
      url: item.url,
      ref: item.ref,
    })),
    ...findSubscreenLinks(text).map((item) => ({
      source: 'subscreen' as const,
      url: item.url,
      ref: item.ref,
    })),
  ];

  if (found.length === 0) {
    return null;
  }

  found.sort((left, right) => text.indexOf(left.url) - text.indexOf(right.url));
  return found[0];
}

export async function fetchPastedVideoMetadata(
  link: PastedVideoLink
): Promise<QTubeVideoRef | null> {
  return link.source === 'qtube'
    ? fetchQTubeMetadata(link.ref)
    : fetchSubscreenPlayable(link.ref);
}

export function pastedVideoLabel(source: PastedVideoLink['source']): string {
  return source === 'subscreen' ? 'Subscreen video' : 'Q-Tube video';
}
