import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { styled } from '@mui/system';
import { pageScrollTop, subscribePageScroll } from '../utils/pageScroll';
import {
  canPullFrom,
  pullDirection,
  pullDistance,
  PULL_HOLD_PX,
  PULL_MAX_SPIN_MS,
  PULL_MIN_SPIN_MS,
  PULL_SETTLE_MS,
  PULL_SLOP_PX,
  PULL_TRIGGER_PX,
} from '../utils/pullToRefresh';

type PullPhase = 'idle' | 'pulling' | 'armed' | 'refreshing' | 'settling';

const PUCK_PX = 40;
const ARC_R = 9;
const ARC_LENGTH = 2 * Math.PI * ARC_R;
const SETTLE_EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

const Stage = styled('div')({
  position: 'relative',
});

const Indicator = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: 0,
  left: '50%',
  zIndex: 1,
  width: PUCK_PX,
  height: PUCK_PX,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
  background: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 4px 14px rgba(0, 0, 0, 0.45)'
      : '0 4px 14px rgba(0, 0, 0, 0.14)',
  color: theme.palette.text.secondary,
  '&[data-phase="armed"], &[data-phase="refreshing"]': {
    color: theme.palette.primary.main,
  },
  '& svg': {
    display: 'block',
    transition: 'color 160ms ease',
  },
  '&[data-phase="armed"] svg': {
    animation: 'torqPullPop 260ms cubic-bezier(0.3, 1.6, 0.5, 1)',
  },
  '&[data-phase="refreshing"] svg': {
    animation: 'torqPullSpin 0.9s linear infinite',
  },
  '&[data-phase="refreshing"] circle[data-arc]': {
    animation: 'torqPullDash 1.4s ease-in-out infinite',
  },
  '@keyframes torqPullPop': {
    '0%': { transform: 'scale(1)' },
    '45%': { transform: 'scale(1.22)' },
    '100%': { transform: 'scale(1)' },
  },
  '@keyframes torqPullSpin': {
    from: { transform: 'rotate(0deg)' },
    to: { transform: 'rotate(360deg)' },
  },
  '@keyframes torqPullDash': {
    '0%': {
      strokeDasharray: `1 ${ARC_LENGTH}`,
      strokeDashoffset: 0,
    },
    '50%': {
      strokeDasharray: `${ARC_LENGTH * 0.72} ${ARC_LENGTH}`,
      strokeDashoffset: -ARC_LENGTH * 0.14,
    },
    '100%': {
      strokeDasharray: `${ARC_LENGTH * 0.72} ${ARC_LENGTH}`,
      strokeDashoffset: -ARC_LENGTH,
    },
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none !important',
    '& svg': { animation: 'none !important' },
  },
}));

const Content = styled('div')({
  // A transform makes this the box a position: fixed child is laid out in,
  // so a full-screen portrait video opened mid-refresh would sit inside the
  // feed. Drop the hold offset while one is open; it covers the gap anyway.
  '&:has([data-portrait-stage="true"])': {
    transform: 'none !important',
    transition: 'none !important',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none !important',
  },
});

const ScreenReaderText = styled('span')({
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
});

function buzz() {
  // A framed Q-App cannot vibrate; the browser only logs a warning.
  if (window.top !== window.self) return;
  try {
    navigator.vibrate?.(8);
  } catch {
    // Not every WebView exposes vibration.
  }
}

/**
 * Pull the feed down from the top to reload it. The content follows the
 * finger with some give, a spinner comes out from under the header, and the
 * feed eases back up once the refresh is done.
 */
