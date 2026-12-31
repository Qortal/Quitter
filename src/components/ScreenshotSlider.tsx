import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Box, ButtonBase } from '@mui/material';
import { styled } from '@mui/material/styles';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { ImageViewer } from './ImageViewer';
import type { AppPageShot } from '../utils/hubAppPage';

/** A press that moves less than this is a click. */
const DRAG_START_PX = 6;

const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1),
  overflowX: 'auto',
  overflowY: 'hidden',
  // The next one shows at the edge: the row says itself that it slides.
  padding: theme.spacing(1.5, 1.75, 0),
  scrollPaddingInline: theme.spacing(1.75),
  scrollSnapType: 'x mandatory',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  cursor: 'grab',
  '&::-webkit-scrollbar': { display: 'none' },
  // Dragged with a mouse: no snapping until it is let go.
  '&[data-dragging]': {
    cursor: 'grabbing',
    scrollSnapType: 'none',
    userSelect: 'none',
    '& *': { cursor: 'grabbing' },
  },
}));

const Shot = styled(ButtonBase)(({ theme }) => ({
  flex: '0 0 auto',
  height: 'clamp(170px, 46cqi, 270px)',
  maxWidth: '88%',
  overflow: 'hidden',
  borderRadius: 12,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.action.hover,
  scrollSnapAlign: 'start',
  '&:last-of-type': { scrollSnapAlign: 'end' },
  '&:only-of-type': { width: '100%', maxWidth: '100%' },
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'top',
  },
  '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}` },
}));

const Arrow = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  top: '50%',
  width: 36,
  height: 36,
  marginTop: -12,
  borderRadius: '50%',
  color: theme.palette.text.primary,
  backgroundColor: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 6px 16px -4px rgba(0, 0, 0, 0.45)',
  // A finger swipes: arrows would only cover the picture.
  '@media (hover: none)': { display: 'none' },
}));

/**
 * Screenshots in a row that slides: a swipe on a phone, a drag or the arrows
 * with a mouse, the arrow keys. A tap opens them full screen.
 */
export function ScreenshotSlider({
  shots,
  title,
}: {
  shots: AppPageShot[];
  /** The app's, to name the pictures without a caption. */
  title: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [broken, setBroken] = useState<string[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const press = useRef<{ x: number; left: number; moved: boolean } | null>(
    null
  );
  const wasDragged = useRef(false);
  const shown = shots.filter((shot) => !broken.includes(shot.url));

  const measure = useCallback(() => {
    const element = row.current;
    if (!element) return;
    const room = element.scrollWidth - element.clientWidth;
    const start = element.scrollLeft <= 2;
    const end = element.scrollLeft >= room - 2;
    setEdges((prev) =>
      prev.start === start && prev.end === end ? prev : { start, end }
    );
    const left = element.scrollLeft + element.offsetLeft;
    const distances = [...element.children].map((child) =>
      Math.abs((child as HTMLElement).offsetLeft - left)
    );
    // The last ones may never reach the left edge.
    setCurrent(
      end && !start
        ? distances.length - 1
        : distances.indexOf(Math.min(...distances))
    );
  }, []);

  useEffect(() => {
    const element = row.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure, shown.length]);

  if (!shown.length) return null;

  const show = (index: number) => {
    const element = row.current;
    const target = element?.children[
      Math.max(0, Math.min(shown.length - 1, index))
    ] as HTMLElement | undefined;
    if (!element || !target) return;
    // The row alone moves: scrollIntoView would take the page along.
    const first = element.children[0] as HTMLElement;
    element.scrollTo?.({
      left: target.offsetLeft - first.offsetLeft,
      behavior: 'smooth',
    });
  };

  const endPress = () => {
    wasDragged.current = Boolean(press.current?.moved);
    press.current = null;
    setDragging(false);
  };

  // A mouse drags the row; a finger scrolls it by itself.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    wasDragged.current = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    press.current = {
      x: event.clientX,
      left: event.currentTarget.scrollLeft,
      moved: false,
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = press.current;
    if (!state) return;
    // Let go outside the window, where no pointerup arrives.
    if (!(event.buttons & 1)) return endPress();
    const moved = event.clientX - state.x;
    if (!state.moved) {
      if (Math.abs(moved) < DRAG_START_PX) return;
      state.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDragging(true);
    }
    event.currentTarget.scrollLeft = state.left - moved;
  };

  return (
    <Box
      role="group"
      aria-label={`Screenshots of ${title}`}
      data-testid="screenshot-slider"
      sx={{ position: 'relative' }}
    >
      <Row
        ref={row}
        data-dragging={dragging ? '' : undefined}
        onScroll={measure}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPress}
        onPointerCancel={endPress}
        // The click a drag ends with opens nothing.
        onClickCapture={(event) => {
          if (!wasDragged.current) return;
          wasDragged.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          show(current + (event.key === 'ArrowRight' ? 1 : -1));
        }}
      >
        {shown.map((shot, index) => (
          <Shot
            key={shot.url}
            disableRipple
            aria-label={
              shot.caption || `Screenshot ${index + 1} of ${shown.length}`
            }
            title={shot.caption || undefined}
            onClick={(event) => {
              event.stopPropagation();
              setOpen(index);
            }}
            sx={{ aspectRatio: String(shot.ratio || 1.6) }}
          >
            <img
              src={shot.url}
              alt=""
              draggable={false}
              loading="lazy"
              onError={() => setBroken((urls) => [...urls, shot.url])}
            />
          </Shot>
        ))}
      </Row>
      {!edges.start ? (
        <Arrow
          aria-label="Previous screenshot"
          onClick={() => show(current - 1)}
          sx={{ left: 8 }}
        >
          <ChevronLeftRoundedIcon />
        </Arrow>
      ) : null}
      {!edges.end && shown.length > 1 ? (
        <Arrow
          aria-label="Next screenshot"
          onClick={() => show(current + 1)}
          sx={{ right: 8 }}
        >
          <ChevronRightRoundedIcon />
        </Arrow>
      ) : null}
      {shown.length > 1 ? (
        <Box
          aria-hidden
          sx={{ display: 'flex', gap: 0.75, justifyContent: 'center', pt: 1 }}
        >
          {shown.map((shot, index) => (
            <Box
              key={shot.url}
              sx={{
                bgcolor: index === current ? 'primary.main' : 'divider',
                borderRadius: 999,
                height: 6,
                transition: 'width 160ms ease',
                width: index === current ? 18 : 6,
              }}
            />
          ))}
        </Box>
      ) : null}
      {open !== null ? (
        <ImageViewer
          open
          images={shown.map((shot) => shot.url)}
          index={Math.min(open, shown.length - 1)}
          authorName={title}
          onClose={() => setOpen(null)}
          onIndexChange={setOpen}
        />
      ) : null}
    </Box>
  );
}
