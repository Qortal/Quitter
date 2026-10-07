import { useEffect, useState } from 'react';

/**
 * Whether Torq is on screen: not while the app or window is in the
 * background (document.hidden), nor while `element` has no place on screen.
 *
 * Qortal Hub hides the tabs not in front with display:none, and a Q-App in a
 * tab hidden that way isn't told: document.hidden stays false and nothing is
 * resized. Only an IntersectionObserver notices, as `element` stops
 * intersecting. It goes by layout and clipping, never by what is drawn on
 * top, so a sheet or dialog over `element` doesn't count as hidden; one that
 * slides or turns could, so watch something that stays put.
 *
 * Without IntersectionObserver (tests, old WebViews) only document.hidden
 * counts.
 */
export function useShownOnScreen(element: Element | null): boolean {
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );
  // Taken as in view until told otherwise, so the first report (nearly
  // always "in view") changes nothing.
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      // Reports that arrive together come in order: the last one stands.
      const latest = entries[entries.length - 1];
      if (latest) setInView(latest.isIntersecting);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      // With nothing watched, an old "out of view" mustn't hold.
      setInView(true);
    };
  }, [element]);

  return !pageHidden && inView;
}
