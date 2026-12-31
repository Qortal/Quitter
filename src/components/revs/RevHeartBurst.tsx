import { useId, type CSSProperties } from 'react';
import { keyframes, styled } from '@mui/system';

/** How long a burst stays on screen. */
export const REV_HEART_BURST_MS = 950;

const HEART_PATH =
  'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

const SPARKS = 8;

const pop = keyframes({
  '0%': {
    opacity: 0,
    transform: 'translate(-50%, -50%) rotate(var(--tilt)) scale(0)',
  },
  '14%': {
    opacity: 1,
    transform: 'translate(-50%, -50%) rotate(var(--tilt)) scale(1.3)',
  },
  '26%': { transform: 'translate(-50%, -50%) rotate(var(--tilt)) scale(0.9)' },
  '38%': { transform: 'translate(-50%, -50%) rotate(var(--tilt)) scale(1.07)' },
  '50%': { transform: 'translate(-50%, -50%) rotate(var(--tilt)) scale(1)' },
  '76%': {
    opacity: 1,
    transform: 'translate(-50%, -60%) rotate(var(--tilt)) scale(1)',
  },
  '100%': {
    opacity: 0,
    transform: 'translate(-50%, -165%) rotate(var(--tilt)) scale(0.5)',
  },
});

const ring = keyframes({
  '0%': { opacity: 0.85, transform: 'translate(-50%, -50%) scale(0.3)' },
  '100%': { opacity: 0, transform: 'translate(-50%, -50%) scale(1.9)' },
});

const spark = keyframes({
  '0%': {
    opacity: 0,
    transform:
      'translate(-50%, -50%) rotate(var(--angle)) translateY(-26px) scale(1)',
  },
  '20%': { opacity: 1 },
  '100%': {
    opacity: 0,
    transform:
      'translate(-50%, -50%) rotate(var(--angle)) translateY(var(--reach)) scale(0.2)',
  },
});

const fade = keyframes({
  '0%': { opacity: 0 },
  '20%': { opacity: 1 },
  '75%': { opacity: 1 },
  '100%': { opacity: 0 },
});

const Burst = styled('div')({
  position: 'absolute',
  zIndex: 5,
  width: 0,
  height: 0,
  pointerEvents: 'none',
  '& > *': { position: 'absolute', left: 0, top: 0 },
});

const Heart = styled('svg')({
  width: 112,
  height: 112,
  filter: 'drop-shadow(0 6px 18px rgba(255, 45, 85, 0.45))',
  animation: `${pop} ${REV_HEART_BURST_MS}ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards`,
  '@media (prefers-reduced-motion: reduce)': {
    transform: 'translate(-50%, -50%)',
    animation: `${fade} ${REV_HEART_BURST_MS}ms linear forwards`,
  },
});

// A Rev's own like emoji, in place of the heart.
const Emoji = styled('span')({
  fontSize: 96,
  lineHeight: 1,
  filter: 'drop-shadow(0 6px 18px rgba(0, 0, 0, 0.35))',
  animation: `${pop} ${REV_HEART_BURST_MS}ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards`,
  '@media (prefers-reduced-motion: reduce)': {
    transform: 'translate(-50%, -50%)',
    animation: `${fade} ${REV_HEART_BURST_MS}ms linear forwards`,
  },
});

const Ring = styled('span')({
  width: 120,
  height: 120,
  borderRadius: '50%',
  border: '3px solid rgba(255, 255, 255, 0.85)',
  opacity: 0,
  animation: `${ring} 520ms 60ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards`,
  '@media (prefers-reduced-motion: reduce)': { display: 'none' },
});

const Spark = styled('span')({
  width: 9,
  height: 9,
  borderRadius: '50%',
  opacity: 0,
  animation: `${spark} 560ms 90ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards`,
  '@media (prefers-reduced-motion: reduce)': { display: 'none' },
});

const SPARK_COLORS = ['#ff4d6d', '#ffb347', '#ffffff', '#ff7aa2'];

export interface RevHeartBurstItem {
  id: number;
  /** Where the double tap landed, in px from the Rev's top left. */
  x: number;
  y: number;
  /** A little tilt, so repeated taps don't look stamped. */
  tilt: number;
  /** The Rev's own like emoji; a heart when missing. */
  emoji?: string;
}

function HeartBurst({ burst }: { burst: RevHeartBurstItem }) {
  const gradient = `rev-heart-${useId().replace(/:/g, '')}`;
  return (
    <Burst
      data-testid="rev-heart-burst"
      style={
        {
          left: burst.x,
          top: burst.y,
          '--tilt': `${burst.tilt}deg`,
        } as CSSProperties
      }
    >
      <Ring />
      {Array.from({ length: SPARKS }, (_, index) => (
        <Spark
          key={index}
          style={
            {
              backgroundColor: SPARK_COLORS[index % SPARK_COLORS.length],
              '--angle': `${(360 / SPARKS) * index + burst.tilt}deg`,
              '--reach': `${-(70 + (index % 3) * 14)}px`,
            } as CSSProperties
          }
        />
      ))}
      {burst.emoji ? (
        <Emoji aria-hidden>{burst.emoji}</Emoji>
      ) : (
        <Heart viewBox="0 0 24 24" aria-hidden>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff6a88" />
              <stop offset="55%" stopColor="#ff2d55" />
              <stop offset="100%" stopColor="#e0004d" />
            </linearGradient>
          </defs>
          <path d={HEART_PATH} fill={`url(#${gradient})`} />
        </Heart>
      )}
    </Burst>
  );
}

/** Hearts (or the Rev's own emoji) that pop where it was double-tapped. */
export function RevHeartBursts({ bursts }: { bursts: RevHeartBurstItem[] }) {
  return (
    <>
      {bursts.map((burst) => (
        <HeartBurst key={burst.id} burst={burst} />
      ))}
    </>
  );
}
