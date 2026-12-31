import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { ButtonBase } from '@mui/material';
import { styled } from '@mui/system';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { REV_GOLD } from '../../styles/revRing';
import type { RevRow } from '../../utils/revQdn';
import { RevTile, type OpenSheet, type RevTileMenu } from './RevGrid';
import { createWatcher, type Watch } from './tileWatcher';

/** How far the edges fade while there is more to scroll to. */
const FADE_PX = 28;
/** A mouse moved this far is dragging the row, not clicking a Rev. */
const DRAG_START_PX = 6;
/** A flung row keeps this much of its speed every 16ms: how far it coasts. */
const GLIDE_KEEP = 0.94;
/** Only the last moments of a drag set how fast it is flung. */
const FLING_WINDOW_MS = 100;
/** The fastest a fling goes, in pixels a millisecond. */
const FLING_MAX = 3.75;
/** How long the row takes to come to rest on a Rev, at least and at most. */
const SETTLE_MIN_MS = 220;
const SETTLE_MAX_MS = 900;

/** Where the row can rest without the browser snapping it: a Rev's start. */
function restingPlaces(element: HTMLElement): number[] {
  const end = Math.max(0, element.scrollWidth - element.clientWidth);
  const padding = parseFloat(getComputedStyle(element).scrollPaddingLeft) || 0;
  const origin =
    element.getBoundingClientRect().left +
    element.clientLeft -
    element.scrollLeft;
  const places = [0, end];
  for (const item of Array.from(element.children)) {
    const start = item.getBoundingClientRect().left - origin - padding;
    places.push(Math.max(0, Math.min(end, start)));
  }
  return places;
}

const fadeTo = (side: 'right' | 'left') =>
  `linear-gradient(to ${side}, transparent, #000 ${FADE_PX}px)`;

const FADE_BOTH = `linear-gradient(to right, transparent, #000 ${FADE_PX}px, #000 calc(100% - ${FADE_PX}px), transparent)`;

const Frame = styled('div')({
  position: 'relative',
  // Beside the calendar: as tall as the space it is given.
  '&[data-fill]': { position: 'absolute', inset: 0 },
  // A mouse gets arrows while it is over the row.
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover [data-arrow][data-more="true"]': {
      opacity: 1,
      pointerEvents: 'auto',
      transform: 'scale(1)',
    },
  },
});

const Scroller = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: 8,
  overflowX: 'auto',
  overflowY: 'hidden',
  // Room above and below for the tiles' focus rings.
  padding: theme.spacing(0.5, 2),
  scrollPaddingInline: theme.spacing(2),
  scrollSnapType: 'x proximity',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0.5, 1.5),
    scrollPaddingInline: theme.spacing(1.5),
  },
  // Its own column: no page margins to line up with.
  '[data-fill] > &': {
    boxSizing: 'border-box',
    height: '100%',
    padding: theme.spacing(0.5, 0),
    scrollPaddingInline: 0,
  },
  // The side with more to see fades out.
  '&[data-fade="start"]': {
    WebkitMaskImage: fadeTo('right'),
    maskImage: fadeTo('right'),
  },
  '&[data-fade="end"]': {
    WebkitMaskImage: fadeTo('left'),
    maskImage: fadeTo('left'),
  },
  '&[data-fade="both"]': {
    WebkitMaskImage: FADE_BOTH,
    maskImage: FADE_BOTH,
  },
  // Dragged with a mouse: no snapping or selecting until it rests.
  '&[data-dragging]': {
    scrollSnapType: 'none',
    userSelect: 'none',
    cursor: 'grabbing',
    '& *': { cursor: 'grabbing' },
  },
}));

// About three and a half Revs to a phone's width, four on a wider column;
// as tall as the row when it fills its space.
const Item = styled('div')({
  position: 'relative',
  flex: '0 0 clamp(108px, 28%, 172px)',
  scrollSnapAlign: 'start',
  borderRadius: 14,
  overflow: 'hidden',
  // Keeps the tile's counts and ⋯ inside its rounded corners.
  isolation: 'isolate',
  '[data-fill] &': {
    flex: '0 0 auto',
    height: '100%',
    aspectRatio: '9 / 16',
  },
  // Not watched yet: a gold ring just inside its edge, as the calendar's
  // days have, with a dark line inside it to show on a light poster.
  '&[data-new]::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    zIndex: 3,
    borderRadius: 'inherit',
    boxShadow: `inset 0 0 0 2.5px ${REV_GOLD}, inset 0 0 0 3.5px rgba(0, 0, 0, 0.3)`,
    pointerEvents: 'none',
  },
});

