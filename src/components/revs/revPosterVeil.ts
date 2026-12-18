/**
 * A Rev's poster is the photo under its text and stickers: until those are
 * known it stays blurred, so a face covered with an emoji never shows bare.
 */
export const REV_POSTER_VEIL = {
  filter: 'blur(14px) brightness(0.8)',
  transform: 'scale(1.2)',
} as const;
