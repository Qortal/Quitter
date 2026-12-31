import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * After a miss, how long to wait before asking again (the node fetches the
 * image meanwhile), in ms; then the caller's fallback stays.
 */
export const QDN_IMAGE_RETRY_MS = [4_000, 15_000];

/**
 * A QDN image's URL with `async=true`: Core serves an image it holds at once
 * and answers 404 at once for one it doesn't, fetching it in the background.
 * Without it, a GET for an image the node lacks holds a node thread for about
 * 15 s. `attempt` makes each retry a new request. From Q-Share+.
 */
export function asyncImageUrl(url: string, attempt = 0): string {
  if (!url.startsWith('/arbitrary/')) return url;
  const join = url.includes('?') ? '&' : '?';
  return `${url}${join}async=true${attempt > 0 ? `&retry=${attempt}` : ''}`;
}

interface Tries {
  url: string | null;
  attempt: number;
  waiting: boolean;
  gaveUp: boolean;
}

/**
 * The `src` for a QDN image, asked for without holding the node and asked
 * again a little later while the node fetches it. `src` is null while
 * waiting or once given up, so the caller shows its fallback.
 */
export function useQdnImage(url: string | null | undefined): {
  src: string | null;
  onError: () => void;
} {
  const wanted = url || null;
  const [tries, setTries] = useState<Tries>({
    url: wanted,
    attempt: 0,
    waiting: false,
    gaveUp: false,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current =
    tries.url === wanted
      ? tries
      : { url: wanted, attempt: 0, waiting: false, gaveUp: false };
  const { attempt } = current;
  const local = wanted !== null && !wanted.startsWith('/arbitrary/');

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [wanted]
  );

  const onError = useCallback(() => {
    if (!wanted) return;
    if (local || attempt >= QDN_IMAGE_RETRY_MS.length) {
      setTries({ url: wanted, attempt, waiting: false, gaveUp: true });
      return;
    }
    setTries({ url: wanted, attempt, waiting: true, gaveUp: false });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        setTries({
          url: wanted,
          attempt: attempt + 1,
          waiting: false,
          gaveUp: false,
        }),
      QDN_IMAGE_RETRY_MS[attempt]
    );
  }, [wanted, local, attempt]);

  const src =
    wanted && !current.waiting && !current.gaveUp
      ? asyncImageUrl(wanted, attempt)
      : null;
  return { src, onError };
}
