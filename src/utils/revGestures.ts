/**
 * Moving, turning, and sizing a caption on the Rev stage. Pointer positions
 * are in screen pixels; transforms are in stage pixels (see constants/revs).
 */
import { REV_STAGE_HEIGHT, REV_STAGE_WIDTH } from '../constants/revs';
import {
  REV_MAX_SCALE,
  REV_MIN_SCALE,
  normalizeRotation,
  type RevTransform,
} from './revLayers';

export interface Point {
  x: number;
  y: number;
}

/**
 * A caption or sticker this close to straight, or to sideways, snaps to it.
 * Kept small, so a slight tilt stays and turning away doesn't stick.
 */
export const ROTATION_SNAP_DEGREES = 2;
/** Holding Shift on a desktop turns in steps of this many degrees. */
export const ROTATION_STEP_DEGREES = 15;
/** A caption's centre this close to the middle of the stage snaps to it. */
export const CENTER_SNAP_STAGE_PX = 14;

export interface Snaps {
  x: boolean;
  y: boolean;
  angle: boolean;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Direction from a to b, in degrees. */
export function angleOf(a: Point, b: Point): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Pull an angle onto the nearest multiple of `step` when it is within
 * `threshold` degrees of it. A step of 90 catches straight and sideways.
 */
export function snapRotation(
  degrees: number,
  step = 90,
  threshold = ROTATION_SNAP_DEGREES
): { rotation: number; snapped: boolean } {
  const nearest = Math.round(degrees / step) * step;
  if (Math.abs(degrees - nearest) <= threshold) {
    return { rotation: normalizeRotation(nearest), snapped: true };
  }
  return { rotation: normalizeRotation(degrees), snapped: false };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function snapCenter(value: number, center: number) {
  return Math.abs(value - center) <= CENTER_SNAP_STAGE_PX
    ? { value: center, snapped: true }
    : { value, snapped: false };
}

/** Kept on the stage, and pulled to its middle when close. */
function placed(x: number, y: number) {
  const across = snapCenter(clamp(x, 0, REV_STAGE_WIDTH), REV_STAGE_WIDTH / 2);
  const down = snapCenter(clamp(y, 0, REV_STAGE_HEIGHT), REV_STAGE_HEIGHT / 2);
  return {
    x: across.value,
    y: down.value,
    snapX: across.snapped,
    snapY: down.snapped,
  };
}

export interface GestureResult {
  transform: RevTransform;
  snaps: Snaps;
}

/** One finger or the mouse dragging the caption. */
export function moveTransform(
  start: RevTransform,
  from: Point,
  to: Point,
  stageScale: number
): GestureResult {
  const spot = placed(
    start.x + (to.x - from.x) / stageScale,
    start.y + (to.y - from.y) / stageScale
  );
  return {
    transform: { ...start, x: spot.x, y: spot.y },
    snaps: { x: spot.snapX, y: spot.snapY, angle: false },
  };
}

/**
 * Two fingers: the caption follows their midpoint, grows and shrinks with
 * their spread, and turns as they turn.
 */
export function pinchTransform(
  start: RevTransform,
  from: [Point, Point],
  to: [Point, Point],
  stageScale: number
): GestureResult {
  const spread = distance(from[0], from[1]);
  const ratio = spread > 0 ? distance(to[0], to[1]) / spread : 1;
  const turned = snapRotation(
    start.rotation + (angleOf(to[0], to[1]) - angleOf(from[0], from[1]))
  );
  const before = midpoint(from[0], from[1]);
  const after = midpoint(to[0], to[1]);
  const spot = placed(
    start.x + (after.x - before.x) / stageScale,
    start.y + (after.y - before.y) / stageScale
  );
  return {
    transform: {
      x: spot.x,
      y: spot.y,
      scale: clamp(start.scale * ratio, REV_MIN_SCALE, REV_MAX_SCALE),
      rotation: turned.rotation,
    },
    snaps: { x: spot.snapX, y: spot.snapY, angle: turned.snapped },
  };
}

/**
 * The corner handle: the caption turns to follow the pointer around its
 * centre and grows as the pointer moves away from it. With `stepped`, it
 * turns in 15 degree steps.
 */
export function handleTransform(
  start: RevTransform,
  center: Point,
  from: Point,
  to: Point,
  stepped = false
): GestureResult {
  const reach = distance(center, from);
  const ratio = reach > 0 ? distance(center, to) / reach : 1;
  const raw = start.rotation + (angleOf(center, to) - angleOf(center, from));
  const turned = stepped
    ? snapRotation(raw, ROTATION_STEP_DEGREES, ROTATION_STEP_DEGREES / 2)
    : snapRotation(raw);
  return {
    transform: {
      ...start,
      scale: clamp(start.scale * ratio, REV_MIN_SCALE, REV_MAX_SCALE),
      rotation: turned.rotation,
    },
    snaps: { x: false, y: false, angle: turned.snapped && !stepped },
  };
}

/** One wheel notch: scale, or with Shift, turn by 5 degrees. */
export function wheelTransform(
  start: RevTransform,
  delta: number,
  turn: boolean
): RevTransform {
  if (turn) {
    return {
      ...start,
      rotation: normalizeRotation(start.rotation + Math.sign(delta) * 5),
    };
  }
  return {
    ...start,
    scale: clamp(
      start.scale * Math.exp(-delta * 0.0015),
      REV_MIN_SCALE,
      REV_MAX_SCALE
    ),
  };
}
