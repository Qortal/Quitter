import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a failed count search waits before each extra try. */
export const SEARCH_RETRY_DELAYS_MS = [3_000, 10_000];

/**
 * A like, repost, or reply count search fails when the node is slow or when
 * Home or a return from idle releases the request queues. Showing 0 after
 * that is wrong, so the search tries again before giving up.
 *
 * `attempt` goes up on each retry: put it in the fetch effect's
 * dependencies. `retryLater()` returns false once the tries are used up.
 */
export function useSearchRetry(resetKey: string) {
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setAttempt(0);
    return () => clearTimeout(timer.current);
  }, [resetKey]);

  const retryLater = useCallback(() => {
    const delay = SEARCH_RETRY_DELAYS_MS[attempt];
    if (delay === undefined) return false;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAttempt((value) => value + 1), delay);
    return true;
  }, [attempt]);

  return { attempt, retryLater };
}
