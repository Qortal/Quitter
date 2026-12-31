import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { Dialog, IconButton, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import { glassButton } from '../styles/glassButton';
import { styled } from '@mui/system';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew';
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos';
import { showError, showSuccess } from 'qapp-core';
import { suppressPostNavigation } from '../utils/textSelection';
import {
  filenameForImageDataUrl,
  saveImageFromDataUrl,
} from '../utils/saveImage';
import { lockScreenOrientation } from '../utils/screenOrientation';
import {
  DOUBLE_TAP_ZOOM,
  IMAGE_ZOOM_STEP,
  MAX_IMAGE_ZOOM,
  MIN_IMAGE_ZOOM,
  clampOffset,
  clampScale,
  imageTransform,
  pointerDistance,
  pointerMidpoint,
  rubberBand,
  settleView,
  tapBesidePicture,
  wheelZoomDelta,
  zoomToward,
  type ImageView,
} from '../utils/imageZoom';
import { useQortalFullScreen } from '../hooks/useQortalFullScreen';

const SWIPE_THRESHOLD_PX = 56;
const SETTLE_MS = 220;
const SLIDE_MS = 380;
const IDLE_FADE_MS = 5000;

// Faded chrome lets a tap fall through to the photo, which wakes it again.
const idleFade = {
  '&[data-idle="true"]': {
    opacity: 0,
    pointerEvents: 'none' as const,
  },
};

function phoneGallery() {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(max-width: 1000px), (pointer: coarse)').matches;
}

const ViewerDialog = styled(Dialog)(() => ({
  '& .MuiDialog-paper': {
    maxWidth: '100vw',
    maxHeight: 'var(--torq-app-height)',
    width: '100vw',
    height: 'var(--torq-app-height)',
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
    boxShadow: 'none',
    margin: 0,
    borderRadius: 0,
    overflow: 'hidden',
  },
  '& .MuiDialog-paper:fullscreen, & .MuiDialog-paper:-webkit-full-screen': {
    width: '100%',
    height: '100%',
    maxWidth: '100%',
    maxHeight: '100%',
  },
  '& .MuiDialog-paper:fullscreen .image-stage, & .MuiDialog-paper:-webkit-full-screen .image-stage':
    {
      height: '100%',
    },
  '& .MuiBackdrop-root': {
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
  },
}));

const Stage = styled('div')({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  height: 'var(--torq-app-height)',
  backgroundColor: '#000',
  pointerEvents: 'auto',
  touchAction: 'none',
  overflow: 'hidden',
  userSelect: 'none',
  overscrollBehavior: 'none',
});

const Reel = styled('div')({
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  willChange: 'transform',
  pointerEvents: 'none',
});

const phoneFill = {
  '@media (max-width: 1000px), (pointer: coarse)': {
    maxWidth: '100%',
    maxHeight: '100%',
    width: '100%',
    height: '100%',
  },
};

const Neighbor = styled('img')({
  position: 'absolute',
  maxWidth: '92vw',
  maxHeight: '78%',
  objectFit: 'contain',
  userSelect: 'none',
  pointerEvents: 'none',
  ...phoneFill,
});

const Photo = styled('img')({
  maxWidth: '92vw',
  maxHeight: '78%',
  objectFit: 'contain',
  userSelect: 'none',
  pointerEvents: 'none',
  transformOrigin: 'center center',
  willChange: 'transform',
  backfaceVisibility: 'hidden',
  ...phoneFill,
});

function holdPhonePortrait() {
  if (!phoneGallery()) return;
  // Hub turns the whole activity sideways for any HTML fullscreen view.
  // The photo already fills the app, so keep the phone upright instead.
  void lockScreenOrientation('portrait');
}

function leaveImageFullscreen() {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    const exit =
      doc.exitFullscreen?.bind(doc) || doc.webkitExitFullscreen?.bind(doc);
    try {
      const pending = exit?.();
      if (pending && typeof pending.catch === 'function') {
        void pending.catch(() => undefined);
      }
    } catch {
      // Already left fullscreen.
    }
  }
  holdPhonePortrait();
}

