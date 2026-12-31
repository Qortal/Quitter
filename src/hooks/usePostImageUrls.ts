import { useEffect, useMemo } from 'react';
import {
  holdPostImageUrls,
  shownPostImageUrl,
} from '../utils/postImageObjectUrls';

/**
 * The URLs a card shows its pictures with, each once. Pictures stored in
 * the post come as shared blob: URLs, kept while the card is mounted.
 * Pass the same array while the pictures don't change.
 */
export function usePostImageUrls(images: readonly unknown[]): string[] {
  const urls = useMemo(
    () =>
      Array.from(
        new Set(images.map(shownPostImageUrl).filter((url) => url.length > 0))
      ),
    [images]
  );
  useEffect(() => holdPostImageUrls(urls), [urls]);
  return urls;
}
