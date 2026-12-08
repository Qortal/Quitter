import { useCallback, useEffect, useState } from 'react';
import { forgetChainLookups } from '../utils/chainTx';

export type Lookup<T> =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; value: T };

/**
 * One thing read off the chain, looked at again after `again` says, while
 * the card is on screen and Torq is showing. An empty key looks up nothing.
 */
export function useChainLookup<T>(
  key: string,
  load: (key: string) => Promise<T>,
  again?: (value: T, looks: number) => number | null
): Lookup<T> & { retry: () => void; refresh: () => void } {
  const [state, setState] = useState<{ key: string; lookup: Lookup<T> }>({
    key,
    lookup: { status: 'loading' },
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Nothing to look up: the lookup stays loading.
    if (!key) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let looks = 0;
    const run = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(run, 5000);
        return;
      }
      looks += 1;
      load(key).then(
        (value) => {
          if (cancelled) return;
          setState({ key, lookup: { status: 'ready', value } });
          const wait = again?.(value, looks);
          if (wait) timer = setTimeout(run, wait);
        },
        () => {
          if (!cancelled) setState({ key, lookup: { status: 'error' } });
        }
      );
    };
    run();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // `load` and `again` are module functions: the key is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => {
    forgetChainLookups(key);
    setState({ key, lookup: { status: 'loading' } });
    setAttempt((value) => value + 1);
  }, [key]);

  // Reads it again, keeping what shows until the new answer is in. The
  // caller has just put a fresh answer in the cache.
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  const lookup: Lookup<T> =
    state.key === key ? state.lookup : { status: 'loading' };
  return { ...lookup, retry, refresh };
}
