import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { Dialog, IconButton, Typography } from '@mui/material';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import ArrowBackIosNewIcon from '@mui/icons-material/ArrowBackIosNew';
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos';
import { showError, showSuccess } from 'qapp-core';
import {
  filenameForImageDataUrl,
  saveImageFromDataUrl,
} from '../utils/saveImage';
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
  wheelZoomDelta,
  zoomToward,
  type ImageView,
} from '../utils/imageZoom';

const SWIPE_THRESHOLD_PX = 56;
const SETTLE_MS = 220;

const ViewerDialog = styled(Dialog)(() => ({
  '& .MuiDialog-paper': {
    maxWidth: '100vw',
    maxHeight: '100vh',
    width: '100vw',
    height: '100vh',
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
    boxShadow: 'none',
    margin: 0,
    borderRadius: 0,
    overflow: 'hidden',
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
  height: '100vh',
  touchAction: 'none',
  overflow: 'hidden',
  userSelect: 'none',
  overscrollBehavior: 'none',
});

const Photo = styled('img')({
  maxWidth: '92vw',
  maxHeight: '78vh',
  objectFit: 'contain',
  userSelect: 'none',
  pointerEvents: 'none',
  transformOrigin: 'center center',
  willChange: 'transform',
  backfaceVisibility: 'hidden',
});

function isViewerChrome(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('[data-viewer-chrome]'));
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
  gap: theme.spacing(0.75),
  zIndex: 3,
  paddingTop: 'env(safe-area-inset-top)',
  pointerEvents: 'auto',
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
  padding: theme.spacing(0.75, 1.25),
  borderRadius: 999,
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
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
}

const REST_VIEW: ImageView = { scale: MIN_IMAGE_ZOOM, x: 0, y: 0 };

export function ImageViewer({
  open,
  images,
  index,
  onClose,
  onIndexChange,
  onImageError,
}: ImageViewerProps) {
  const [view, setView] = useState<ImageView>(REST_VIEW);
  const [isSaving, setIsSaving] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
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
      size: { width: rect?.width || window.innerWidth, height: rect?.height || window.innerHeight },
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
      const settled = animate
        ? settleView(next, stageMetrics().size)
        : next;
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
      paint(REST_VIEW, false);
    }
  }, [index, open, paint]);

  useEffect(() => {
    return () => {
      if (rafRef.current != null) window.cancelAnimationFrame(rafRef.current);
      if (wheelTimerRef.current != null) window.clearTimeout(wheelTimerRef.current);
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
      await saveImageFromDataUrl(
        current,
        filenameForImageDataUrl(current, index)
      );
      showSuccess('Image saved');
    } catch (error) {
      console.error('Failed to save image:', error);
      showError('Could not save this image');
    } finally {
      setIsSaving(false);
    }
  };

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
  };

  const applyWheelZoom = useCallback((event: WheelEvent) => {
    const { origin, size } = stageMetrics();
    const { factor } = wheelZoomDelta(event);
    const next = zoomToward(
      viewRef.current,
      rubberBand(viewRef.current.scale * factor, MIN_IMAGE_ZOOM, MAX_IMAGE_ZOOM),
      { x: event.clientX, y: event.clientY },
      origin
    );
    viewRef.current = clampOffset(next, size);
    schedulePaint();
    if (wheelTimerRef.current != null) window.clearTimeout(wheelTimerRef.current);
    wheelTimerRef.current = window.setTimeout(() => {
      commit(viewRef.current, true);
    }, 80);
  }, [commit, schedulePaint, stageMetrics]);

  useEffect(() => {
    if (!open) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      applyWheelZoom(event);
    };
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [applyWheelZoom, open]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (isViewerChrome(event.target)) return;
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
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (isViewerChrome(event.target) && !pointersRef.current.has(event.pointerId)) {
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
        zoomToward(pinch.view, nextScale, pointerMidpoint(points[0], points[1]), origin),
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

  const endPointers = (event: PointerEvent<HTMLDivElement>) => {
    if (isViewerChrome(event.target) && !pointersRef.current.has(event.pointerId)) {
      return;
    }
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size >= 2) {
      beginPinch();
      return;
    }
    if (pinchRef.current) {
      pinchRef.current = null;
      commit(viewRef.current, true);
      dragRef.current = null;
      return;
    }

    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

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

  return (
    <ViewerDialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      onClick={(event) => event.stopPropagation()}
    >
      <Stage
        ref={stageRef}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointers}
        onPointerCancel={endPointers}
      >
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
            onPointerDown={stopChromePointer}
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
          >
            <CloseIcon />
          </ToolButton>
        </Toolbar>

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

        {count > 1 ? (
          <>
            <NavButton
              data-viewer-chrome
              aria-label="Previous image"
              onPointerDown={stopChromePointer}
              onClick={(event) => {
                event.stopPropagation();
                goTo(index - 1);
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
                goTo(index + 1);
              }}
              sx={{ right: 12 }}
            >
              <ArrowForwardIosIcon />
            </NavButton>
            <Dots
              data-viewer-chrome
              onPointerDown={stopChromePointer}
              onClick={(event) => event.stopPropagation()}
            >
              {images.map((_, dotIndex) => (
                <Dot
                  key={dotIndex}
                  type="button"
                  $active={dotIndex === index}
                  aria-label={`Show image ${dotIndex + 1}`}
                  onClick={() => onIndexChange(dotIndex)}
                />
              ))}
              <Typography
                sx={{ color: '#fff', fontSize: 13, fontWeight: 650, pl: 0.5 }}
              >
                {index + 1} / {count}
              </Typography>
            </Dots>
          </>
        ) : null}
      </Stage>
    </ViewerDialog>
  );
}