function isViewerChrome(target: EventTarget | null) {
  return (
    target instanceof Element && Boolean(target.closest('[data-viewer-chrome]'))
  );
}

function stopChromePointer(event: { stopPropagation(): void }) {
  event.stopPropagation();
}

const Toolbar = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: theme.spacing(1.5),
  right: theme.spacing(1.5),
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: theme.spacing(0.75),
  zIndex: 3,
  maxWidth: 'calc(100vw - 16px)',
  paddingTop: 'env(safe-area-inset-top)',
  pointerEvents: 'auto',
  [theme.breakpoints.down('sm')]: {
    top: theme.spacing(1),
    right: theme.spacing(1),
  },
}));

const ToolButton = styled(IconButton)({
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
  '&:hover': {
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
  },
  '&.Mui-disabled': {
    color: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
});

const NavButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: '50%',
  transform: 'translateY(-50%)',
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.5)',
  zIndex: 2,
  padding: theme.spacing(1.5),
  '&:hover': {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  '@media (max-width: 1000px)': {
    padding: theme.spacing(1.25),
  },
}));

// Same round glass button a phone shows on a post page, in the same place.
const BackButton = styled(IconButton)(({ theme }) => ({
  ...glassButton(theme as unknown as Theme),
  position: 'absolute',
  right: theme.spacing(2),
  bottom: 'calc(84px + var(--torq-safe-bottom))',
  zIndex: 3,
  transition:
    'background-color 150ms ease, opacity 400ms ease, scale 0.12s ease',
  ...idleFade,
}));

const Dots = styled('div')(({ theme }) => ({
  position: 'absolute',
  left: '50%',
  bottom: `calc(${theme.spacing(2)} + env(safe-area-inset-bottom))`,
  transform: 'translateX(-50%)',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  zIndex: 2,
  maxWidth: '80vw',
  overflowX: 'auto',
  // Always on for a phone, so keep it clear of the back button.
  '@media (max-width: 1000px), (pointer: coarse)': {
    maxWidth: 'min(80vw, calc(100vw - 176px))',
  },
  padding: theme.spacing(0.75, 1.25),
  borderRadius: 999,
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
  transition: 'opacity 400ms ease',
  ...idleFade,
}));

const Dot = styled('button')<{ $active?: boolean }>(({ $active }) => ({
  width: $active ? 18 : 8,
  height: 8,
  border: 0,
  borderRadius: 999,
  padding: 0,
  cursor: 'pointer',
  backgroundColor: $active ? '#fff' : 'rgba(255,255,255,0.45)',
  flexShrink: 0,
}));

interface ImageViewerProps {
  open: boolean;
  images: string[];
  index: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
  onImageError?: () => void;
  /** Publisher whose name is written into the saved file title. */
  authorName?: string;
}

const REST_VIEW: ImageView = { scale: MIN_IMAGE_ZOOM, x: 0, y: 0 };

