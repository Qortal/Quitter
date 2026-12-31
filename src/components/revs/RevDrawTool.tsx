import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { ButtonBase, IconButton, Slider } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import UndoIcon from '@mui/icons-material/Undo';
import { REV_STAGE_HEIGHT, REV_STAGE_WIDTH } from '../../constants/revs';
import {
  REV_BRUSHES,
  REV_BRUSH_DEFAULT_SIZE,
  REV_BRUSH_LABELS,
  REV_BRUSH_MAX_SIZE,
  REV_BRUSH_MIN_SIZE,
  addStrokePoint,
  renderStrokes,
  type RevBrush,
  type RevStroke,
} from '../../utils/revDrawing';
import { REV_TEXT_COLORS } from '../../utils/revText';
import { REV_EASE_OUT, REV_SPRING } from '../../utils/revMotion';

const riseIn = keyframes({
  from: { opacity: 0, transform: 'translateY(16px)' },
  to: { opacity: 1, transform: 'none' },
});

const dropIn = keyframes({
  from: { opacity: 0, transform: 'translateY(-16px)' },
  to: { opacity: 1, transform: 'none' },
});

// Buttons shrink a little under the finger.
const pressable = {
  transition: 'scale 0.14s ease',
  '&:active': { scale: '0.92' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
};

const Canvas = styled('canvas')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
});

interface RevDrawCanvasProps {
  strokes: RevStroke[];
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** A published Rev's drawing, being edited: under the strokes. */
  base?: CanvasImageSource | null;
}

/** The drawing on the stage, under the stickers. Redrawn when it changes. */
export function RevDrawCanvas({
  strokes,
  canvasRef,
  base,
}: RevDrawCanvasProps) {
  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    if (context) renderStrokes(context, strokes, 1, base);
  }, [strokes, canvasRef, base]);

  return (
    <Canvas
      ref={canvasRef}
      width={REV_STAGE_WIDTH}
      height={REV_STAGE_HEIGHT}
      aria-hidden
    />
  );
}

const Surface = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 4,
  touchAction: 'none',
  cursor: 'crosshair',
});

const Controls = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  zIndex: 5,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '0 12px',
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'auto' },
  '& .MuiIconButton-root': {
    color: '#fff',
    filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
    ...pressable,
    transition: 'background-color 150ms ease, scale 0.14s ease',
  },
});

// The controls come in from the edges they sit on.
const Top = styled(Controls)({
  top: 0,
  paddingTop: 'max(10px, env(safe-area-inset-top))',
  animation: `${dropIn} 0.22s ${REV_EASE_OUT}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Bottom = styled(Controls)({
  bottom: 0,
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 10,
  paddingBottom: 'max(14px, calc(env(safe-area-inset-bottom) + 10px))',
  background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.45))',
  paddingTop: 24,
  animation: `${riseIn} 0.22s ${REV_EASE_OUT}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Row = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  flexWrap: 'wrap',
  gap: 8,
});

const Done = styled(ButtonBase)({
  marginLeft: 'auto',
  padding: '8px 18px',
  borderRadius: 999,
  fontSize: 16,
  fontWeight: 750,
  color: '#fff',
  textShadow: '0 1px 3px rgba(0, 0, 0, 0.5)',
  ...pressable,
});

const BrushChip = styled(ButtonBase)({
  padding: '6px 13px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 650,
  color: '#fff',
  border: '1.5px solid rgba(255, 255, 255, 0.55)',
  backgroundColor: 'rgba(0, 0, 0, 0.25)',
  '&[aria-pressed="true"]': {
    backgroundColor: '#fff',
    color: '#111',
    borderColor: '#fff',
  },
  ...pressable,
});

// The chosen colour grows with a little spring.
const Swatch = styled(ButtonBase)({
  width: 28,
  height: 28,
  borderRadius: '50%',
  border: '2.5px solid #fff',
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
  '&[aria-pressed="true"]': {
    transform: 'scale(1.18)',
    boxShadow: '0 0 0 2px rgba(0, 0, 0, 0.6), 0 0 0 4px #fff',
  },
  ...pressable,
  transition: `transform 0.24s ${REV_SPRING}, scale 0.14s ease`,
});

