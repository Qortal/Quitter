import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Box } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';

export const WHEEL_ITEM_HEIGHT = 40;
const VISIBLE_ITEMS = 5;
const PAD = WHEEL_ITEM_HEIGHT * Math.floor(VISIBLE_ITEMS / 2);
/** Quiet time after the last scroll before the wheel commits to an item. */
const SETTLE_MS = 120;

export interface WheelItem {
  key: string;
  label: string;
}

const Track = styled('div')({
  position: 'relative',
  height: WHEEL_ITEM_HEIGHT * VISIBLE_ITEMS,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  scrollSnapType: 'y mandatory',
  scrollbarWidth: 'none',
  outline: 'none',
  touchAction: 'pan-y',
  '&::-webkit-scrollbar': { display: 'none' },
  '&:focus-visible': {
    borderRadius: 12,
    boxShadow: 'inset 0 0 0 2px currentColor',
  },
});

const Item = styled('div')(({ theme }) => ({
  height: WHEEL_ITEM_HEIGHT,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(0, 1),
  scrollSnapAlign: 'center',
  color: theme.palette.text.secondary,
  fontSize: 17,
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  userSelect: 'none',
  transformOrigin: 'center',
  willChange: 'transform, opacity',
  '&[aria-selected="true"]': {
    color: theme.palette.text.primary,
    fontWeight: 700,
  },
}));

/** Tilt and dim the rows away from the middle, like a drum turning. */
function paintDrum(track: HTMLElement) {
  track
    .querySelectorAll<HTMLElement>('[data-wheel-item]')
    .forEach((node, index) => {
      // Rows from the middle: 0 for the chosen row, ±1 for its neighbours.
      const offset =
        (index * WHEEL_ITEM_HEIGHT - track.scrollTop) / WHEEL_ITEM_HEIGHT;
      const distance = Math.min(Math.abs(offset), 3);
      node.style.transform = `perspective(480px) rotateX(${(-offset * 18).toFixed(1)}deg) scale(${(1 - distance * 0.06).toFixed(3)})`;
      node.style.opacity = String(Math.max(0.22, 1 - distance * 0.3));
    });
}

/** One scrolling column of a wheel picker. */
export function WheelColumn({
  items,
  index,
  onChange,
  label,
  flex = 1,
  align = 'center',
}: {
  items: WheelItem[];
  index: number;
  onChange: (index: number) => void;
  label: string;
  flex?: number;
  align?: 'left' | 'center' | 'right';
}) {
  const id = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const settleTimer = useRef(0);
  const frame = useRef(0);
  const touching = useRef(false);
  const lastScrollAt = useRef(0);
  const placed = useRef(false);

  const scrollToIndex = useCallback((target: number, smooth: boolean) => {
    const track = trackRef.current;
    if (!track) return;
    const top = target * WHEEL_ITEM_HEIGHT;
    if (Math.abs(track.scrollTop - top) < 1) return;
    if (smooth && typeof track.scrollTo === 'function') {
      track.scrollTo({ top, behavior: 'smooth' });
    } else {
      track.scrollTop = top;
    }
  }, []);

  // Follow the value when something else changes it (a preset, or a
  // neighbouring column pulling the time back into range).
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    if (touching.current) return;
    scrollToIndex(index, placed.current);
    placed.current = true;
    paintDrum(track);
  }, [index, items.length, scrollToIndex]);

  useEffect(
    () => () => {
      window.clearTimeout(settleTimer.current);
      window.cancelAnimationFrame(frame.current);
    },
    []
  );

  const settle = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    touching.current = false;
    const next = Math.max(
      0,
      Math.min(
        items.length - 1,
        Math.round(track.scrollTop / WHEEL_ITEM_HEIGHT)
      )
    );
    if (next !== indexRef.current) onChangeRef.current(next);
    else scrollToIndex(next, true);
  }, [items.length, scrollToIndex]);

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    lastScrollAt.current = Date.now();
    window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => paintDrum(track));
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(settle, SETTLE_MS);
  };

  const step = (next: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    if (clamped !== index) onChange(clamped);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      PageUp: index - 5,
      PageDown: index + 5,
      Home: 0,
      End: items.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    step(moves[event.key]);
  };

  return (
    <Box sx={{ flex, minWidth: 0, position: 'relative', zIndex: 1 }}>
      <Track
        ref={trackRef}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        aria-activedescendant={`${id}-${index}`}
        data-testid={`wheel-${label}`}
        onScroll={handleScroll}
        onPointerDown={() => {
          touching.current = true;
        }}
        onPointerUp={() => {
          // A press that never scrolled leaves the column free to follow.
          const pressedAt = Date.now();
          window.setTimeout(() => {
            if (lastScrollAt.current < pressedAt) touching.current = false;
          }, SETTLE_MS * 2);
        }}
        onWheel={() => {
          touching.current = true;
        }}
        onKeyDown={handleKeyDown}
      >
        <div style={{ height: PAD }} aria-hidden />
        {items.map((item, itemIndex) => (
          <Item
            key={item.key}
            id={`${id}-${itemIndex}`}
            role="option"
            aria-selected={itemIndex === index}
            data-wheel-item=""
            style={{
              justifyContent:
                align === 'left'
                  ? 'flex-start'
                  : align === 'right'
                    ? 'flex-end'
                    : 'center',
            }}
            onClick={() => {
              touching.current = false;
              if (itemIndex === index) scrollToIndex(itemIndex, true);
              else onChange(itemIndex);
            }}
          >
            {item.label}
          </Item>
        ))}
        <div style={{ height: PAD }} aria-hidden />
      </Track>
    </Box>
  );
}

/**
 * Columns that turn like drums, with the chosen row held in a band across the
 * middle. Each child is a WheelColumn.
 */
export function WheelPicker({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={(theme) => ({
        position: 'relative',
        display: 'flex',
        gap: 0.5,
        px: 1,
        maskImage:
          'linear-gradient(to bottom, transparent, #000 32%, #000 68%, transparent)',
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent, #000 32%, #000 68%, transparent)',
        '&::before': {
          content: '""',
          position: 'absolute',
          left: 4,
          right: 4,
          top: PAD,
          height: WHEEL_ITEM_HEIGHT,
          borderRadius: '12px',
          backgroundColor: alpha(
            theme.palette.primary.main,
            theme.palette.mode === 'dark' ? 0.16 : 0.1
          ),
          border: `1px solid ${alpha(theme.palette.primary.main, 0.32)}`,
          pointerEvents: 'none',
        },
      })}
    >
      {children}
    </Box>
  );
}
