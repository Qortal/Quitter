import { useEffect, useRef, useState } from 'react';

export function useHideOnScroll(topRevealPx = 48, minDelta = 6): boolean {
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);

  useEffect(() => {
    lastScrollY.current = window.scrollY;

    const update = () => {
      const current = window.scrollY;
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

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [minDelta, topRevealPx]);

  return hidden;
}
