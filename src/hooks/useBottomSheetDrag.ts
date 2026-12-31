import { useCallback, useRef, type RefCallback } from 'react';

const DISMISS_DISTANCE_PX = 72;
/** A quick flick closes the sheet before it reaches the full distance. */
const FLICK_DISTANCE_PX = 24;
const FLICK_SPEED_PX_PER_MS = 0.5;
/** Only the last moments of a drag count toward its release speed. */
const SPEED_WINDOW_MS = 100;
const MIN_SPEED_SPAN_MS = 16;
const EXIT_MIN_MS = 150;
const EXIT_MAX_MS = 280;
const SETTLE_MS = 240;
const SETTLE_EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';
/** Movement before a drag picks an axis, so sideways swipes stay with chips. */
const AXIS_SLOP_PX = 6;

type DragSample = { y: number; at: number };

/** Release speed in px/ms, positive downward, from the latest samples. */
export function releaseSpeed(samples: DragSample[], now: number): number {
  const recent = samples.filter((sample) => now - sample.at <= SPEED_WINDOW_MS);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const span = last.at - first.at;
  if (span < MIN_SPEED_SPAN_MS) return 0;
  return (last.y - first.y) / span;
}

/**
 * Whether a drag moves on to the next snap point: far enough and not pushed
 * back at release, or a quick flick toward it. Travel and speed are positive
 * toward that point.
 */
function passesSnap(travel: number, speed: number, distance: number): boolean {
  if (travel >= distance) return speed > -FLICK_SPEED_PX_PER_MS;
  return (
    travel >= Math.min(FLICK_DISTANCE_PX, distance) &&
    speed >= FLICK_SPEED_PX_PER_MS
  );
}

export function shouldDismissSheet(offset: number, speed: number): boolean {
  return passesSnap(offset, speed, DISMISS_DISTANCE_PX);
}

export type SheetSize = 'collapsed' | 'expanded';

/**
 * Where a released sheet settles. `lift` is how far its top sits above the
 * collapsed resting place (negative once dragged below it), `gap` how much
 * taller the expanded sheet is, and speed is px/ms, positive downward.
 */
export function sheetSnapPoint(
  from: SheetSize,
  lift: number,
  gap: number,
  speed: number
): SheetSize | 'closed' {
  if (lift < 0)
    return shouldDismissSheet(-lift, speed) ? 'closed' : 'collapsed';
  if (gap <= 0) return 'collapsed';
  // Short screens leave a small gap, so meet the finger halfway.
  const distance = Math.min(DISMISS_DISTANCE_PX, gap / 2);
  if (from === 'collapsed') {
    return passesSnap(lift, -speed, distance) ? 'expanded' : 'collapsed';
  }
  return passesSnap(gap - lift, speed, distance) ? 'collapsed' : 'expanded';
}

type SheetExpandOptions = {
  expanded: boolean;
  /**
   * Resting heights in px. The sheet's own height must match them from a
   * stylesheet (such as sx), not an inline style, which the drag overwrites.
   */
  collapsedHeight: number;
  expandedHeight: number;
  onExpandedChange: (expanded: boolean) => void;
};

type BottomSheetDragOptions = {
  /**
   * Call onClose only after the sheet has slid away. For sheets that unmount
   * at once on close; a Drawer animates its own exit, so it closes right away.
   */
  closeAfterSlide?: boolean;
  /**
   * Let an upward drag outside the sheet's scroll area grow it to
   * `expandedHeight`, and a downward one shrink it back.
   */
  expand?: SheetExpandOptions;
};

