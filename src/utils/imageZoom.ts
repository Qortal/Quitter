export const MIN_IMAGE_ZOOM = 1;
export const MAX_IMAGE_ZOOM = 5;
export const IMAGE_ZOOM_STEP = 0.5;
export const DOUBLE_TAP_ZOOM = 2.6;

export interface ImageView {
  scale: number;
  x: number;
  y: number;
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function clampScale(
  scale: number,
  min = MIN_IMAGE_ZOOM,
  max = MAX_IMAGE_ZOOM
) {
  return clampNumber(scale, min, max);
}

/** Soft overflow so pinch/wheel can pass the limit, then snap back. */
export function rubberBand(
  value: number,
  min: number,
  max: number,
  constant = 0.22
) {
  if (value < min) return min - (min - value) * constant;
  if (value > max) return max + (value - max) * constant;
  return value;
}

export function zoomToward(
  view: ImageView,
  nextScale: number,
  focal: { x: number; y: number },
  origin: { x: number; y: number }
): ImageView {
  const scale = Math.max(0.01, nextScale);
  const ratio = scale / view.scale;
  return {
    scale,
    x: view.x * ratio + (focal.x - origin.x) * (1 - ratio),
    y: view.y * ratio + (focal.y - origin.y) * (1 - ratio),
  };
}

export function clampOffset(
  view: ImageView,
  stage: { width: number; height: number }
): ImageView {
  if (view.scale <= MIN_IMAGE_ZOOM + 0.001) {
    return { scale: MIN_IMAGE_ZOOM, x: 0, y: 0 };
  }
  const maxX = Math.max(80, (stage.width * (view.scale - 1)) / 2);
  const maxY = Math.max(80, (stage.height * (view.scale - 1)) / 2);
  return {
    scale: view.scale,
    x: clampNumber(view.x, -maxX, maxX),
    y: clampNumber(view.y, -maxY, maxY),
  };
}

export function settleView(
  view: ImageView,
  stage: { width: number; height: number }
): ImageView {
  return clampOffset({ ...view, scale: clampScale(view.scale) }, stage);
}

export function wheelZoomFactor(deltaY: number, pinchGesture: boolean) {
  // A trackpad pinch is a ctrl/meta wheel whose deltaY is 100 * ln(scale),
  // so dividing by 100 restores the finger scale. Plain scrolling uses a
  // lighter curve so one notch does not jump the photo.
  const sensitivity = pinchGesture ? 0.01 : 0.0024;
  return Math.exp(-deltaY * sensitivity);
}

function wheelDeltaPixels(event: {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
}) {
  const dominant =
    Math.abs(event.deltaY) >= Math.abs(event.deltaX)
      ? event.deltaY
      : event.deltaX;
  if (event.deltaMode === 1) return dominant * 16;
  if (event.deltaMode === 2) return dominant * 800;
  return dominant;
}

export function wheelZoomDelta(event: {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
}) {
  const pinchGesture = Boolean(event.ctrlKey || event.metaKey);
  return {
    factor: wheelZoomFactor(wheelDeltaPixels(event), pinchGesture),
    pinchGesture,
  };
}

export function pointerDistance(
  a: { x: number; y: number },
  b: { x: number; y: number }
) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function pointerMidpoint(
  a: { x: number; y: number },
  b: { x: number; y: number }
) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function imageTransform({ scale, x, y }: ImageView) {
  return `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where an `object-fit: contain` picture is drawn inside its element's box.
 * Without its natural size the whole box counts as picture.
 */
export function containedImageRect(
  box: ScreenRect,
  natural: { width: number; height: number }
): ScreenRect {
  if (!natural.width || !natural.height || !box.width || !box.height) {
    return box;
  }
  const scale = Math.min(
    box.width / natural.width,
    box.height / natural.height
  );
  const width = natural.width * scale;
  const height = natural.height * scale;
  return {
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
    width,
    height,
  };
}

/**
 * A tap on the black around the photo, not on the picture. A photo that is
 * not laid out yet never counts, so a tap can't close it by mistake.
 */
export function tapBesidePicture(
  box: ScreenRect,
  natural: { width: number; height: number },
  point: { x: number; y: number }
): boolean {
  if (!box.width || !box.height) return false;
  const picture = containedImageRect(box, natural);
  return (
    point.x < picture.left ||
    point.x > picture.left + picture.width ||
    point.y < picture.top ||
    point.y > picture.top + picture.height
  );
}