const SizeRail = styled('div')({
  position: 'absolute',
  zIndex: 5,
  left: 10,
  top: '22%',
  height: '34%',
  animation: `${riseIn} 0.22s ${REV_EASE_OUT}`,
  '& .MuiSlider-root': { color: '#fff' },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

interface RevDrawToolProps {
  stageAreaRef: RefObject<HTMLElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  strokes: RevStroke[];
  /** A published Rev's drawing, being edited: under the strokes. */
  base?: CanvasImageSource | null;
  onStroke: (stroke: RevStroke) => void;
  onUndo: () => void;
  canUndo: boolean;
  onDone: () => void;
}

/** Draw over the Rev with a pen, marker, neon, or eraser. */
export function RevDrawTool({
  stageAreaRef,
  canvasRef,
  strokes,
  base,
  onStroke,
  onUndo,
  canUndo,
  onDone,
}: RevDrawToolProps) {
  const [brush, setBrush] = useState<RevBrush>('pen');
  const [color, setColor] = useState<string>(REV_TEXT_COLORS[0]);
  const [size, setSize] = useState(REV_BRUSH_DEFAULT_SIZE);
  const liveRef = useRef<{ pointerId: number; stroke: RevStroke } | null>(null);
  const frameRef = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  const toStage = (event: ReactPointerEvent) => {
    const plane = stageAreaRef.current?.querySelector('[data-rev-stage]');
    const box = plane?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return null;
    return {
      x: ((event.clientX - box.left) / box.width) * REV_STAGE_WIDTH,
      y: ((event.clientY - box.top) / box.height) * REV_STAGE_HEIGHT,
    };
  };

  // The stroke being drawn goes straight onto the canvas, once per frame.
  const paintLive = () => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      const context = canvasRef.current?.getContext('2d');
      const live = liveRef.current;
      if (context && live) {
        renderStrokes(context, [...strokesRef.current, live.stroke], 1, base);
      }
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (liveRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = toStage(event);
    if (!point) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    liveRef.current = {
      pointerId: event.pointerId,
      stroke: { brush, color, size, points: [point.x, point.y] },
    };
    paintLive();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (!live || live.pointerId !== event.pointerId) return;
    const point = toStage(event);
    if (!point) return;
    live.stroke = {
      ...live.stroke,
      points: addStrokePoint(live.stroke.points, point.x, point.y),
    };
    paintLive();
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const live = liveRef.current;
    if (!live || live.pointerId !== event.pointerId) return;
    liveRef.current = null;
    if (event.type === 'pointercancel') {
      const context = canvasRef.current?.getContext('2d');
      if (context) renderStrokes(context, strokesRef.current, 1, base);
      return;
    }
    onStroke(live.stroke);
  };

  return (
    <>
      <Surface
        data-testid="rev-draw-surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      />
      <Top>
        <IconButton aria-label="Undo" onClick={onUndo} disabled={!canUndo}>
          <UndoIcon />
        </IconButton>
        <Done onClick={onDone}>Done</Done>
      </Top>
      <SizeRail>
        <Slider
          orientation="vertical"
          aria-label="Brush size"
          min={REV_BRUSH_MIN_SIZE}
          max={REV_BRUSH_MAX_SIZE}
          value={size}
          onChange={(_, value) => setSize(value as number)}
        />
      </SizeRail>
      <Bottom>
        <Row role="group" aria-label="Brush">
          {REV_BRUSHES.map((item) => (
            <BrushChip
              key={item}
              aria-pressed={brush === item}
              onClick={() => setBrush(item)}
            >
              {REV_BRUSH_LABELS[item]}
            </BrushChip>
          ))}
        </Row>
        {brush !== 'eraser' && (
          <Row role="group" aria-label="Brush colour">
            {REV_TEXT_COLORS.map((swatch) => (
              <Swatch
                key={swatch}
                aria-label={`Colour ${swatch}`}
                aria-pressed={color === swatch}
                onClick={() => setColor(swatch)}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </Row>
        )}
      </Bottom>
    </>
  );
}
