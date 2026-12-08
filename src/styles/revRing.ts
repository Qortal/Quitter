/**
 * The gold Rev ring around avatars. Any avatar (or avatar button) marked
 * data-rev-ring="new" gets a soft gold ring that wavers a little, a glint
 * turning slowly round it and a faint glow breathing; "seen" gets a still,
 * dimmer gold. The ring sits outside the avatar with a see-through gap, so
 * it works on any background, and nothing around it moves.
 *
 * Only rotate, scale, and opacity animate, which phones (GO) run on the
 * compositor. Reduced motion stills it.
 */
import type { CSSObject } from '@mui/system';

/** The Revs gold, for marks that aren't rings, such as calendar days. */
export const REV_GOLD = '#d4ac4f';
export const REV_GOLD_LIGHT = '#f1d993';
export const REV_GOLD_DARK = '#8f6a1f';
/**
 * An unfinished Rev kept on this device: the same orange on every theme
 * (their accents are all blues), with dark words on it for contrast.
 */
export const REV_DRAFT_ORANGE = '#ff9500';

export const REV_RING_SPIN = 'torqRevRingSpin';
export const REV_RING_WAVER = 'torqRevRingWaver';
export const REV_RING_GLOW = 'torqRevRingGlow';

/** Soft gold with one gentle glint. */
const GOLD =
  'conic-gradient(from 0deg, #f7e3a1, #e2c06a 14%, #cfa752 30%, #c39a48 46%, #dcbb6b 62%, #f1d993 76%, #d6b25c 90%, #f7e3a1)';

const GAP = 'var(--rev-ring-gap, 2px)';
const WIDTH = 'var(--rev-ring-width, 2px)';
const OUTSIDE = `calc(-1 * (${GAP} + ${WIDTH}))`;
// Keeps only the outer band of a circle: the ring itself.
const BAND = `radial-gradient(farthest-side, transparent calc(100% - ${WIDTH} - 0.6px), #000 calc(100% - ${WIDTH}))`;

/** The keyframes, once, in the global styles. */
export const revRingKeyframes: CSSObject = {
  [`@keyframes ${REV_RING_SPIN}`]: {
    from: { rotate: '0deg' },
    to: { rotate: '360deg' },
  },
  [`@keyframes ${REV_RING_WAVER}`]: {
    from: { scale: '1' },
    to: { scale: '1.025' },
  },
  [`@keyframes ${REV_RING_GLOW}`]: {
    from: { opacity: 0.08 },
    to: { opacity: 0.32 },
  },
};

/**
 * Ring rules for an element that may carry data-rev-ring. It needs
 * `position: relative` and a round shape; an avatar's own picture is kept
 * round while the ring draws outside it.
 */
export function revRingRules(): CSSObject {
  return {
    '&[data-rev-ring]': {
      overflow: 'visible',
      '& > img': { borderRadius: 'inherit' },
    },
    '&[data-rev-ring]::before': {
      content: '""',
      position: 'absolute',
      inset: OUTSIDE,
      borderRadius: '50%',
      background: GOLD,
      WebkitMask: BAND,
      mask: BAND,
      pointerEvents: 'none',
      transition: 'opacity 0.4s ease',
    },
    '&[data-rev-ring="new"]::before': {
      opacity: 0.9,
      animation: `${REV_RING_SPIN} 14s linear infinite, ${REV_RING_WAVER} 3.4s ease-in-out infinite alternate`,
      willChange: 'rotate, scale',
    },
    '&[data-rev-ring="new"]::after': {
      content: '""',
      position: 'absolute',
      inset: OUTSIDE,
      borderRadius: '50%',
      boxShadow: '0 0 5px rgba(232, 196, 104, 0.7)',
      opacity: 0.2,
      animation: `${REV_RING_GLOW} 3.4s ease-in-out infinite alternate`,
      pointerEvents: 'none',
    },
    // Watched: still gold, but quieter.
    '&[data-rev-ring="seen"]::before': { opacity: 0.38 },
    '@media (prefers-reduced-motion: reduce)': {
      '&[data-rev-ring]::before, &[data-rev-ring]::after': {
        animation: 'none',
      },
    },
  };
}

/** For the global styles: every avatar can carry a ring. */
export function revRingGlobalStyles(): CSSObject {
  return {
    ...revRingKeyframes,
    '.MuiAvatar-root': revRingRules(),
  };
}
