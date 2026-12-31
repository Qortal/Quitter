/**
 * The drawing pen. Strokes are kept as points on the 1080 × 1920 stage, so
 * each one can be undone, and drawn into a transparent PNG when the Rev is
 * posted. The editor's live canvas and the posted picture use the same code.
 */
import { REV_STAGE_HEIGHT, REV_STAGE_WIDTH } from '../constants/revs';

export const REV_BRUSHES = ['pen', 'marker', 'neon', 'eraser'] as const;
export type RevBrush = (typeof REV_BRUSHES)[number];

export const REV_BRUSH_LABELS: Record<RevBrush, string> = {
  pen: 'Pen',
  marker: 'Marker',
  neon: 'Neon',
  eraser: 'Eraser',
};

export const REV_BRUSH_MIN_SIZE = 6;
export const REV_BRUSH_MAX_SIZE = 90;
export const REV_BRUSH_DEFAULT_SIZE = 22;

export interface RevStroke {
  brush: RevBrush;
  color: string;
  /** Line width in stage pixels. */
  size: number;
  /** x, y, x, y, … in stage pixels. */
  points: number[];
}

/** Drops points closer than `gap` to the last kept one, so strokes stay small. */
export function addStrokePoint(
  points: number[],
  x: number,
  y: number,
  gap = 2
): number[] {
  const count = points.length;
  if (count >= 2) {
    const dx = x - points[count - 2];
    const dy = y - points[count - 1];
    if (dx * dx + dy * dy < gap * gap) return points;
  }
  return [...points, Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function tracePath(context: CanvasRenderingContext2D, points: number[]) {
  context.beginPath();
  context.moveTo(points[0], points[1]);
  if (points.length === 2) {
    // A dot: a tiny segment so round caps draw it.
    context.lineTo(points[0] + 0.01, points[1]);
    return;
  }
  // Smooth through midpoints, so a quick stroke is not a chain of corners.
  for (let index = 2; index < points.length - 2; index += 2) {
    const midX = (points[index] + points[index + 2]) / 2;
    const midY = (points[index + 1] + points[index + 3]) / 2;
    context.quadraticCurveTo(points[index], points[index + 1], midX, midY);
  }
  context.lineTo(points[points.length - 2], points[points.length - 1]);
}

function drawStroke(context: CanvasRenderingContext2D, stroke: RevStroke) {
  if (stroke.points.length < 2) return;
  context.save();
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.globalCompositeOperation =
    stroke.brush === 'eraser' ? 'destination-out' : 'source-over';
  switch (stroke.brush) {
    case 'marker':
      context.globalAlpha = 0.45;
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.size * 2.2;
      tracePath(context, stroke.points);
      context.stroke();
      break;
    case 'neon':
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.size;
      context.shadowColor = stroke.color;
      context.shadowBlur = stroke.size * 1.6;
      tracePath(context, stroke.points);
      context.stroke();
      context.shadowBlur = 0;
      context.strokeStyle = '#ffffff';
      context.lineWidth = stroke.size * 0.4;
      tracePath(context, stroke.points);
      context.stroke();
      break;
    default:
      context.strokeStyle =
        stroke.brush === 'eraser' ? '#000000' : stroke.color;
      context.lineWidth =
        stroke.brush === 'eraser' ? stroke.size * 2 : stroke.size;
      tracePath(context, stroke.points);
      context.stroke();
  }
  context.restore();
}

/**
 * Clears the canvas and draws the strokes, scaled from stage pixels. A
 * `base` (a published Rev's drawing, being edited) fills the canvas under
 * them, so the eraser takes it off too.
 */
export function renderStrokes(
  context: CanvasRenderingContext2D,
  strokes: RevStroke[],
  scale = 1,
  base?: CanvasImageSource | null
) {
  const { canvas } = context;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (base) context.drawImage(base, 0, 0, canvas.width, canvas.height);
  context.restore();
  context.save();
  context.scale(scale, scale);
  for (const stroke of strokes) drawStroke(context, stroke);
  context.restore();
}

/** True when something is left to see: erasing everything leaves nothing. */
export function hasVisibleStrokes(strokes: RevStroke[]): boolean {
  return strokes.some((stroke) => stroke.brush !== 'eraser');
}

/**
 * The drawing as a transparent PNG the size of the stage, or null. A `base`
 * goes under the strokes, as renderStrokes draws it.
 */
export async function exportDrawing(
  strokes: RevStroke[],
  base?: CanvasImageSource | null
): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (!hasVisibleStrokes(strokes) && !base) return null;
  const canvas = document.createElement('canvas');
  canvas.width = REV_STAGE_WIDTH;
  canvas.height = REV_STAGE_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) return null;
  renderStrokes(context, strokes, 1, base);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  );
  return blob
    ? { blob, width: REV_STAGE_WIDTH, height: REV_STAGE_HEIGHT }
    : null;
}
