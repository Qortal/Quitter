import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { REV_STAGE_WIDTH } from '../constants/revs';
import {
  handleTransform,
  moveTransform,
  pinchTransform,
  wheelTransform,
  type GestureResult,
  type Point,
} from '../utils/revGestures';
import type { RevTransform } from '../utils/revLayers';
import { revLayerTransform } from '../utils/revMedia';

type Transformable = RevTransform & { id: string };

/** Gestures on the photo or video itself report this id. */
export const REV_MEDIA_ID = '__media';

interface Gesture {
  id: string;
  node: HTMLElement;
  mode: 'move' | 'pinch' | 'handle';
  pointers: Map<number, Point>;
  /** Where the caption was when the current fingers went down. */
  start: RevTransform;
  /** Where it was before the gesture, for a cancelled touch. */
  origin: RevTransform;
  anchor: Point[];
  /** The caption's centre on screen, for the corner handle. */
  center: Point;
  current: RevTransform;
  stageScale: number;
  moved: boolean;
}

interface Options<T extends Transformable> {
  /** The stage is on screen. The wheel listener waits for it. */
  active: boolean;
  stageAreaRef: RefObject<HTMLElement | null>;
  trashRef: RefObject<HTMLElement | null>;
  layers: T[];
  /** Where the photo or video sits. Given, a drag off the stickers moves it. */
  media?: RevTransform | null;
  onChange: (id: string, transform: RevTransform) => void;
  onRemove: (id: string) => void;
  onTap: (id: string) => void;
  /** Shown while snapped to the middle, and while turning. */
  guides: {
    vertical: RefObject<HTMLElement | null>;
    horizontal: RefObject<HTMLElement | null>;
    angle: RefObject<HTMLElement | null>;
  };
}

const TAP_SLOP_PX = 6;

function pointOf(event: { clientX: number; clientY: number }): Point {
  return { x: event.clientX, y: event.clientY };
}

function transformOf(layer: RevTransform): RevTransform {
  return {
    x: layer.x,
    y: layer.y,
    scale: layer.scale,
    rotation: layer.rotation,
  };
}

function setShown(node: HTMLElement | null, shown: boolean) {
  if (node) node.dataset.show = shown ? 'true' : 'false';
}

/**
 * Drag, pinch, and turn captions on the Rev stage. Pointers are tracked on
 * the whole stage, so on a phone the second finger can land anywhere, not
 * only on a small caption. The caption is moved by writing its style; React
 * hears about it once, when the last finger lifts.
 */
