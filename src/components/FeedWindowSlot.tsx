import { useEffect, useRef, useState, type ReactNode } from 'react';
import { styled } from '@mui/material/styles';
import { watchFeedWindow } from '../utils/feedWindow';
import { FeedWindowNearContext } from '../hooks/useFeedWindowNear';

/** How long a card that came back keeps the height it had while away. */
export const FEED_SLOT_SETTLE_MS = 1000;

// Lays its card out the way qapp-core's list row does, so the card keeps
// its width and margins with or without this box around it.
const Slot = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  width: '100%',
  minWidth: 0,
});

type SlotState = {
  /** While away: the height the card had. */
  away: number | null;
  /** Just back: the height to keep while the card renders again. */
  hold: number | null;
  /** Within NEAR of the screen. */
  near: boolean;
};

const SHOWN: SlotState = { away: null, hold: null, near: false };

/**
 * One feed card's place. Far from the screen the card is unmounted, with
 * its pictures, videos and avatars, and an empty box of its height keeps
 * the page the same length. Near the screen again, the card comes back.
 */
export function FeedWindowSlot({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<SlotState>(SHOWN);
  const awayRef = useRef<number | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return watchFeedWindow(element, (place, height) => {
      if (place === 'near') {
        const kept = awayRef.current;
        awayRef.current = null;
        setState((current) => {
          if (kept !== null) return { away: null, hold: kept, near: true };
          return current.near ? current : { ...current, near: true };
        });
        return;
      }
      if (place === 'middle') {
        setState((current) =>
          current.near ? { ...current, near: false } : current
        );
        return;
      }
      if (awayRef.current !== null || height <= 0) return;
      awayRef.current = height;
      setState({ away: height, hold: null, near: false });
    });
  }, []);

  // The card first shows a skeleton, then itself: hold the height it had
  // meanwhile, so nothing above the screen shrinks and grows again.
  useEffect(() => {
    if (state.hold === null) return;
    const timer = window.setTimeout(() => {
      setState((current) =>
        current.hold === null ? current : { ...current, hold: null }
      );
    }, FEED_SLOT_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [state.hold]);

  const away = state.away !== null;
  return (
    <Slot
      ref={ref}
      data-feed-slot={away ? 'away' : 'shown'}
      style={
        away
          ? { height: state.away ?? undefined }
          : state.hold !== null
            ? { minHeight: state.hold }
            : undefined
      }
    >
      {away ? null : (
        <FeedWindowNearContext.Provider value={state.near}>
          {children}
        </FeedWindowNearContext.Provider>
      )}
    </Slot>
  );
}