const Arrow = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  top: '50%',
  zIndex: 3,
  width: 38,
  height: 38,
  marginTop: -19,
  borderRadius: '50%',
  color: theme.palette.text.primary,
  backgroundColor: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 8px 20px -6px rgba(0, 0, 0, 0.45)',
  opacity: 0,
  pointerEvents: 'none',
  transform: 'scale(0.9)',
  transition: 'opacity 160ms ease, transform 160ms ease',
  '& svg': { fontSize: 26 },
  '&[data-side="start"]': { left: 6 },
  '&[data-side="end"]': { right: 6 },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));

interface RevStripProps {
  /** Newest first. */
  rows: RevRow[];
  /** The id of what names the row, such as its heading. */
  labelledBy?: string;
  /** `from` is the tile tapped, for the viewer to grow out of. */
  onOpen: (row: RevRow, from: HTMLElement) => void;
  /** Your own Revs: a long press offers what can be done with one. */
  onLongPress?: RevTileMenu;
  /** Your own Revs: a ⋯ button on each offers the same. */
  onMore?: RevTileMenu;
  /** The Revs are the viewer's own. */
  own?: boolean;
  /** Shows each tile's likes and replies; opens them. */
  onOpenSheet?: OpenSheet;
  /**
   * Fills the positioned box it is in, its Revs as tall as the box, such as
   * beside the calendar.
   */
  fill?: boolean;
  /**
   * Revs watched on this device, by identifier: the others are ringed in
   * gold, as new. Left out, none are, as on your own profile.
   */
  watched?: Record<string, number>;
}

/**
 * Revs in one row that scrolls sideways: a swipe on a phone; a drag or the
 * arrows with a mouse. A tile half a row off the side gets its text before
 * it scrolls in.
 */