export function PullToRefresh({
  enabled,
  onRefresh,
  header,
  label = 'Refreshing feed',
  children,
}: {
  enabled: boolean;
  onRefresh: () => Promise<unknown> | unknown;
  /** Stays put while the content below it is pulled. */
  header?: ReactNode;
  /** Read out by screen readers while the refresh runs. */
  label?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<{
    pull: number;
    phase: PullPhase;
    /** Arc rotation; kept as the finger left it so the spin carries on. */
    turn: number;
  }>({ pull: 0, phase: 'idle', turn: 0 });
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const timersRef = useRef(new Set<number>());
  const settleTimerRef = useRef(0);

  const later = useCallback((task: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer);
      task();
    }, ms);
    timersRef.current.add(timer);
    return timer;
  }, []);

  /** A new pull takes over from a feed still easing back up. */
  const cancelSettle = useCallback(() => {
    if (!settleTimerRef.current) return;
    window.clearTimeout(settleTimerRef.current);
    timersRef.current.delete(settleTimerRef.current);
    settleTimerRef.current = 0;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const settle = useCallback(() => {
    cancelSettle();
    setView((prev) => ({ ...prev, pull: 0, phase: 'settling' }));
    settleTimerRef.current = later(() => {
      settleTimerRef.current = 0;
      busyRef.current = false;
      setView({ pull: 0, phase: 'idle', turn: 0 });
    }, PULL_SETTLE_MS);
  }, [cancelSettle, later]);

  const refresh = useCallback(() => {
    busyRef.current = true;
    setView((prev) => ({ ...prev, pull: PULL_HOLD_PX, phase: 'refreshing' }));
    const started = Date.now();
    const done = new Promise<void>((resolve) => {
      later(resolve, PULL_MAX_SPIN_MS);
      let result: unknown;
      try {
        result = onRefreshRef.current();
      } catch (error) {
        result = Promise.reject(error);
      }
      Promise.resolve(result)
        .catch((error) => console.warn('Feed refresh failed:', error))
        .finally(() => resolve());
    });
    void done.then(() => {
      if (!mountedRef.current) return;
      later(settle, Math.max(0, PULL_MIN_SPIN_MS - (Date.now() - started)));
    });
  }, [later, settle]);

  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;

    let tracking = false;
    let pulling = false;
    let armed = false;
    let startX = 0;
    let startY = 0;
    let pendingPull = 0;
    let frame = 0;
    let moveAttached = false;
    let syncFrame = 0;

    const paint = () => {
      frame = 0;
      setView({
        pull: pendingPull,
        phase: armed ? 'armed' : 'pulling',
        turn: pendingPull * 3,
      });
    };

    const stopPull = (refreshNow: boolean) => {
      tracking = false;
      if (!pulling) return;
      pulling = false;
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
      const wasArmed = armed;
      armed = false;
      if (refreshNow && wasArmed) refresh();
      else settle();
    };

    const onTouchStart = (event: TouchEvent) => {
      tracking = false;
      if (busyRef.current || event.touches.length !== 1) return;
      if (pageScrollTop() > 0) return;
      if (!canPullFrom(event.target, root)) return;
      tracking = true;
      pulling = false;
      armed = false;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking) return;
      if (event.touches.length !== 1) {
        stopPull(false);
        return;
      }
      const { clientX, clientY } = event.touches[0];
      if (!pulling) {
        const direction = pullDirection(clientX - startX, clientY - startY);
        if (direction === null) return;
        if (direction === 'other' || pageScrollTop() > 0) {
          tracking = false;
          return;
        }
        pulling = true;
        cancelSettle();
        // Measure from here so the feed does not jump by the slop.
        startY = clientY;
      }
      const dy = clientY - startY;
      if (dy < -PULL_SLOP_PX) {
        // Pushed back past where the pull began: hand the page back to scrolling.
        stopPull(false);
        return;
      }
      if (event.cancelable) event.preventDefault();
      pendingPull = pullDistance(dy);
      const nowArmed = pendingPull >= PULL_TRIGGER_PX;
      if (nowArmed && !armed) buzz();
      armed = nowArmed;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const onTouchEnd = () => stopPull(true);
    const onTouchCancel = () => stopPull(false);

    // A blocking touchmove listener makes the whole feed wait on script
    // before it scrolls, so it is only there while a pull can start.
    const syncMoveListener = () => {
      syncFrame = 0;
      const want = tracking || pageScrollTop() <= 0;
      if (want && !moveAttached) {
        root.addEventListener('touchmove', onTouchMove, { passive: false });
        moveAttached = true;
      } else if (!want && moveAttached) {
        root.removeEventListener('touchmove', onTouchMove);
        moveAttached = false;
      }
    };
    const onScroll = () => {
      if (!syncFrame)
        syncFrame = window.requestAnimationFrame(syncMoveListener);
    };

    syncMoveListener();
    const unsubscribeScroll = subscribePageScroll(onScroll);
    root.addEventListener('touchstart', onTouchStart, { passive: true });
    root.addEventListener('touchend', onTouchEnd);
    root.addEventListener('touchcancel', onTouchCancel);

    return () => {
      unsubscribeScroll();
      if (frame) window.cancelAnimationFrame(frame);
      if (syncFrame) window.cancelAnimationFrame(syncFrame);
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchCancel);
      if (pulling && mountedRef.current) settle();
    };
  }, [cancelSettle, enabled, refresh, settle]);

  const { pull, phase, turn } = view;
  const following = phase === 'pulling' || phase === 'armed';
  const progress = Math.min(1, pull / PULL_TRIGGER_PX);
  const transition = following
    ? 'none'
    : `transform ${PULL_SETTLE_MS}ms ${SETTLE_EASE}, opacity ${PULL_SETTLE_MS}ms ease`;
  // The puck sits in the middle of the gap the feed leaves behind it.
  const puckY = (pull - PUCK_PX) / 2;
  const spinning = phase === 'refreshing' || phase === 'settling';
  const scale =
    phase === 'settling' ? 0.4 : spinning ? 1 : 0.55 + 0.45 * progress;
  const arc = spinning ? 0.72 : 0.08 + 0.72 * progress;

  return (
    <div ref={rootRef} data-testid="pull-to-refresh">
      {header}
      <Stage>
        <Indicator
          data-testid="pull-refresh-indicator"
          data-phase={phase}
          role="status"
          aria-live="polite"
          style={{
            opacity: phase === 'settling' ? 0 : Math.min(1, pull / 28),
            transform: `translate3d(-50%, ${puckY}px, 0) scale(${scale})`,
            transition,
            visibility: phase === 'idle' ? 'hidden' : 'visible',
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r={ARC_R}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={2.6}
            />
            <circle
              data-arc=""
              cx="12"
              cy="12"
              r={ARC_R}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH * arc} ${ARC_LENGTH}`}
              // Past the trigger the arc keeps turning with the finger.
              transform={`rotate(${turn - 90} 12 12)`}
            />
          </svg>
          <ScreenReaderText>
            {phase === 'refreshing' ? label : ''}
          </ScreenReaderText>
        </Indicator>
        <Content
          style={
            phase === 'idle'
              ? undefined
              : { transform: `translate3d(0, ${pull}px, 0)`, transition }
          }
        >
          {children}
        </Content>
      </Stage>
    </div>
  );
}
