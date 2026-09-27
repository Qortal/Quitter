import { useEffect, useRef, useState } from 'react';
import { pageScrollTop, subscribePageScroll } from '../utils/pageScroll';

/** Phone nav: hide while moving down, show on any upward move at any depth. */
export function nextScrollHidden(
  current: number,
  previous: number,
  hidden: boolean,
  topPx = 100,
  minDelta = 8
): boolean {
  if (current <= topPx) return false;
  const diff = current - previous;
  if (diff > minDelta) return true;
  if (diff < -minDelta) return false;
  return hidden;
}

export function useHideOnScroll(
  topRevealPx = 48,
  minDelta = 6,
  revealToken = 0
): boolean {
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);
  const seenReveal = useRef(revealToken);

  useEffect(() => {
    if (revealToken === seenReveal.current) return;
    seenReveal.current = revealToken;
    setHidden(false);
  }, [revealToken]);

  useEffect(() => {
    lastScrollY.current = pageScrollTop();

    const update = () => {
      const current = pageScrollTop();
      const diff = current - lastScrollY.current;

      if (current <= topRevealPx) {
        setHidden(false);
      } else if (Math.abs(diff) > minDelta) {
        setHidden(diff > 0);
      }

      lastScrollY.current = current;
      ticking.current = false;
    };

    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      window.requestAnimationFrame(update);
    };

    return subscribePageScroll(onScroll);
  }, [minDelta, topRevealPx]);

  return hidden;
}
