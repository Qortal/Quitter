import { useCallback, useRef, type RefCallback } from 'react';

const DISMISS_DISTANCE_PX = 72;

export function useBottomSheetDrag(onClose: () => void): {
  paperRef: RefCallback<HTMLElement>;
} {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const cleanupRef = useRef<(() => void) | null>(null);

  const paperRef = useCallback<RefCallback<HTMLElement>>((paper) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!paper) return;

    let startY: number | null = null;
    let offset = 0;
    let dragging = false;
    let fromOutside = false;

    const canStartFrom = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return true;
      const scroller = target.closest('[data-sheet-scroll]');
      return !scroller || scroller.scrollTop <= 0;
    };

    const resetTransform = () => {
      paper.style.transform = '';
      paper.style.transition = '';
    };

    const beginDrag = (clientY: number, outside: boolean) => {
      startY = clientY;
      offset = 0;
      dragging = true;
      fromOutside = outside;
      paper.style.transition = 'none';
    };

    const moveDrag = (clientY: number) => {
      if (!dragging || startY == null) return 0;
      const dy = Math.max(0, clientY - startY);
      offset = dy;
      paper.style.transform = `translateY(${dy}px)`;
      return dy;
    };

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      fromOutside = false;
      const dy = offset;
      startY = null;
      offset = 0;
      if (dy >= DISMISS_DISTANCE_PX) {
        resetTransform();
        onCloseRef.current();
        return;
      }
      paper.style.transition = 'transform 180ms ease';
      paper.style.transform = 'translateY(0)';
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (!canStartFrom(event.target)) return;
      beginDrag(event.clientY, false);
      try {
        paper.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or already-released pointers can throw.
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (fromOutside) return;
      const dy = moveDrag(event.clientY);
      if (dy > 6) {
        event.preventDefault();
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      if (!canStartFrom(event.target)) return;
      beginDrag(event.touches[0].clientY, false);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (fromOutside || !dragging || event.touches.length !== 1) return;
      const dy = moveDrag(event.touches[0].clientY);
      if (dy > 6) {
        event.preventDefault();
      }
    };

    const onOutsidePointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      if (paper.contains(event.target as Node)) return;
      beginDrag(event.clientY, true);
    };

    const onOutsidePointerMove = (event: PointerEvent) => {
      if (!fromOutside) return;
      const dy = moveDrag(event.clientY);
      if (dy > 6) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const onOutsidePointerUp = () => {
      if (!fromOutside) return;
      endDrag();
    };

    const onOutsideTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      if (paper.contains(event.target as Node)) return;
      beginDrag(event.touches[0].clientY, true);
    };

    const onOutsideTouchMove = (event: TouchEvent) => {
      if (!fromOutside || event.touches.length !== 1) return;
      const dy = moveDrag(event.touches[0].clientY);
      if (dy > 6) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const onOutsideTouchEnd = () => {
      if (!fromOutside) return;
      endDrag();
    };

    paper.addEventListener('pointerdown', onPointerDown);
    paper.addEventListener('pointermove', onPointerMove, { passive: false });
    paper.addEventListener('pointerup', endDrag);
    paper.addEventListener('pointercancel', endDrag);
    paper.addEventListener('touchstart', onTouchStart, { passive: true });
    paper.addEventListener('touchmove', onTouchMove, { passive: false });
    paper.addEventListener('touchend', endDrag);
    paper.addEventListener('touchcancel', endDrag);
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    document.addEventListener('pointermove', onOutsidePointerMove, {
      capture: true,
      passive: false,
    });
    document.addEventListener('pointerup', onOutsidePointerUp, true);
    document.addEventListener('pointercancel', onOutsidePointerUp, true);
    document.addEventListener('touchstart', onOutsideTouchStart, {
      capture: true,
      passive: true,
    });
    document.addEventListener('touchmove', onOutsideTouchMove, {
      capture: true,
      passive: false,
    });
    document.addEventListener('touchend', onOutsideTouchEnd, true);
    document.addEventListener('touchcancel', onOutsideTouchEnd, true);

    cleanupRef.current = () => {
      paper.removeEventListener('pointerdown', onPointerDown);
      paper.removeEventListener('pointermove', onPointerMove);
      paper.removeEventListener('pointerup', endDrag);
      paper.removeEventListener('pointercancel', endDrag);
      paper.removeEventListener('touchstart', onTouchStart);
      paper.removeEventListener('touchmove', onTouchMove);
      paper.removeEventListener('touchend', endDrag);
      paper.removeEventListener('touchcancel', endDrag);
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      document.removeEventListener('pointermove', onOutsidePointerMove, true);
      document.removeEventListener('pointerup', onOutsidePointerUp, true);
      document.removeEventListener('pointercancel', onOutsidePointerUp, true);
      document.removeEventListener('touchstart', onOutsideTouchStart, true);
      document.removeEventListener('touchmove', onOutsideTouchMove, true);
      document.removeEventListener('touchend', onOutsideTouchEnd, true);
      document.removeEventListener('touchcancel', onOutsideTouchEnd, true);
    };
  }, []);

  return { paperRef };
}
