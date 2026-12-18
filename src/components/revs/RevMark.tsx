import { keyframes, styled } from '@mui/material/styles';
import type { HTMLAttributes, MouseEvent } from 'react';

// A live light: the dot stays lit while a soft ring spreads from it and
// fades, as a broadcast badge's does. No flashing.
const ripple = keyframes({
  '0%': { transform: 'scale(1)', opacity: 0.55 },
  '70%, 100%': { transform: 'scale(2.6)', opacity: 0 },
});

// Everything is in em, so it stays sharp at any size the font is set to.
const Pill = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.5em',
  flexShrink: 0,
  height: '1.85em',
  padding: '0 0.75em 0 0.66em',
  borderRadius: 999,
  boxSizing: 'border-box',
  fontSize: 'var(--rev-mark-size, 12px)',
  fontWeight: 700,
  lineHeight: 1,
  letterSpacing: '0.13em',
  textTransform: 'uppercase',
  // Dark glass with a fine gold edge: reads on light and dark pages, and
  // over a photo.
  color: '#f1d28a',
  backgroundColor: 'rgba(16, 16, 19, 0.88)',
  backdropFilter: 'blur(6px)',
  WebkitBackdropFilter: 'blur(6px)',
  boxShadow:
    'inset 0 0 0 0.075em rgba(232, 196, 112, 0.5), 0 0.08em 0.35em rgba(0, 0, 0, 0.28)',
  userSelect: 'none',
  WebkitFontSmoothing: 'antialiased',
  fontFeatureSettings: "'cpsp' 1",
  // As a button (it opens All Revs): no button look of its own.
  border: 0,
  margin: 0,
  fontFamily: 'inherit',
  'button&': {
    cursor: 'pointer',
    transition: 'box-shadow 160ms ease, background-color 160ms ease',
    '@media (hover: hover)': {
      '&:hover': {
        backgroundColor: 'rgba(28, 28, 32, 0.92)',
        boxShadow:
          'inset 0 0 0 0.075em rgba(240, 208, 130, 0.85), 0 0.08em 0.35em rgba(0, 0, 0, 0.28)',
      },
    },
    '&:active': { transform: 'scale(0.97)' },
    '&:focus-visible': { outline: '2px solid #f1d28a', outlineOffset: 2 },
  },
  '& .dot': {
    position: 'relative',
    width: '0.5em',
    height: '0.5em',
    flexShrink: 0,
    borderRadius: '50%',
    backgroundColor: '#ff3b30',
    boxShadow: '0 0 0.25em rgba(255, 59, 48, 0.6)',
  },
  '& .dot::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    borderRadius: '50%',
    backgroundColor: '#ff3b30',
    animation: `${ripple} 2.4s cubic-bezier(0.2, 0.6, 0.3, 1) infinite`,
  },
  '& .word': {
    // Caps sit a touch low in most fonts; this centres them on the dot.
    transform: 'translateY(0.02em)',
    // The tracking after the last letter would push it off centre.
    marginRight: '-0.13em',
  },
  '@media (prefers-reduced-motion: reduce)': {
    '& .dot::after': { animation: 'none', opacity: 0 },
  },
});

type RevMarkProps = Omit<HTMLAttributes<HTMLElement>, 'onClick'> & {
  /** Font size in px; the pill is about twice as tall. */
  size?: number;
  /** Given, the mark is a button that opens All Revs. */
  onOpenAll?: (event: MouseEvent<HTMLElement>) => void;
};

/**
 * Torq's Rev mark: "REV" in gold on a dark pill, beside a live red light
 * whose ring slowly spreads.
 */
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
