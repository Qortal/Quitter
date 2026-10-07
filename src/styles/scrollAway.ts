import type { CSSObject } from '@mui/system';

/** The phone layout, where every page header slips away. */
export const PHONE_LAYOUT_MEDIA = '@media (max-width: 1000px)';

/**
 * A pinned header that slips up while you read down the page and comes
 * back as you scroll up, with the Home header's motion. It follows
 * `data-hidden`, which ScrollAwayHeader sets. Given a media query, it only
 * moves there and stays put elsewhere.
 */
export function scrollAwayHeader(media?: string): CSSObject {
  const motion: CSSObject = {
    transition: 'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1)',
    '&[data-hidden="true"]': {
      // Far enough that the shadow goes too.
      transform: 'translateY(calc(-100% - 12px))',
      transition: 'transform 200ms cubic-bezier(0.4, 0, 1, 1)',
      pointerEvents: 'none',
    },
  };
  return {
    ...(media ? { [media]: motion } : motion),
    '@media (prefers-reduced-motion: reduce)': {
      '&, &[data-hidden="true"]': { transition: 'none' },
    },
  };
}
