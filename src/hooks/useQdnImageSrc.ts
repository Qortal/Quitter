import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  qdnArbitraryUrl,
  qdnRepublishStamp,
  subscribeQdnRepublished,
  waitForQdnResource,
} from '../utils/qdnAttachments';

/**
 * The pause before each new try, once the node says it has the file. A
 * file published a moment ago can still fail to load until its block
 * confirms, so later tries wait longer, about a minute in all.
 */
const RETRY_PAUSES_MS = [0, 4_000, 15_000, 40_000];
const WAIT_MS = 60_000;
/**
 * Until its block confirms, about a minute, a file just published can be
 * "not published". Only after this long is that believed.
 */
export const NEW_FILE_GRACE_MS = 3 * 60_000;

/** Waits `ms`, or less when `signal` aborts first. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const wake = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', wake);
      resolve();
    };
    const timer = window.setTimeout(wake, ms);
    signal.addEventListener('abort', wake, { once: true });
  });
}

/**
 * An image on QDN that this node may not have yet, such as a Rev's poster
 * published from another device, or one published moments ago whose block
 * hasn't confirmed. The URL is used straight away; if it fails, the node is
 * asked to fetch the file and the image loads again once it is there,
 * instead of staying blank.
 */
export function useQdnImageSrc(
  name: string,
  service: string,
  identifier: string,
  /** How many times it loads again before giving up, at most one per pause. */
  { retries = RETRY_PAUSES_MS.length }: { retries?: number } = {}
): { src: string; onError: () => void; failed: boolean } {
  // Published again (an edited Rev's poster): its URL changes with it.
  useSyncExternalStore(subscribeQdnRepublished, qdnRepublishStamp);
  const base = qdnArbitraryUrl(name, service, identifier);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const waitingRef = useRef(false);
  const firstErrorRef = useRef<number | null>(null);
  const stopRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
    waitingRef.current = false;
    firstErrorRef.current = null;
    // Nobody needs this file's status once the image is gone or changed.
    return () => {
      stopRef.current?.abort();
      stopRef.current = null;
    };
  }, [base]);

  const onError = useCallback(() => {
    if (waitingRef.current) return;
    if (attempt >= Math.min(retries, RETRY_PAUSES_MS.length)) {
      setFailed(true);
      return;
    }
    waitingRef.current = true;
    const firstError = firstErrorRef.current ?? Date.now();
    firstErrorRef.current = firstError;
    const stop = new AbortController();
    stopRef.current = stop;
    const { signal } = stop;
    const graceLeft = firstError + NEW_FILE_GRACE_MS - Date.now();
    void waitForQdnResource(name, service, identifier, {
      timeoutMs: Math.max(WAIT_MS, graceLeft),
      giveUpOn: (status) =>
        status === 'NOT_PUBLISHED' &&
        Date.now() - firstError >= NEW_FILE_GRACE_MS,
      // Quick at first, then gently while a new file's block confirms.
      pollDelayMs: (check) => (check < 10 ? 800 : 3_000),
      signal,
    })
      .then(async (ready) => {
        if (ready) await pause(RETRY_PAUSES_MS[attempt], signal);
        return ready;
      })
      .then(
        (ready) => {
          if (signal.aborted) return;
          waitingRef.current = false;
          if (ready) setAttempt((count) => count + 1);
          else setFailed(true);
        },
        () => {
          if (signal.aborted) return;
          waitingRef.current = false;
          setFailed(true);
        }
      );
  }, [attempt, retries, name, service, identifier]);

  const src = attempt
    ? `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}`
    : base;
  return { src, onError, failed };
}
