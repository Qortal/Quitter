import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { ButtonBase, CircularProgress } from '@mui/material';
import { styled } from '@mui/system';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import VideocamIcon from '@mui/icons-material/Videocam';

export interface RevBatchThumb {
  id: string;
  /**
   * A small picture of the photo or the video's still. Null shows a plain
   * tile, with a video icon for a video.
   */
  src: string | null;
  type: 'image' | 'video';
  /** Its photo or video couldn't be kept on this device: it is marked. */
  unkept?: boolean;
}

export interface RevBatchStripProps {
  items: RevBatchThumb[];
  active: number;
  /** Most Revs the set can hold; the + goes once it is full. */
  max: number;
  /** While posting: nothing can be tapped or dragged. */
  disabled?: boolean;
  /** Files are being checked: the + spins. */
  adding?: boolean;
  onSelect: (index: number) => void;
  onAdd: () => void;
  /** From × or Delete; the editor lets it be put back for a moment. */
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
}

/** About 9:16 with REV_STRIP_THUMB_HEIGHT. */
export const REV_STRIP_THUMB_WIDTH = 34;
export const REV_STRIP_THUMB_HEIGHT = 60;
export const REV_STRIP_GAP = 8;
/** A finger rests this long on a thumb to pick it up. */
export const REV_STRIP_PRESS_MS = 300;

/** From one thumb to the next, for working out where a dragged one lands. */
const PITCH = REV_STRIP_THUMB_WIDTH + REV_STRIP_GAP;
/** A mouse or pen moving this far with the button down is dragging. */
const DRAG_START_PX = 5;
/** A finger moving this far before it is picked up is scrolling the strip. */
const SCROLL_START_PX = 10;
/** A thumb held this close to either end scrolls the strip along. */
const EDGE_PX = 32;
const EDGE_STEP_PX = 8;

const Scroller = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: REV_STRIP_GAP,
  flex: '0 1 auto',
  minWidth: 0,
  // Room inside the scrolling row for the active thumb's lift and its ×,
  // which reach past it.
  padding: '10px 8px 6px 4px',
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
  // A finger scrolls the strip sideways until it picks a thumb up.
  touchAction: 'pan-x',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
});

const Item = styled('div')({
  position: 'relative',
  flexShrink: 0,
  width: REV_STRIP_THUMB_WIDTH,
  height: REV_STRIP_THUMB_HEIGHT,
  // Thumbs slide aside as a dragged one passes them.
  transition: 'transform 160ms ease',
  '&[data-lifted]': { zIndex: 2, transition: 'none' },
  // Just after a drop the thumbs are in their new places already, so they
  // must not slide there from where they were drawn.
  '[data-settling] > &': { transition: 'none' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

const Thumb = styled(ButtonBase)({
  width: '100%',
  height: '100%',
  borderRadius: 8,
  overflow: 'hidden',
  border: '2px solid transparent',
  backgroundColor: 'rgba(255, 255, 255, 0.14)',
  color: '#fff',
  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
  transition:
    'scale 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease',
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    pointerEvents: 'none',
  },
  '& svg': { fontSize: 18, opacity: 0.85 },
  '&[aria-current="true"]': {
    borderColor: '#fff',
    scale: '1.06',
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
  },
  '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2 },
  '[data-lifted] > &': {
    scale: '1.1',
    cursor: 'grabbing',
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.55)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&[aria-current="true"], [data-lifted] > &': { scale: 'none' },
  },
});

const Remove = styled(ButtonBase)({
  position: 'absolute',
  top: -6,
  right: -6,
  zIndex: 1,
  width: 18,
  height: 18,
  borderRadius: '50%',
  backgroundColor: '#fff',
  color: '#111',
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.45)',
  '& svg': { fontSize: 13 },
  // A finger needs more than the badge itself. The extra reaches up into the
  // strip's padding and back over its own thumb, but stops short of the
  // next thumb, 2px to its right.
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: '-4px -1px -6px -6px',
  },
});

