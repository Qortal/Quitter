import { useCallback, useEffect, useRef } from 'react';
import { glidePageToTop } from '../utils/pageScroll';

/**
 * Glides the page to the top. Another tap starts the glide again from where
 * the page is, and the glide stops when its button goes away.
 */
export function useGlideToTop(): () => void {
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);
  return useCallback(() => {
    stopRef.current();
    stopRef.current = glidePageToTop();
  }, []);
}
