import { alpha } from '@mui/material/styles';
import type { CSSObject } from '@mui/system';
import { REV_GOLD, REV_GOLD_DARK, REV_GOLD_LIGHT } from '../../styles/revRing';

/** SuperLikes share the Revs gold, so Torq has one gold. */
export const SUPER_GOLD = REV_GOLD;
export const SUPER_GOLD_LIGHT = REV_GOLD_LIGHT;
export const SUPER_GOLD_DARK = REV_GOLD_DARK;

/** Material's and the system's theme types both fit. */
type ThemeMode = { palette: { mode: string; primary?: { main: string } } };

/** Gold that reads as text on either theme. */
export function superGoldText(theme: ThemeMode): string {
  return theme.palette.mode === 'dark' ? '#e6c56f' : '#9a731d';
}

export const SUPER_GOLD_GRADIENT = `linear-gradient(135deg, ${SUPER_GOLD_LIGHT} 0%, #e2c06a 38%, ${SUPER_GOLD} 70%, #c39a48 100%)`;

const FRAME_IN = 'torqSuperLikeFrameIn';
const FRAME_SHINE = 'torqSuperLikeShine';

/**
 * The gold edge of a SuperLiked post card: along the bottom, round both
 * bottom corners, fading out a little way up the sides. The card marks itself
 * with data-superliked; data-superlike-shine plays a brief glow when a new
 * one lands. A reply that carries a SuperLike's message is data-superlike-reply.
 */
export function superLikedCardRules(theme: ThemeMode): CSSObject {
  const dark = theme.palette.mode === 'dark';
  const restShadow = `0 1px 3px rgba(0, 0, 0, 0.06), 0 12px 22px -18px ${alpha(SUPER_GOLD, dark ? 0.9 : 0.85)}`;
  const fade =
    'linear-gradient(to top, #000 0, #000 14px, rgba(0, 0, 0, 0.35) 30px, transparent 52px)';
  return {
    [`@keyframes ${FRAME_IN}`]: {
      from: { opacity: 0 },
      to: { opacity: dark ? 0.85 : 0.95 },
    },
    [`@keyframes ${FRAME_SHINE}`]: {
      '0%': { boxShadow: restShadow },
      '35%': {
        boxShadow: `0 1px 3px rgba(0, 0, 0, 0.06), 0 14px 30px -12px ${alpha(SUPER_GOLD, 0.95)}`,
      },
      '100%': { boxShadow: restShadow },
    },
    '&[data-superliked]': {
      // The edge is drawn over the card's own border, which paint
      // containment would clip. SuperLiked cards are few, so they skip it.
      contentVisibility: 'visible',
      boxShadow: restShadow,
    },
    '&[data-superliked]::after': {
      content: '""',
      position: 'absolute',
      inset: -1,
      borderRadius: 'inherit',
      border: `1.5px solid ${SUPER_GOLD}`,
      pointerEvents: 'none',
      WebkitMaskImage: fade,
      maskImage: fade,
      opacity: dark ? 0.85 : 0.95,
      animation: `${FRAME_IN} 600ms ease-out both`,
    },
    '&[data-superlike-shine]': {
      animation: `${FRAME_SHINE} 1400ms ease-out`,
    },
    // A reply that is a SuperLike's message: a light gold wash and edge.
    '&[data-superlike-reply]': {
      backgroundImage: `linear-gradient(${alpha(SUPER_GOLD, dark ? 0.07 : 0.06)}, ${alpha(SUPER_GOLD, dark ? 0.07 : 0.06)})`,
      borderColor: alpha(SUPER_GOLD, dark ? 0.4 : 0.45),
    },
    // A reply whose comment carries a tip that checks out: the same light
    // wash in the primary colour (tips aren't SuperLikes).
    ...(theme.palette.primary?.main
      ? {
          '&[data-tip-reply]': {
            backgroundImage: `linear-gradient(${alpha(theme.palette.primary.main, dark ? 0.08 : 0.07)}, ${alpha(theme.palette.primary.main, dark ? 0.08 : 0.07)})`,
            borderColor: alpha(theme.palette.primary.main, dark ? 0.4 : 0.45),
          },
        }
      : {}),
    '@media (hover: hover) and (pointer: fine)': {
      '&[data-superliked]:hover': {
        boxShadow: `${
          dark
            ? '0 4px 12px rgba(0, 0, 0, 0.3)'
            : '0 4px 12px rgba(0, 0, 0, 0.1)'
        }, 0 12px 24px -16px ${alpha(SUPER_GOLD, 0.95)}`,
      },
    },
    '@media (prefers-reduced-motion: reduce)': {
      '&[data-superliked]::after, &[data-superlike-shine]': {
        animation: 'none',
      },
    },
  };
}
