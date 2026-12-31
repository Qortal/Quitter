import { alpha, type Theme } from '@mui/material/styles';
import { blend, keyframes, type CSSObject } from '@mui/system';
import { HOVER_MEDIA } from './pressable';

/** The size of Qortal GO's round bottom buttons, which these match. */
export const GLASS_BUTTON_SIZE = 54;

/**
 * Qortal GO's round button, for Torq's floating buttons on a phone (post,
 * scroll to top, menu, back): the page's card colour, a hairline edge, and a
 * soft shadow. The fill is solid, so the page never shows through it.
 * `accent` gives it GO's selected look, tinted with the theme colour.
 */
export function glassButton(theme: Theme, accent = false) {
  const dark = theme.palette.mode === 'dark';
  const primary = theme.palette.primary.main;
  const paper = theme.palette.background.paper;
  const fill = accent ? blend(paper, primary, dark ? 0.24 : 0.16) : paper;
  const hoverFill = accent
    ? blend(paper, primary, dark ? 0.32 : 0.22)
    : blend(paper, theme.palette.text.primary, dark ? 0.08 : 0.05);
  return {
    width: GLASS_BUTTON_SIZE,
    height: GLASS_BUTTON_SIZE,
    borderRadius: '50%',
    color: accent ? primary : theme.palette.text.secondary,
    backgroundColor: fill,
    border: `1px solid ${
      accent
        ? alpha(primary, 0.55)
        : alpha(theme.palette.text.primary, dark ? 0.12 : 0.1)
    }`,
    boxShadow: dark
      ? '0 6px 16px rgba(0, 0, 0, 0.45)'
      : '0 6px 16px rgba(15, 20, 30, 0.16)',
    '& .MuiSvgIcon-root': { fontSize: 26 },
    // IconButton and Fab clear the fill under :hover on touch screens, and
    // Android keeps :hover after a tap: the button would turn see-through.
    '&:hover': { backgroundColor: fill },
    [HOVER_MEDIA]: { '&:hover': { backgroundColor: hoverFill } },
    // Shrinks under the finger, apart from the motion that parks it.
    '&:active': { scale: '0.92' },
    '&.Mui-disabled': {
      color: theme.palette.text.disabled,
      backgroundColor: paper,
    },
    '@media (prefers-reduced-motion: reduce)': {
      '&:active': { scale: 'none' },
    },
  };
}

/** GO's unread dot: small, ringed in the button's own colour. */
export function glassButtonDot(theme: Theme) {
  return {
    '& .MuiBadge-dot': {
      width: 9,
      height: 9,
      minWidth: 9,
      borderRadius: '50%',
      backgroundColor: theme.palette.primary.main,
      boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
    },
  };
}

/** As the Home and Discover headers, which hide at the same moment. */
export const FLOATING_SHOW_EASE = 'cubic-bezier(0.2, 0.9, 0.25, 1)';
const FLOATING_HIDE_EASE = 'cubic-bezier(0.4, 0, 1, 1)';
/** A hidden button sits this much lower and smaller where it rests. */
const AWAY = 'translate3d(0, 14px, 0) scale(0.82)';
// A press and a change of colour keep their own pace while a button moves.
const PRESS =
  'scale 120ms ease, background-color 160ms ease, border-color 160ms ease, color 160ms ease';

export interface FloatingMotionOptions {
  /** Where the button rests while shown, as a transform. */
  rest?: string;
  /** How long it waits before coming in, so a stack rises from the bottom. */
  delayMs?: number;
  /** Gone at once with no fade, e.g. as the keyboard resizes the page. */
  instant?: boolean;
  /** Timing of a move between two shown places. */
  move?: string;
}

/**
 * How a floating button comes and goes: it grows and fades in where it
 * rests, so no button ever slides through another. Shown ones come in one
 * after another (`delayMs`); hidden ones all go together, and can't be
 * tapped or reached with the keyboard while away.
 */
export function floatingMotion(
  shown: boolean,
  {
    rest = 'none',
    delayMs = 0,
    instant = false,
    move = `260ms ${FLOATING_SHOW_EASE}`,
  }: FloatingMotionOptions = {}
): CSSObject {
  const away = rest === 'none' ? AWAY : `${rest} ${AWAY}`;
  const delay = `${delayMs}ms`;
  const show = `transform ${move} ${delay}, opacity 180ms linear ${delay}, visibility 0s linear ${delay}`;
  const hide = `transform 180ms ${FLOATING_HIDE_EASE}, opacity 140ms linear, visibility 0s linear 180ms`;
  return {
    transform: shown ? rest : away,
    opacity: shown ? 1 : 0,
    visibility: shown ? 'visible' : 'hidden',
    pointerEvents: shown ? 'auto' : 'none',
    transition: instant ? 'none' : `${shown ? show : hide}, ${PRESS}`,
    willChange: 'transform, opacity',
    // Only a fade: nothing moves or grows.
    '@media (prefers-reduced-motion: reduce)': {
      transform: rest,
      transition: instant
        ? 'none'
        : shown
          ? `opacity 120ms linear ${delay}, visibility 0s linear ${delay}`
          : 'opacity 120ms linear, visibility 0s linear 120ms',
    },
  };
}

const floatIn = keyframes({
  from: { opacity: 0, scale: '0.82', translate: '0 14px' },
});

/**
 * The first time the buttons show, they grow in one after another. It uses
 * scale and translate, so it adds to the transform that parks a button.
 */
export function floatingEntrance(delayMs = 0): CSSObject {
  return {
    animation: `${floatIn} 260ms ${FLOATING_SHOW_EASE} ${delayMs}ms backwards`,
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  };
}