export function useRevLayerGestures<T extends Transformable>({
  active,
  stageAreaRef,
  trashRef,
  layers,
  media,
  onChange,
  onRemove,
  onTap,
  guides,
}: Options<T>) {
  const gestureRef = useRef<Gesture | null>(null);
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const mediaRef = useRef(media);
  mediaRef.current = media;
  const [dragging, setDragging] = useState<{ overTrash: boolean } | null>(null);

  const stageScale = useCallback(() => {
    const plane = stageAreaRef.current?.querySelector('[data-rev-stage]');
    const width = plane?.getBoundingClientRect().width ?? 0;
    return width > 0 ? width / REV_STAGE_WIDTH : 1 / 3;
  }, [stageAreaRef]);

  const overTrash = useCallback(
    (point: Point) => {
      const rect = trashRef.current?.getBoundingClientRect();
      if (!rect) return false;
      const slack = 24;
      return (
        point.x >= rect.left - slack &&
        point.x <= rect.right + slack &&
        point.y >= rect.top - slack &&
        point.y <= rect.bottom + slack
      );
    },
    [trashRef]
  );

  const showSnaps = useCallback(
    (result: GestureResult | null, turning: boolean) => {
      setShown(guides.vertical.current, Boolean(result?.snaps.x));
      setShown(guides.horizontal.current, Boolean(result?.snaps.y));
      const angle = guides.angle.current;
      if (!angle) return;
      setShown(angle, Boolean(result && turning));
      if (result && turning) {
        angle.textContent = `${Math.round(result.transform.rotation)}°`;
        angle.dataset.snapped = result.snaps.angle ? 'true' : 'false';
      }
    },
    [guides]
  );

  const paint = (gesture: Gesture, transform: RevTransform) => {
    gesture.current = transform;
    const style = gesture.node.style;
    style.left = `${transform.x}px`;
    style.top = `${transform.y}px`;
    style.transform = revLayerTransform(transform);
    style.setProperty('--layer-scale', String(transform.scale));
  };

  // Start over from where the caption is now with the fingers now down.
  const reanchor = (gesture: Gesture, mode: Gesture['mode']) => {
    gesture.mode = mode;
    gesture.start = { ...gesture.current };
    gesture.anchor = [...gesture.pointers.values()];
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    const gesture = gestureRef.current;
    if (gesture) {
      // A second finger, anywhere on the stage, turns this into a pinch.
      if (gesture.mode === 'handle' || gesture.pointers.size >= 2) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      gesture.pointers.set(event.pointerId, pointOf(event));
      gesture.moved = true;
      reanchor(gesture, 'pinch');
      setDragging(null);
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const layerNode = target.closest<HTMLElement>('[data-rev-layer]');
    const layer = layerNode
      ? layersRef.current.find((item) => item.id === layerNode.dataset.revLayer)
      : undefined;
    // Off the stickers, the photo or video itself moves.
    const mediaNode =
      !layer && mediaRef.current
        ? stageAreaRef.current?.querySelector<HTMLElement>('[data-rev-media]')
        : null;
    const node = layer ? layerNode : mediaNode;
    const subject: Transformable | undefined = layer
      ? layer
      : mediaNode && mediaRef.current
        ? { ...mediaRef.current, id: REV_MEDIA_ID }
        : undefined;
    if (!node || !subject) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const box = node.getBoundingClientRect();
    const start = transformOf(subject);
    gestureRef.current = {
      id: subject.id,
      node,
      mode: layer && target.closest('[data-rev-handle]') ? 'handle' : 'move',
      pointers: new Map([[event.pointerId, pointOf(event)]]),
      start,
      origin: start,
      anchor: [pointOf(event)],
      center: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      current: start,
      stageScale: stageScale(),
      moved: false,
    };
    node.dataset.active = 'true';
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || !gesture.pointers.has(event.pointerId)) return;
    const point = pointOf(event);
    gesture.pointers.set(event.pointerId, point);
    const points = [...gesture.pointers.values()];

    let result: GestureResult;
    if (gesture.mode === 'pinch' && points.length >= 2) {
      result = pinchTransform(
        gesture.start,
        [gesture.anchor[0], gesture.anchor[1]],
        [points[0], points[1]],
        gesture.stageScale
      );
    } else if (gesture.mode === 'handle') {
      gesture.moved = true;
      result = handleTransform(
        gesture.start,
        gesture.center,
        gesture.anchor[0],
        point,
        event.shiftKey
      );
    } else {
      const from = gesture.anchor[0];
      if (
        !gesture.moved &&
        Math.hypot(point.x - from.x, point.y - from.y) < TAP_SLOP_PX
      ) {
        return;
      }
      const onMedia = gesture.id === REV_MEDIA_ID;
      if (!gesture.moved) {
        gesture.moved = true;
        if (!onMedia) setDragging({ overTrash: false });
      }
      result = moveTransform(gesture.start, from, point, gesture.stageScale);
      if (!onMedia) {
        const over = overTrash(point);
        setDragging((current) =>
          current?.overTrash === over ? current : { overTrash: over }
        );
      }
    }
    paint(gesture, result.transform);
    showSnaps(result, gesture.mode !== 'move');
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || !gesture.pointers.has(event.pointerId)) return;
    gesture.pointers.delete(event.pointerId);
    if (gesture.pointers.size > 0) {
      // One finger of a pinch lifted: keep dragging with the other.
      reanchor(gesture, 'move');
      showSnaps(null, false);
      return;
    }

    gestureRef.current = null;
    delete gesture.node.dataset.active;
    showSnaps(null, false);
    setDragging(null);

    if (event.type === 'pointercancel') {
      paint(gesture, gesture.origin);
      return;
    }
    if (!gesture.moved) {
      if (gesture.mode === 'move' && gesture.id !== REV_MEDIA_ID) {
        onTap(gesture.id);
      }
      return;
    }
    if (
      gesture.mode === 'move' &&
      gesture.id !== REV_MEDIA_ID &&
      overTrash(pointOf(event))
    ) {
      onRemove(gesture.id);
      return;
    }
    onChange(gesture.id, gesture.current);
  };

  // Desktop: the wheel sizes a caption, and Shift + wheel turns it.
  // Added by hand because React's wheel listener cannot cancel scrolling.
  useEffect(() => {
    const area = stageAreaRef.current;
    if (!active || !area) return;
    const onWheel = (event: WheelEvent) => {
      if (gestureRef.current) return;
      const node = (event.target as Element | null)?.closest?.(
        '[data-rev-layer]'
      ) as HTMLElement | null;
      const layer = node
        ? layersRef.current.find((item) => item.id === node.dataset.revLayer)
        : undefined;
      if (!layer) return;
      event.preventDefault();
      const delta = event.deltaY || event.deltaX;
      if (!delta) return;
      onChange(
        layer.id,
        wheelTransform(transformOf(layer), delta, event.shiftKey)
      );
    };
    area.addEventListener('wheel', onWheel, { passive: false });
    return () => area.removeEventListener('wheel', onWheel);
  }, [active, stageAreaRef, onChange]);

  return {
    dragging,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  };
}