export function ImageViewer({
  open,
  images,
  index,
  onClose,
  onIndexChange,
  onImageError,
  authorName,
}: ImageViewerProps) {
  // Photos fill a phone's screen in Qortal GO, and Android Back closes them.
  useQortalFullScreen(open, onClose);
  const [view, setView] = useState<ImageView>(REST_VIEW);
  const [isSaving, setIsSaving] = useState(false);
  const [chromeOn, setChromeOn] = useState(false);
  const [pinching, setPinching] = useState(false);
  const [idle, setIdle] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const reelRef = useRef<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const slideLockRef = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  const viewRef = useRef<ImageView>(REST_VIEW);
  const rafRef = useRef<number | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    distance: number;
    view: ImageView;
  } | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    originX: number;
    originY: number;
    moved: boolean;
    sliding: boolean;
  } | null>(null);
  const lastTapRef = useRef(0);
  const wheelTimerRef = useRef<number | null>(null);

  const count = images.length;
  const current = images[index] || '';

  const stageMetrics = useCallback(() => {
    const rect = stageRef.current?.getBoundingClientRect();
    return {
      origin: {
        x: (rect?.left || 0) + (rect?.width || 0) / 2,
        y: (rect?.top || 0) + (rect?.height || 0) / 2,
      },
      size: {
        width: rect?.width || window.innerWidth,
        height: rect?.height || window.innerHeight,
      },
    };
  }, []);

  const paint = useCallback((next: ImageView, animate: boolean) => {
    const photo = photoRef.current;
    if (!photo) return;
    photo.style.transition = animate
      ? `transform ${SETTLE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : 'none';
    photo.style.transform = imageTransform(next);
  }, []);

  const schedulePaint = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      paint(viewRef.current, false);
    });
  }, [paint]);

  const commit = useCallback(
    (next: ImageView, animate: boolean) => {
      const settled = animate ? settleView(next, stageMetrics().size) : next;
      viewRef.current = settled;
      paint(settled, animate);
      setView(settled);
    },
    [paint, stageMetrics]
  );

  const resetView = useCallback(() => {
    commit(REST_VIEW, true);
  }, [commit]);

  useEffect(() => {
    if (open) {
      viewRef.current = REST_VIEW;
      setView(REST_VIEW);
      setPinching(false);
      paint(REST_VIEW, false);
    }
  }, [index, open, paint]);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current);
      if (wheelTimerRef.current != null)
        window.clearTimeout(wheelTimerRef.current);
      if (slideTimerRef.current != null)
        window.clearTimeout(slideTimerRef.current);
    };
  }, []);

  const goTo = useCallback(
    (nextIndex: number) => {
      if (count < 2) return;
      const wrapped = ((nextIndex % count) + count) % count;
      onIndexChange(wrapped);
    },
    [count, onIndexChange]
  );

  const paintSlide = useCallback((px: number, animate: boolean) => {
    const reel = reelRef.current;
    if (!reel) return;
    reel.style.transition = animate
      ? `transform ${SLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : 'none';
    reel.style.transform = `translate3d(${px}px, 0, 0)`;
  }, []);

  const finishSlide = useCallback(
    (step: number) => {
      if (slideTimerRef.current != null) {
        window.clearTimeout(slideTimerRef.current);
      }
      slideTimerRef.current = window.setTimeout(() => {
        slideTimerRef.current = null;
        flushSync(() => {
          goTo(index + step);
        });
        paintSlide(0, false);
        slideLockRef.current = false;
      }, SLIDE_MS);
    },
    [goTo, index, paintSlide]
  );

  const stageWidth = () => stageRef.current?.clientWidth || window.innerWidth;

  const animateSlide = useCallback(
    (step: number) => {
      if (count < 2 || step === 0 || slideLockRef.current) return;
      if (!phoneGallery() || viewRef.current.scale > 1.02) {
        goTo(index + step);
        return;
      }
      slideLockRef.current = true;
      const width = stageWidth();
      paintSlide(step > 0 ? -width : width, true);
      finishSlide(step);
    },
    [count, finishSlide, goTo, index, paintSlide]
  );

  const zoomByStep = useCallback(
    (delta: number) => {
      const { origin, size } = stageMetrics();
      const next = zoomToward(
        viewRef.current,
        clampScale(viewRef.current.scale + delta),
        origin,
        origin
      );
      commit(clampOffset(next, size), true);
    },
    [commit, stageMetrics]
  );

  const handleSave = async (event: MouseEvent) => {
    event.stopPropagation();
    if (!current || isSaving) return;
    setIsSaving(true);
    try {
      const result = await saveImageFromDataUrl(
        current,
        filenameForImageDataUrl(current, index, authorName)
      );
      if (result === 'cancelled') return;
      showSuccess('Image saved');
    } catch (error) {
      console.error('Failed to save image:', error);
      showError("Couldn't save this image. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const stopIdleTimer = useCallback(() => {
    if (idleTimerRef.current == null) return;
    window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = null;
  }, []);

  // A phone fades the back button and photo count once the screen has been
  // left alone for a while; any touch brings them back.
  const wakeChrome = useCallback(() => {
    stopIdleTimer();
    setIdle(false);
  }, [stopIdleTimer]);

  const armIdleFade = useCallback(() => {
    wakeChrome();
    if (!phoneGallery()) return;
    idleTimerRef.current = window.setTimeout(() => {
      idleTimerRef.current = null;
      setIdle(true);
    }, IDLE_FADE_MS);
  }, [wakeChrome]);

  useEffect(() => {
    if (!open) return;
    armIdleFade();
    return stopIdleTimer;
  }, [armIdleFade, open, stopIdleTimer]);

  useEffect(() => {
    if (!open) {
      setChromeOn(false);
      return;
    }
    setChromeOn(false);
    holdPhonePortrait();
    return () => leaveImageFullscreen();
  }, [open]);

  const applyWheelZoomRef = useRef<(event: WheelEvent) => void>(
    () => undefined
  );
  const detachWheelRef = useRef<(() => void) | null>(null);

  const setStageNode = useCallback((node: HTMLDivElement | null) => {
    detachWheelRef.current?.();
    detachWheelRef.current = null;
    stageRef.current = node;
    if (!node) return;
    // Chrome treats wheel listeners on window and document as passive, so a
    // touchpad pinch never reaches the photo. Listening on the stage lets the
    // page take the gesture: fingers apart zoom in, fingers together zoom out.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      applyWheelZoomRef.current(event);
    };
    node.addEventListener('wheel', onWheel, { passive: false, capture: true });
    detachWheelRef.current = () => {
      node.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowLeft') {
        goTo(index - 1);
      } else if (event.key === 'ArrowRight') {
        goTo(index + 1);
      } else if (event.key === '+' || event.key === '=') {
        zoomByStep(IMAGE_ZOOM_STEP);
      } else if (event.key === '-') {
        zoomByStep(-IMAGE_ZOOM_STEP);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goTo, index, onClose, open, zoomByStep]);

  const beginPinch = () => {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return;
    pinchRef.current = {
      distance: Math.max(1, pointerDistance(points[0], points[1])),
      view: { ...viewRef.current },
    };
    dragRef.current = null;
    setPinching(true);
  };

  const applyWheelZoom = useCallback(
    (event: WheelEvent) => {
      const { origin, size } = stageMetrics();
      const { factor } = wheelZoomDelta(event);
      const next = zoomToward(
        viewRef.current,
        rubberBand(
          viewRef.current.scale * factor,
          MIN_IMAGE_ZOOM,
          MAX_IMAGE_ZOOM
        ),
        { x: event.clientX, y: event.clientY },
        origin
      );
      viewRef.current = clampOffset(next, size);
      schedulePaint();
      if (wheelTimerRef.current != null)
        window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        commit(viewRef.current, true);
      }, 80);
    },
    [commit, schedulePaint, stageMetrics]
  );
  applyWheelZoomRef.current = applyWheelZoom;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (isViewerChrome(event.target)) return;
    event.stopPropagation();
    suppressPostNavigation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      moved: false,
      sliding: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (
      isViewerChrome(event.target) &&
      !pointersRef.current.has(event.pointerId)
    ) {
      return;
    }
    if (!pointersRef.current.has(event.pointerId) && !dragRef.current) return;
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
    }

    if (pointersRef.current.size >= 2) {
      if (!pinchRef.current) beginPinch();
      const pinch = pinchRef.current;
      const points = [...pointersRef.current.values()];
      if (!pinch || points.length < 2) return;
      const distance = Math.max(1, pointerDistance(points[0], points[1]));
      const rawScale = (pinch.view.scale * distance) / pinch.distance;
      const nextScale = rubberBand(rawScale, MIN_IMAGE_ZOOM, MAX_IMAGE_ZOOM);
      const { origin, size } = stageMetrics();
      const live = clampOffset(
        zoomToward(
          pinch.view,
          nextScale,
          pointerMidpoint(points[0], points[1]),
          origin
        ),
        size
      );
      viewRef.current = live;
      schedulePaint();
      return;
    }

    const drag = dragRef.current;
    if (!drag || pinchRef.current) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (
      phoneGallery() &&
      count > 1 &&
      viewRef.current.scale <= 1.02 &&
      Math.abs(dx) > 8 &&
      Math.abs(dx) > Math.abs(dy)
    ) {
      drag.sliding = true;
      paintSlide(dx, false);
      return;
    }
    if (viewRef.current.scale > 1.02) {
      const { size } = stageMetrics();
      viewRef.current = clampOffset(
        {
          scale: viewRef.current.scale,
          x: drag.originX + dx,
          y: drag.originY + dy,
        },
        size
      );
      schedulePaint();
    }
  };

  const clickBesidePhoto = (x: number, y: number) => {
    const photo = photoRef.current;
    if (!photo) return false;
    // The box follows the zoom, so a zoomed photo's edges count too.
    return tapBesidePicture(
      photo.getBoundingClientRect(),
      { width: photo.naturalWidth, height: photo.naturalHeight },
      { x, y }
    );
  };

  const endPointers = (event: PointerEvent<HTMLDivElement>) => {
    if (
      isViewerChrome(event.target) &&
      !pointersRef.current.has(event.pointerId)
    ) {
      return;
    }
    event.stopPropagation();
    suppressPostNavigation();
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }
    if (pinchRef.current) {
      pinchRef.current = null;
      setPinching(false);
      commit(viewRef.current, true);
      dragRef.current = null;
      return;
    }

    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    // On a computer a click on the black beside the photo closes it, the
    // way the X does. A phone tap there shows or hides the controls instead.
    if (
      !drag.moved &&
      event.type === 'pointerup' &&
      event.button === 0 &&
      !phoneGallery() &&
      clickBesidePhoto(event.clientX, event.clientY)
    ) {
      lastTapRef.current = 0;
      onClose();
      return;
    }

    const now = Date.now();
    if (!drag.moved && now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      if (viewRef.current.scale > 1.02) {
        resetView();
      } else {
        const { origin, size } = stageMetrics();
        commit(
          clampOffset(
            zoomToward(
              viewRef.current,
              DOUBLE_TAP_ZOOM,
              { x: event.clientX, y: event.clientY },
              origin
            ),
            size
          ),
          true
        );
      }
      return;
    }
    lastTapRef.current = now;

    if (drag.sliding) {
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) < SWIPE_THRESHOLD_PX) {
        paintSlide(0, true);
        return;
      }
      animateSlide(dx < 0 ? 1 : -1);
      return;
    }
    if (!drag.moved && phoneGallery()) {
      setChromeOn((shown) => !shown);
    }
    if (viewRef.current.scale > 1.02) {
      commit(viewRef.current, true);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy)) {
      return;
    }
    goTo(dx < 0 ? index + 1 : index - 1);
  };

  const phone = phoneGallery();
  const controlsVisible = !phone || chromeOn;
  // A phone keeps the back button and photo count up until the photo is
  // zoomed, so they never sit on top of the part being looked at.
  const zoomed = pinching || view.scale > 1.02;
  const backVisible = phone && !zoomed;
  const counterVisible = count > 1 && (phone ? !zoomed : controlsVisible);

  return (
    <ViewerDialog
      open={open}
      onClose={(_event, reason) => {
        if (reason === 'backdropClick') {
          if (phoneGallery()) setChromeOn((shown) => !shown);
          return;
        }
        onClose();
      }}
      maxWidth={false}
      hideBackdrop={false}
      slotProps={{
        backdrop: {
          onPointerDown: (event) => {
            event.preventDefault();
            event.stopPropagation();
            suppressPostNavigation();
          },
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
            suppressPostNavigation();
          },
        },
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        suppressPostNavigation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        suppressPostNavigation();
      }}
    >
      <Stage
        ref={setStageNode}
        className="image-stage"
        onClick={(event) => event.stopPropagation()}
        onPointerDownCapture={wakeChrome}
        onPointerUpCapture={armIdleFade}
        onPointerCancelCapture={armIdleFade}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointers}
        onPointerCancel={endPointers}
      >
        {controlsVisible ? (
          <Toolbar
            data-viewer-chrome
            onPointerDown={stopChromePointer}
            onPointerUp={stopChromePointer}
            onPointerCancel={stopChromePointer}
            onClick={stopChromePointer}
          >
            <ToolButton
              aria-label="Save image"
              onClick={(event) => void handleSave(event)}
              disabled={!current || isSaving}
            >
              <DownloadIcon />
            </ToolButton>
            <ToolButton
              aria-label="Zoom out"
              onClick={(event) => {
                event.stopPropagation();
                zoomByStep(-IMAGE_ZOOM_STEP);
              }}
              disabled={view.scale <= MIN_IMAGE_ZOOM}
            >
              <ZoomOutIcon />
            </ToolButton>
            <ToolButton
              aria-label="Zoom in"
              onClick={(event) => {
                event.stopPropagation();
                zoomByStep(IMAGE_ZOOM_STEP);
              }}
              disabled={view.scale >= MAX_IMAGE_ZOOM}
            >
              <ZoomInIcon />
            </ToolButton>
            <ToolButton
              aria-label="Close image"
              data-close-x="solid"
              onPointerDown={stopChromePointer}
              onClick={(event) => {
                event.stopPropagation();
                onClose();
              }}
            >
              <CloseIcon />
            </ToolButton>
          </Toolbar>
        ) : null}

        <Reel ref={reelRef} data-testid="image-reel">
          {count > 1 && images[(index - 1 + count) % count] ? (
            <Neighbor
              alt=""
              draggable={false}
              src={images[(index - 1 + count) % count]}
              style={{ transform: `translate3d(-${stageWidth()}px, 0, 0)` }}
            />
          ) : null}
          {current ? (
            <Photo
              ref={photoRef}
              src={current}
              alt={`Photo ${index + 1}`}
              decoding="async"
              draggable={false}
              data-scale={view.scale}
              style={{ transform: imageTransform(view) }}
              onError={() => onImageError?.()}
            />
          ) : null}
          {count > 1 && images[(index + 1) % count] ? (
            <Neighbor
              alt=""
              draggable={false}
              src={images[(index + 1) % count]}
              style={{ transform: `translate3d(${stageWidth()}px, 0, 0)` }}
            />
          ) : null}
        </Reel>

        {backVisible ? (
          <BackButton
            data-viewer-chrome
            data-idle={idle}
            aria-label="Back"
            onPointerDown={stopChromePointer}
            onPointerUp={stopChromePointer}
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
          >
            <ArrowBackIcon />
          </BackButton>
        ) : null}

        {count > 1 && controlsVisible ? (
          <>
            <NavButton
              data-viewer-chrome
              aria-label="Previous image"
              onPointerDown={stopChromePointer}
              onClick={(event) => {
                event.stopPropagation();
                animateSlide(-1);
              }}
              sx={{ left: 12 }}
            >
              <ArrowBackIosNewIcon />
            </NavButton>
            <NavButton
              data-viewer-chrome
              aria-label="Next image"
              onPointerDown={stopChromePointer}
              onClick={(event) => {
                event.stopPropagation();
                animateSlide(1);
              }}
              sx={{ right: 12 }}
            >
              <ArrowForwardIosIcon />
            </NavButton>
          </>
        ) : null}

        {counterVisible ? (
          <Dots
            data-viewer-chrome
            data-idle={phone && idle}
            onPointerDown={stopChromePointer}
            onClick={(event) => event.stopPropagation()}
          >
            {images.map((_, dotIndex) => (
              <Dot
                key={dotIndex}
                type="button"
                $active={dotIndex === index}
                aria-label={`Show image ${dotIndex + 1}`}
                onClick={() => {
                  if (dotIndex === index) return;
                  const forward = (dotIndex - index + count) % count;
                  const back = (index - dotIndex + count) % count;
                  animateSlide(forward <= back ? forward : -back);
                }}
              />
            ))}
            <Typography
              sx={{ color: '#fff', fontSize: 13, fontWeight: 650, pl: 0.5 }}
            >
              {index + 1} / {count}
            </Typography>
          </Dots>
        ) : null}
      </Stage>
    </ViewerDialog>
  );
}
