import { useEffect, useState } from 'react';
import { pageScrollTop, subscribePageScroll } from '../utils/pageScroll';
import { nextScrollHidden } from './useHideOnScroll';

const MOBILE_MAX_WIDTH = 1000;

/**
 * Hide the phone nav while scrolling down. Kept out of the feed so a fling
 * does not re-render every post. GO 3.0 shares one WebView thread with the
 * Q-App iframe, so those re-renders show up as dropped frames.
 */
export function useMobileChromeHidden(): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let chromeHidden = false;
    let last = pageScrollTop();
    let ticking = false;

    const update = () => {
      const narrow = window.innerWidth <= MOBILE_MAX_WIDTH;
      const top = pageScrollTop();
      const next = narrow
        ? nextScrollHidden(top, last, chromeHidden, 100, 8)
        : false;
      last = top;
      if (next !== chromeHidden) {
        chromeHidden = next;
        setHidden(next);
      }
      ticking = false;
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    const stop = subscribePageScroll(onScroll);
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      stop();
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return hidden;
}
