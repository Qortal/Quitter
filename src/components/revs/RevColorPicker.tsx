import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { ButtonBase } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ColorizeIcon from '@mui/icons-material/Colorize';
import { sampleRevColor } from '../../utils/revMedia';
import { REV_EASE_OUT, REV_SPRING } from '../../utils/revMotion';

const LOUPE_GAP = 84;

const dropIn = keyframes({
  from: { opacity: 0, transform: 'translate(-50%, -12px)' },
  to: { opacity: 1, transform: 'translate(-50%, 0)' },
});

const grow = keyframes({
  from: { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 0 },
  to: { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
});

const Surface = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 6,
  touchAction: 'none',
  cursor: 'crosshair',
});

const Hint = styled('div')({
  position: 'absolute',
  left: '50%',
  top: 'max(12px, env(safe-area-inset-top))',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  maxWidth: 'calc(100% - 24px)',
  padding: '6px 6px 6px 14px',
  borderRadius: 999,
  color: '#fff',
  fontSize: 14,
  fontWeight: 650,
  whiteSpace: 'nowrap',
  backgroundColor: 'rgba(0, 0, 0, 0.62)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
  transform: 'translate(-50%, 0)',
  animation: `${dropIn} 0.22s ${REV_EASE_OUT}`,
  '& svg': { fontSize: 18 },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Cancel = styled(ButtonBase)({
  padding: '6px 12px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 700,
  color: '#111',
  backgroundColor: '#fff',
  transition: 'scale 0.14s ease',
  '&:active': { scale: '0.92' },
});

const Loupe = styled('div')({
  position: 'absolute',
  width: 66,
  height: 66,
  borderRadius: '50%',
  border: '4px solid #fff',
  boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.25), 0 8px 22px rgba(0, 0, 0, 0.45)',
  transform: 'translate(-50%, -50%)',
  pointerEvents: 'none',
  animation: `${grow} 0.2s ${REV_SPRING}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Aim = styled('div')({
  position: 'absolute',
  width: 18,
  height: 18,
  borderRadius: '50%',
  border: '2px solid #fff',
  boxShadow: '0 0 0 1.5px rgba(0, 0, 0, 0.45)',
  transform: 'translate(-50%, -50%)',
  pointerEvents: 'none',
});

interface RevColorPickerProps {
  /** Holds the stage, to turn a touch into a point on the Rev. */
  stageAreaRef: RefObject<HTMLElement | null>;
  /** The Rev's photo, framed as on the stage, drawn into a canvas. */
  composite: HTMLCanvasElement;
  onPick: (color: string) => void;
  onCancel: () => void;
}

type Reading = { x: number; y: number; color: string };

/**
 * Pick a colour from the photo: touch or drag over it, and a loupe above the
 * finger shows the colour underneath. Letting go takes it.
 */
export function RevColorPicker({
  stageAreaRef,
  composite,
  onPick,
  onCancel,
}: RevColorPickerProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<number | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  const read = (event: ReactPointerEvent): Reading | null => {
    const surface = surfaceRef.current?.getBoundingClientRect();
    const plane = stageAreaRef.current
      ?.querySelector('[data-rev-stage]')
      ?.getBoundingClientRect();
    if (!surface || !plane || !plane.width || !plane.height) return null;
    // Outside the Rev, the nearest edge of it counts.
    const across = Math.min(
      1,
      Math.max(0, (event.clientX - plane.left) / plane.width)
    );
    const down = Math.min(
      1,
      Math.max(0, (event.clientY - plane.top) / plane.height)
    );
    // The canvas has the stage's shape, so the same fractions place it.
    const color = sampleRevColor(
      composite,
      across * (composite.width - 1),
      down * (composite.height - 1)
    );
    if (!color) return null;
    return {
      x: event.clientX - surface.left,
      y: event.clientY - surface.top,
      color,
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as Element).closest('button')) return;
    pointerRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setReading(read(event));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    // A mouse previews the colour under it before a click.
    if (pointerRef.current === null && event.pointerType !== 'mouse') return;
    if (pointerRef.current !== null && pointerRef.current !== event.pointerId)
      return;
    const next = read(event);
    if (next) setReading(next);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerRef.current !== event.pointerId) return;
    pointerRef.current = null;
    const final = read(event) ?? reading;
    if (final) onPick(final.color);
  };

  // The loupe sits above the finger, or below it near the top.
  const loupeTop =
    reading && reading.y - LOUPE_GAP < 40
      ? reading.y + LOUPE_GAP
      : (reading?.y ?? 0) - LOUPE_GAP;

  return (
    <Surface
      ref={surfaceRef}
      data-testid="rev-color-picker"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        pointerRef.current = null;
        setReading(null);
      }}
    >
      <Hint>
        <ColorizeIcon aria-hidden />
        Touch the photo to pick a colour
        <Cancel onClick={onCancel}>Cancel</Cancel>
      </Hint>
      {reading && (
        <>
          <Aim style={{ left: reading.x, top: reading.y }} aria-hidden />
          <Loupe
            role="img"
            aria-label={`Colour ${reading.color}`}
            style={{
              left: reading.x,
              top: loupeTop,
              backgroundColor: reading.color,
            }}
          />
        </>
      )}
    </Surface>
  );
}