export function useBottomSheetDrag(
  onClose: () => void,
  { closeAfterSlide = false, expand }: BottomSheetDragOptions = {}
): {
  paperRef: RefCallback<HTMLElement>;
} {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeAfterSlideRef = useRef(closeAfterSlide);
  closeAfterSlideRef.current = closeAfterSlide;
  const expandRef = useRef(expand);
  expandRef.current = expand;
  const cleanupRef = useRef<(() => void) | null>(null);

  const paperRef = useCallback<RefCallback<HTMLElement>>((paper) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!paper) return;

    let startX = 0;
    let startY: number | null = null;
    let dragging = false;
    let claimed = false;
    let fromOutside = false;
    let samples: DragSample[] = [];
    // Heights are measured from the collapsed resting place: `lift` is how
    // far the sheet's top sits above it, negative once dragged below it.
    let expandable = false;
    let from: SheetSize = 'collapsed';
    let collapsedHeight = 0;
    let gap = 0;
    let startLift = 0;
    let maxLift = 0;
    let lift = 0;
    let settleTimer: number | null = null;
    // The pointer is captured only once the sheet starts to move. Capturing
    // on press would send a mouse click on a button in the sheet to the sheet.
    let captureId: number | null = null;
    const timers = new Set<number>();
    const later = (task: () => void, ms: number) => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        task();
      }, ms);
      timers.add(timer);
      return timer;
    };

    const scrollerAt = (target: EventTarget | null) =>
      target instanceof Element ? target.closest('[data-sheet-scroll]') : null;

    const canStartFrom = (target: EventTarget | null) => {
      const scroller = scrollerAt(target);
      return !scroller || scroller.scrollTop <= 0;
    };

    const resetTransform = () => {
      paper.style.transform = '';
      paper.style.transition = '';
      // Other sheets may size themselves with an inline height of their own.
      if (expandable) paper.style.height = '';
    };

    const cancelSettle = () => {
      if (settleTimer == null) return;
      window.clearTimeout(settleTimer);
      timers.delete(settleTimer);
      settleTimer = null;
    };

    const beginDrag = (
      clientX: number,
      clientY: number,
      outside: boolean,
      target: EventTarget | null
    ) => {
      cancelSettle();
      const sizes = expandRef.current;
      expandable = !!sizes;
      from = sizes?.expanded ? 'expanded' : 'collapsed';
      collapsedHeight = sizes?.collapsedHeight ?? 0;
      gap = sizes ? Math.max(0, sizes.expandedHeight - collapsedHeight) : 0;
      startLift = from === 'expanded' ? gap : 0;
      // Upward swipes on the list scroll it, so only the handle, header and
      // search area pull the sheet taller.
      maxLift = outside || scrollerAt(target) ? startLift : gap;
      lift = startLift;
      startX = clientX || 0;
      startY = clientY;
      dragging = true;
      claimed = false;
      fromOutside = outside;
      samples = [{ y: clientY, at: performance.now() }];
      paper.style.transition = 'none';
    };

    const placeSheet = () => {
      if (expandable) {
        paper.style.height = `${collapsedHeight + Math.max(0, lift)}px`;
      }
      paper.style.transform = `translateY(${Math.max(0, -lift)}px)`;
    };

    /** Moves the sheet with the finger and returns how far it has moved. */
    const moveDrag = (clientX: number, clientY: number) => {
      if (!dragging || startY == null) return 0;
      if (!claimed) {
        const dx = Math.abs((clientX || 0) - startX);
        const dy = Math.abs(clientY - startY);
        if (dx < AXIS_SLOP_PX && dy < AXIS_SLOP_PX) return 0;
        if (dx > dy) {
          // A sideways swipe, such as through the tag chips.
          dragging = false;
          startY = null;
          samples = [];
          paper.style.transition = '';
          return 0;
        }
        claimed = true;
      }
      lift = Math.min(maxLift, startLift - (clientY - startY));
      const now = performance.now();
      samples.push({ y: clientY, at: now });
      if (samples.length > 12) samples = samples.slice(-12);
      placeSheet();
      return Math.abs(lift - startLift);
    };

    // Carry on from where the finger let go, at about the speed it was moving,
    // instead of snapping back up before the close animation starts.
    const slideAway = (offset: number, speed: number) => {
      const height = paper.getBoundingClientRect().height || window.innerHeight;
      const target = height + 32;
      const distance = Math.max(0, target - offset);
      const duration = Math.round(
        Math.min(
          EXIT_MAX_MS,
          Math.max(EXIT_MIN_MS, distance / Math.max(speed, 1.2))
        )
      );
      paper.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0.7, 0.3, 1)`;
      paper.style.transform = `translateY(${target}px)`;
      if (closeAfterSlideRef.current) {
        later(() => onCloseRef.current(), duration);
      } else {
        onCloseRef.current();
      }
      // A sheet kept mounted, or opened again mid-exit, starts back in place.
      later(() => {
        if (paper.isConnected) resetTransform();
      }, duration + SETTLE_MS);
    };

    const endDrag = () => {
      captureId = null;
      if (!dragging) return;
      dragging = false;
      fromOutside = false;
      const speed = releaseSpeed(samples, performance.now());
      startY = null;
      samples = [];
      if (!claimed) {
        paper.style.transition = '';
        return;
      }
      const snap = sheetSnapPoint(from, lift, gap, speed);
      if (snap === 'closed') {
        slideAway(-lift, speed);
        return;
      }
      paper.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}, height ${SETTLE_MS}ms ${SETTLE_EASE}`;
      paper.style.transform = 'translateY(0)';
      if (!expandable) return;
      lift = snap === 'expanded' ? gap : 0;
      placeSheet();
      if (snap !== from)
        expandRef.current?.onExpandedChange(snap === 'expanded');
      // By now the sheet's own CSS height has caught up with the snap point.
      settleTimer = later(() => {
        settleTimer = null;
        if (paper.isConnected) resetTransform();
      }, SETTLE_MS);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (!canStartFrom(event.target)) return;
      beginDrag(event.clientX, event.clientY, false, event.target);
      captureId = event.pointerId;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (fromOutside) return;
      const moved = moveDrag(event.clientX, event.clientY);
      if (dragging && claimed && captureId === event.pointerId) {
        captureId = null;
        try {
          paper.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic or already-released pointers can throw.
        }
      }
      if (moved > 6) {
        event.preventDefault();
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      if (!canStartFrom(event.target)) return;
      const touch = event.touches[0];
      beginDrag(touch.clientX, touch.clientY, false, event.target);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (fromOutside || !dragging || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const moved = moveDrag(touch.clientX, touch.clientY);
      if (moved > 6) {
        event.preventDefault();
      }
    };

    const onOutsidePointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      if (paper.contains(event.target as Node)) return;
      beginDrag(event.clientX, event.clientY, true, event.target);
    };

    const onOutsidePointerMove = (event: PointerEvent) => {
      if (!fromOutside) return;
      const moved = moveDrag(event.clientX, event.clientY);
      if (moved > 6) {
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
      const touch = event.touches[0];
      beginDrag(touch.clientX, touch.clientY, true, event.target);
    };

    const onOutsideTouchMove = (event: TouchEvent) => {
      if (!fromOutside || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const moved = moveDrag(touch.clientX, touch.clientY);
      if (moved > 6) {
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
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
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