// On a thumb whose photo or video couldn't be kept on this device.
const Unkept = styled('span')({
  position: 'absolute',
  left: 3,
  bottom: 3,
  width: 16,
  height: 16,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: 'rgba(0, 0, 0, 0.72)',
  color: '#fff',
  pointerEvents: 'none',
  '& svg': { fontSize: 11 },
});

const Add = styled(ButtonBase)({
  flexShrink: 0,
  width: REV_STRIP_THUMB_WIDTH,
  height: REV_STRIP_THUMB_HEIGHT,
  borderRadius: 8,
  border: '2px dashed rgba(255, 255, 255, 0.6)',
  backgroundColor: 'rgba(0, 0, 0, 0.25)',
  color: '#fff',
  transition: 'background-color 0.16s ease, scale 0.14s ease',
  '& svg': { fontSize: 20 },
  '&:active': { scale: '0.92' },
  '&:focus-visible': { outline: '2px solid #fff', outlineOffset: 2 },
  '&.Mui-disabled': { opacity: 0.7 },
  '@media (hover: hover)': {
    '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
});

const Said = styled('span')({
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

/** A thumb pressed, and maybe picked up and moving. */
interface Press {
  index: number;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  /** Where the pointer is now. */
  x: number;
  /** The strip's scroll when the press began. */
  scroll0: number;
  lifted: boolean;
  timer: number;
  target: HTMLElement;
}

interface Drag {
  from: number;
  over: number;
  /** How far the dragged thumb has moved, in pixels along the strip. */
  delta: number;
}

function thumbIn(scroller: HTMLElement | null, id: string | undefined) {
  return Array.from(
    scroller?.querySelectorAll<HTMLElement>('[data-rev-id]') ?? []
  ).find((node) => node.dataset.revId === id);
}

/**
 * The Revs of a set being made, along the bottom of the editor: tap one to
 * edit it, + to add another, × to take the one being edited out, and drag
 * to change the order (a mouse drags at once; a finger rests on a thumb
 * first, so a quick swipe still scrolls). On a keyboard, the arrow keys
 * move along, Alt with an arrow moves the thumb, and Delete takes it out.
 */
export function RevBatchStrip({
  items,
  active,
  max,
  disabled = false,
  adding = false,
  onSelect,
  onAdd,
  onRemove,
  onReorder,
}: RevBatchStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<Press | null>(null);
  const edgeFrameRef = useRef(0);
  // The click that ends a drag must not also pick the thumb.
  const swallowClickRef = useRef(false);
  // A thumb moved with the keyboard keeps the focus in its new place.
  const focusIdRef = useRef<string | null>(null);
  // A thumb taken out with the keyboard hands the focus to its neighbour.
  const handOffRef = useRef<{ from: string; to?: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [settling, setSettling] = useState(false);
  const [said, setSaid] = useState('');
  const count = items.length;
  const activeId = items[active]?.id;

  const end = useCallback(() => {
    const press = pressRef.current;
    if (press) window.clearTimeout(press.timer);
    pressRef.current = null;
    window.cancelAnimationFrame(edgeFrameRef.current);
    setDrag(null);
  }, []);

  useEffect(() => end, [end]);

  // Posting started: whatever is held is let go where it was.
  useEffect(() => {
    if (disabled) end();
  }, [disabled, end]);

  /** Where the held thumb is, from the pointer and how far the strip has scrolled. */
  const measure = (press: Press): Drag => {
    const scrolled =
      (scrollerRef.current?.scrollLeft ?? press.scroll0) - press.scroll0;
    const delta = press.x - press.startX + scrolled;
    const over = Math.min(
      count - 1,
      Math.max(0, press.index + Math.round(delta / PITCH))
    );
    return { from: press.index, over, delta };
  };

  const follow = (press: Press) => setDrag(measure(press));

  // Held near either end, the strip scrolls along so far thumbs can be
  // reached.
  const scrollAtEdges = () => {
    const step = () => {
      const press = pressRef.current;
      const scroller = scrollerRef.current;
      if (!press?.lifted || !scroller) return;
      const box = scroller.getBoundingClientRect();
      const by =
        box.width <= 0
          ? 0
          : press.x < box.left + EDGE_PX
            ? -EDGE_STEP_PX
            : press.x > box.right - EDGE_PX
              ? EDGE_STEP_PX
              : 0;
      if (by) {
        const before = scroller.scrollLeft;
        scroller.scrollLeft += by;
        if (scroller.scrollLeft !== before) follow(press);
      }
      edgeFrameRef.current = window.requestAnimationFrame(step);
    };
    window.cancelAnimationFrame(edgeFrameRef.current);
    edgeFrameRef.current = window.requestAnimationFrame(step);
  };

  const lift = (press: Press) => {
    press.lifted = true;
    try {
      press.target.setPointerCapture?.(press.pointerId);
    } catch {
      // The pointer is already gone; its pointerup ends the drag.
    }
    if (press.touch) navigator.vibrate?.(8);
    follow(press);
    scrollAtEdges();
  };

  const say = (to: number) =>
    setSaid(`Rev moved to position ${to + 1} of ${count}`);

  const onThumbPointerDown =
    (index: number) => (event: PointerEvent<HTMLElement>) => {
      if (disabled || pressRef.current) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const press: Press = {
        index,
        pointerId: event.pointerId,
        touch: event.pointerType === 'touch',
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        scroll0: scrollerRef.current?.scrollLeft ?? 0,
        lifted: false,
        timer: 0,
        target: event.currentTarget,
      };
      if (press.touch) {
        press.timer = window.setTimeout(() => {
          if (pressRef.current === press) lift(press);
        }, REV_STRIP_PRESS_MS);
      }
      pressRef.current = press;
    };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press || event.pointerId !== press.pointerId) return;
    press.x = event.clientX;
    if (press.lifted) {
      follow(press);
      return;
    }
    const dx = event.clientX - press.startX;
    if (press.touch) {
      // Moving before the thumb is picked up is scrolling the strip.
      if (Math.hypot(dx, event.clientY - press.startY) > SCROLL_START_PX) {
        end();
      }
    } else if (Math.abs(dx) > DRAG_START_PX) {
      lift(press);
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (press && event.pointerId === press.pointerId) {
      if (press.lifted) {
        swallowClickRef.current = true;
        const { from, over } = measure(press);
        if (over !== from) {
          setSettling(true);
          onReorder(from, over);
          say(over);
        }
      }
      end();
    }
    // The click a drop brings comes straight after it; a later one is a
    // new tap.
    if (swallowClickRef.current) {
      window.setTimeout(() => {
        swallowClickRef.current = false;
      }, 0);
    }
  };

  // Escape puts a held thumb back. The editor would take it as closing, so
  // it goes no further.
  const lifted = drag !== null;
  useEffect(() => {
    if (!lifted) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      swallowClickRef.current = true;
      end();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [lifted, end]);

  // Once a finger has picked a thumb up, it drags rather than scrolls. And a
  // mouse wheel, which only turns up and down, scrolls the strip along, so
  // the far thumbs and the + can be reached in a short window. Passive
  // React listeners can't stop a scroll, so these are added by hand.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onTouchMove = (event: TouchEvent) => {
      if (pressRef.current?.lifted) event.preventDefault();
    };
    const onWheel = (event: WheelEvent) => {
      const room = scroller.scrollWidth - scroller.clientWidth;
      if (
        room <= 0 ||
        event.ctrlKey ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      ) {
        return;
      }
      event.preventDefault();
      // Lines or pages, from some mice, in pixels.
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? scroller.clientWidth
            : 1;
      scroller.scrollLeft += event.deltaY * unit;
    };
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('wheel', onWheel);
    };
  }, []);

  // The new order is drawn without the slide; read back once so the
  // browser takes it in before the slide comes back.
  useLayoutEffect(() => {
    if (!settling) return;
    void scrollerRef.current?.offsetWidth;
    setSettling(false);
  }, [settling]);

  useLayoutEffect(() => {
    const id = focusIdRef.current;
    const handOff = handOffRef.current;
    focusIdRef.current = null;
    handOffRef.current = null;
    if (id) thumbIn(scrollerRef.current, id)?.focus();
    // Taken out: the focus would fall back to the page.
    else if (handOff && !items.some((item) => item.id === handOff.from)) {
      thumbIn(scrollerRef.current, handOff.to)?.focus();
    }
  }, [items]);

  // The Rev being edited stays in sight.
  useEffect(() => {
    thumbIn(scrollerRef.current, activeId)?.scrollIntoView?.({
      inline: 'nearest',
      block: 'nearest',
    });
  }, [activeId, count]);

  const onThumbKeyDown =
    (index: number) => (event: KeyboardEvent<HTMLElement>) => {
      if (disabled) return;
      const step =
        event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (step) {
        event.preventDefault();
        const to = index + step;
        if (to < 0 || to >= count) return;
        if (event.altKey) {
          focusIdRef.current = items[index].id;
          onReorder(index, to);
          say(to);
        } else {
          thumbIn(scrollerRef.current, items[to].id)?.focus();
        }
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && count > 1) {
        event.preventDefault();
        handOffRef.current = {
          from: items[index].id,
          to: (items[index + 1] ?? items[index - 1])?.id,
        };
        onRemove(index);
      }
    };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!swallowClickRef.current) return;
    swallowClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  /** Where a thumb is drawn while another is dragged past it. */
  const shiftOf = (index: number): string | undefined => {
    if (!drag) return undefined;
    const { from, over, delta } = drag;
    if (index === from) return `translateX(${delta}px)`;
    if (from < over && index > from && index <= over) {
      return `translateX(${-PITCH}px)`;
    }
    if (over < from && index >= over && index < from) {
      return `translateX(${PITCH}px)`;
    }
    return undefined;
  };

  return (
    <>
      <Scroller
        ref={scrollerRef}
        role="list"
        aria-label="Revs in this set"
        data-settling={settling ? '' : undefined}
        onPointerDownCapture={() => {
          swallowClickRef.current = false;
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={end}
        onClickCapture={onClickCapture}
        data-testid="rev-strip"
      >
        {items.map((item, index) => {
          const current = index === active;
          return (
            <Item
              key={item.id}
              role="listitem"
              data-lifted={drag?.from === index ? '' : undefined}
              style={{ transform: shiftOf(index) }}
            >
              <Thumb
                aria-label={`Rev ${index + 1} of ${count}${item.type === 'video' ? ', video' : ''}${item.unkept ? ', not kept on this device' : ''}`}
                aria-current={current ? 'true' : undefined}
                disabled={disabled}
                disableRipple
                data-rev-id={item.id}
                onPointerDown={onThumbPointerDown(index)}
                onKeyDown={onThumbKeyDown(index)}
                // A finger held on a thumb would open the phone's own menu.
                onContextMenu={(event) => event.preventDefault()}
                onClick={() => onSelect(index)}
                data-testid="rev-strip-thumb"
              >
                {item.src ? (
                  <img src={item.src} alt="" draggable={false} />
                ) : (
                  item.type === 'video' && <VideocamIcon />
                )}
              </Thumb>
              {item.unkept && (
                <Unkept>
                  <CloudOffIcon />
                </Unkept>
              )}
              {current && count > 1 && !disabled && (
                <Remove
                  aria-label={`Remove Rev ${index + 1}`}
                  data-close-x="solid"
                  onClick={() => onRemove(index)}
                >
                  <CloseIcon />
                </Remove>
              )}
            </Item>
          );
        })}
        {count < max && (
          <Item role="listitem">
            <Add
              aria-label="Add another Rev"
              title="Add another Rev"
              disabled={disabled || adding}
              onClick={onAdd}
            >
              {adding ? (
                <CircularProgress
                  size={16}
                  thickness={5}
                  sx={{ color: '#fff' }}
                />
              ) : (
                <AddIcon />
              )}
            </Add>
          </Item>
        )}
      </Scroller>
      <Said aria-live="polite">{said}</Said>
    </>
  );
}
