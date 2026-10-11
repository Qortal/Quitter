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

/** Tries again this many times, each after the node says it has the file. */
const MAX_RETRIES = 2;
const WAIT_MS = 60_000;

/**
 * An image on QDN that this node may not have yet, such as a Rev's poster
 * published from another device. The URL is used straight away; if it
 * fails, the node is asked to fetch the file and the image loads again
 * once it is there, instead of staying blank.
 */
export function useQdnImageSrc(
  name: string,
  service: string,
  identifier: string
): { src: string; onError: () => void; failed: boolean } {
  // Published again (an edited Rev's poster): its URL changes with it.
  useSyncExternalStore(subscribeQdnRepublished, qdnRepublishStamp);
  const base = qdnArbitraryUrl(name, service, identifier);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const waitingRef = useRef(false);
  const currentRef = useRef(base);
  currentRef.current = base;

  useEffect(() => {
    setAttempt(0);
    setFailed(false);
    waitingRef.current = false;
  }, [base]);

  const onError = useCallback(() => {
    if (waitingRef.current) return;
    if (attempt >= MAX_RETRIES) {
      setFailed(true);
      return;
    }
    waitingRef.current = true;
    const forUrl = base;
    void waitForQdnResource(name, service, identifier, {
      timeoutMs: WAIT_MS,
      giveUpOn: ['NOT_PUBLISHED'],
    }).then(
      (ready) => {
        waitingRef.current = false;
        if (currentRef.current !== forUrl) return;
        if (ready) setAttempt((count) => count + 1);
        else setFailed(true);
      },
      () => {
        waitingRef.current = false;
        if (currentRef.current === forUrl) setFailed(true);
      }
    );
  }, [attempt, base, name, service, identifier]);

  const src = attempt
    ? `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}`
    : base;
  return { src, onError, failed };
}
