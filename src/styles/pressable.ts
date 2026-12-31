import type { KeyboardEvent } from 'react';
import { alpha } from '@mui/material/styles';
import type { CSSObject, Theme } from '@mui/system';

/**
 * Hover styles go under this, for a mouse only. A tap leaves :hover stuck
 * on Android WebViews, and some of them claim to hover.
 */
export const HOVER_MEDIA = '@media (hover: hover) and (pointer: fine)';

interface PressableOptions {
  /** What a mouse over the row changes, such as its background. */
  hover?: CSSObject;
  /** Background under a finger or a held mouse button. */
  pressedTint?: string;
}

/**
 * Feedback for a tappable row: a hover tint for a mouse, and for a finger a
 * pressed tint that shows at once with a small give.
 */
export function pressable(
  theme: Theme,
  { hover, pressedTint }: PressableOptions = {}
): CSSObject {
  const dark = theme.palette.mode === 'dark';
  return {
    transition:
      'background-color 0.2s ease, border-color 0.2s ease, transform 0.2s ease, scale 0.2s ease',
    [HOVER_MEDIA]: { '&:hover': hover },
    '&:active': {
      backgroundColor:
        pressedTint ?? alpha(theme.palette.text.primary, dark ? 0.1 : 0.07),
      // Only the give eases in; the tint has to show before a quick tap ends.
      transition: 'scale 0.1s ease-out',
    },
    '@media (prefers-reduced-motion: no-preference)': {
      '&:active': { scale: '0.985' },
    },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: -2,
    },
  };
}

/** Enter or Space on a row that acts as a button. */
export function pressOnKey(action: () => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    action();
  };
}
