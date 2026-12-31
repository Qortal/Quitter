import { useCallback, useEffect, useRef } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

/** How long a finger rests before the press counts as a long press. */
export const LONG_PRESS_MS = 450;
/** A finger that drifts further than this is scrolling, not pressing. */
const MOVE_TOLERANCE_PX = 10;

/**
 * A long press with a finger (or pen). The tap that ends it does not also
 * click, and the phone's own image menu stays closed. A mouse is left alone,
 * so a right click still opens the browser menu on a computer.
 */
export function useLongPress<T extends Element>(
  onLongPress: ((target: T) => void) | undefined
) {
  const timer = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    start.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerDown = useCallback((event: ReactPointerEvent<T>) => {
    if (!onLongPressRef.current || event.pointerType === 'mouse') return;
    fired.current = false;
    start.current = { x: event.clientX, y: event.clientY };
    const target = event.currentTarget;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      start.current = null;
      fired.current = true;
      onLongPressRef.current?.(target);
    }, LONG_PRESS_MS);
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<T>) => {
      const from = start.current;
      if (!from) return;
      if (
        Math.hypot(event.clientX - from.x, event.clientY - from.y) >
        MOVE_TOLERANCE_PX
      ) {
        cancel();
      }
    },
    [cancel]
  );

  const onClickCapture = useCallback((event: ReactMouseEvent<T>) => {
    if (!fired.current) return;
    fired.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const onContextMenu = useCallback((event: ReactMouseEvent<T>) => {
    // A touch long press also fires contextmenu; the press menu replaces it.
    if (start.current || fired.current) event.preventDefault();
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onClickCapture,
    onContextMenu,
  };
}