export const RevStrip = memo(function RevStrip({
  rows,
  labelledBy,
  onOpen,
  onLongPress,
  onMore,
  own,
  onOpenSheet,
  fill = false,
  watched,
}: RevStripProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ before: false, after: false });

  // One observer for the row's tiles, made when the first asks, by which
  // time the row is there to watch them in.
  const watcher = useRef<ReturnType<typeof createWatcher> | null>(null);
  const watch = useCallback<Watch>((element, onVisible) => {
    if (!watcher.current) {
      watcher.current = createWatcher({
        root: scroller.current,
        rootMargin: '0px 50%',
      });
    }
    return watcher.current.watch(element, onVisible);
  }, []);
  useEffect(
    () => () => {
      watcher.current?.stop();
      watcher.current = null;
    },
    []
  );

  const measure = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const left = Math.abs(element.scrollLeft);
    const room = element.scrollWidth - element.clientWidth;
    const before = left > 2;
    const after = left < room - 2;
    setMore((prev) =>
      prev.before === before && prev.after === after ? prev : { before, after }
    );
  }, []);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    element.addEventListener('scroll', measure, { passive: true });
    const resize =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    resize?.observe(element);
    return () => {
      element.removeEventListener('scroll', measure);
      resize?.disconnect();
    };
  }, [measure]);

  // Other Revs, such as a day tapped, start from their beginning.
  const first = rows[0]?.identifier;
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = 0;
    measure();
  }, [first, rows.length, measure]);

  // A mouse drags the row and flings it; a finger scrolls it by itself.
  const drag = useRef<{
    id: number;
    x: number;
    left: number;
    moved: boolean;
    trail: { x: number; t: number }[];
  } | null>(null);
  const dragged = useRef(false);
  const glide = useRef(0);
  const [dragging, setDragging] = useState(false);

  const stopGlide = () => {
    if (glide.current) window.cancelAnimationFrame(glide.current);
    glide.current = 0;
  };
  useEffect(() => stopGlide, []);

  /** A coasting row goes back to scrolling and snapping by itself. */
  const release = () => {
    if (!glide.current) return;
    stopGlide();
    setDragging(false);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const element = scroller.current;
    if (!element) return;
    // A press catches a coasting row where it is, and opens nothing.
    const caught = glide.current !== 0;
    stopGlide();
    if (caught) element.setPointerCapture?.(event.pointerId);
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      left: element.scrollLeft,
      moved: caught,
      trail: [{ x: event.clientX, t: event.timeStamp }],
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const element = scroller.current;
    if (!state || !element || event.pointerId !== state.id) return;
    // The button came up outside the window, where no pointerup arrives.
    if (!(event.buttons & 1)) {
      endDrag(event, false);
      return;
    }
    const dx = event.clientX - state.x;
    if (!state.moved) {
      if (Math.abs(dx) < DRAG_START_PX) return;
      state.moved = true;
      element.setPointerCapture?.(event.pointerId);
      window.getSelection?.()?.removeAllRanges();
      // Snapping is off before the row first moves, or it jumps to a tile.
      flushSync(() => setDragging(true));
    }
    element.scrollLeft = state.left - dx;
    state.trail.push({ x: event.clientX, t: event.timeStamp });
    if (state.trail.length > 12) state.trail.shift();
  };

  const endDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    fling: boolean
  ) => {
    const state = drag.current;
    const element = scroller.current;
    if (!state || event.pointerId !== state.id) return;
    drag.current = null;
    if (!state.moved || !element) return;
    element.releasePointerCapture?.(event.pointerId);
    // The click that ends a drag doesn't open the Rev under it.
    dragged.current = true;
    window.setTimeout(() => {
      dragged.current = false;
    }, 0);
    const still = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    )?.matches;
    // Pixels a millisecond, the way the pointer was going as it let go.
    const recent = state.trail.filter(
      (point) => event.timeStamp - point.t <= FLING_WINDOW_MS
    );
    const from = recent[0];
    const to = recent[recent.length - 1];
    const speed =
      fling && !still && from && to && to.t > from.t
        ? Math.max(
            -FLING_MAX,
            Math.min(FLING_MAX, -(to.x - from.x) / (to.t - from.t))
          )
        : 0;
    // It rests on the Rev nearest where it would coast to, so snapping back
    // on doesn't jump it there.
    const start = element.scrollLeft;
    const aim = start + (speed * 16) / (1 - GLIDE_KEEP);
    const target = restingPlaces(element).reduce((best, place) =>
      Math.abs(place - aim) < Math.abs(best - aim) ? place : best
    );
    const distance = target - start;
    if (still || Math.abs(distance) < 1) {
      element.scrollLeft = target;
      setDragging(false);
      return;
    }
    // An ease-out sets off at three times its average speed: the fling's.
    const duration = Math.max(
      SETTLE_MIN_MS,
      Math.min(
        SETTLE_MAX_MS,
        speed ? (3 * Math.abs(distance)) / Math.abs(speed) : 0
      )
    );
    let began: number | null = null;
    const step = (now: number) => {
      // The first frame is already a frame in: the row never stands still.
      if (began === null) began = now - 16;
      const progress = Math.min(1, (now - began) / duration);
      element.scrollLeft =
        progress < 1 ? start + distance * (1 - (1 - progress) ** 3) : target;
      if (progress < 1) {
        glide.current = window.requestAnimationFrame(step);
        return;
      }
      glide.current = 0;
      setDragging(false);
    };
    glide.current = window.requestAnimationFrame(step);
  };

  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!dragged.current) return;
    dragged.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const page = (direction: 1 | -1) => {
    const element = scroller.current;
    if (!element) return;
    release();
    const left = direction * Math.max(120, element.clientWidth * 0.8);
    const still = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    )?.matches;
    if (typeof element.scrollBy === 'function') {
      element.scrollBy({ left, behavior: still ? 'auto' : 'smooth' });
    } else {
      element.scrollLeft += left;
    }
  };

  const fade =
    more.before && more.after
      ? 'both'
      : more.before
        ? 'start'
        : more.after
          ? 'end'
          : undefined;

  return (
    <Frame data-fill={fill ? '' : undefined}>
      <Scroller
        ref={scroller}
        role="group"
        aria-labelledby={labelledBy}
        data-testid="rev-strip"
        data-fade={fade}
        data-dragging={dragging ? '' : undefined}
        // Sideways swipes scroll the row, not the tabs or the page.
        data-no-tab-swipe=""
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endDrag(event, true)}
        onPointerCancel={(event) => endDrag(event, false)}
        // A sideways wheel or trackpad takes a coasting row over.
        onWheel={(event) => {
          if (event.deltaX || event.shiftKey) release();
        }}
        onClickCapture={onClickCapture}
        // A Rev's picture isn't dragged out of the row.
        onDragStart={(event) => event.preventDefault()}
      >
        {rows.map((row) => (
          <Item
            key={row.identifier}
            data-new={watched && !watched[row.identifier] ? '' : undefined}
          >
            <RevTile
              row={row}
              watch={watch}
              onOpen={onOpen}
              onLongPress={onLongPress}
              onMore={onMore}
              own={own}
              onOpenSheet={onOpenSheet}
              warm
            />
          </Item>
        ))}
      </Scroller>
      <Arrow
        data-arrow=""
        data-side="start"
        data-more={more.before ? 'true' : undefined}
        aria-label="Scroll back"
        tabIndex={-1}
        onClick={() => page(-1)}
        data-testid="rev-strip-back"
      >
        <ChevronLeftRoundedIcon />
      </Arrow>
      <Arrow
        data-arrow=""
        data-side="end"
        data-more={more.after ? 'true' : undefined}
        aria-label="Scroll on"
        tabIndex={-1}
        onClick={() => page(1)}
        data-testid="rev-strip-on"
      >
        <ChevronRightRoundedIcon />
      </Arrow>
    </Frame>
  );
});
