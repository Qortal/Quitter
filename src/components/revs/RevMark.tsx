import { keyframes, styled } from '@mui/material/styles';
import type { HTMLAttributes, MouseEvent } from 'react';

// A recording light: lit, then dimming slowly, then lit again.
const beep = keyframes({
  '0%, 100%': {
    opacity: 1,
    boxShadow:
      'inset 0 -0.06em 0.08em rgba(120, 0, 0, 0.55), 0 0 0.12em 0.05em rgba(255, 52, 52, 0.95), 0 0 0.45em 0.12em rgba(255, 52, 52, 0.55)',
  },
  '55%': {
    opacity: 0.38,
    boxShadow:
      'inset 0 -0.06em 0.08em rgba(120, 0, 0, 0.55), 0 0 0 0 rgba(255, 52, 52, 0), 0 0 0 0 rgba(255, 52, 52, 0)',
  },
});

// Everything is in em, so it stays sharp at any size the font is set to.
const Pill = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.42em',
  flexShrink: 0,
  height: '1.9em',
  padding: '0 0.78em 0 0.62em',
  borderRadius: 999,
  boxSizing: 'border-box',
  fontSize: 'var(--rev-mark-size, 12px)',
  fontWeight: 900,
  lineHeight: 1,
  letterSpacing: '0.09em',
  textTransform: 'uppercase',
  color: '#2a1c04',
  // A soft shine across the top of the gold.
  background:
    'linear-gradient(180deg, rgba(255, 255, 255, 0.45) 0%, rgba(255, 255, 255, 0.08) 46%, rgba(0, 0, 0, 0) 54%), linear-gradient(135deg, #f7e2a1 0%, #e6bf62 42%, #d3a548 70%, #b98a33 100%)',
  boxShadow:
    'inset 0 0.06em 0 rgba(255, 255, 255, 0.7), inset 0 -0.08em 0 rgba(110, 74, 12, 0.35), 0 0 0 0.06em rgba(122, 86, 20, 0.55), 0 0.12em 0.5em rgba(212, 172, 79, 0.35)',
  textShadow: '0 0.06em 0 rgba(255, 245, 210, 0.55)',
  userSelect: 'none',
  WebkitFontSmoothing: 'antialiased',
  // As a button (it opens All Revs): no button look of its own.
  border: 0,
  margin: 0,
  fontFamily: 'inherit',
  'button&': {
    cursor: 'pointer',
    transition: 'transform 160ms ease, filter 160ms ease',
    '@media (hover: hover)': {
      '&:hover': { filter: 'brightness(1.07)', transform: 'scale(1.04)' },
    },
    '&:active': { transform: 'scale(0.95)' },
    '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2 },
  },
  '& .dot': {
    width: '0.78em',
    height: '0.78em',
    flexShrink: 0,
    borderRadius: '50%',
    background:
      'radial-gradient(circle at 34% 30%, #ffc2b8 0%, #ff4a3d 32%, #e3120b 68%, #9e0905 100%)',
    animation: `${beep} 2.2s ease-in-out infinite`,
  },
  '& .word': {
    // Caps sit a touch low in most fonts; this centres them on the dot.
    transform: 'translateY(0.03em)',
    marginRight: '-0.09em',
  },
  '@media (prefers-reduced-motion: reduce)': {
    '& .dot': { animation: 'none' },
  },
});

type RevMarkProps = Omit<HTMLAttributes<HTMLElement>, 'onClick'> & {
  /** Font size in px; the pill is about twice as tall. */
  size?: number;
  /** Given, the mark is a button that opens All Revs. */
  onOpenAll?: (event: MouseEvent<HTMLElement>) => void;
};

/** Torq's Rev mark: a gold "REV" pill with a red light slowly beeping. */
export function RevMark({
  size = 12,
  style,
  onOpenAll,
  ...rest
}: RevMarkProps) {
  const button = onOpenAll
    ? ({
        as: 'button',
        type: 'button',
        'aria-label': 'All Revs',
        title: 'All Revs',
        onClick: onOpenAll,
      } as const)
    : {};
  return (
    <Pill
      data-rev-mark
      style={{ ['--rev-mark-size' as string]: `${size}px`, ...style }}
      {...rest}
      {...button}
    >
      <span className="dot" aria-hidden />
      <span className="word">Rev</span>
    </Pill>
  );
}
