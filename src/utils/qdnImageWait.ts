/**
 * Pictures that are a QDN resource of their own, such as a Q-MEME meme linked
 * in a post. A reader's node often gets the file seconds or minutes after the
 * post that links it, so a first try at the picture can fail while the file
 * is still on its way. These helpers wait for the node to have it.
 */
import { waitForQdnResource } from './qdnAttachments';
import { isMobileGoClient } from './qdnMemoryCache';

export type QdnImageResource = {
  service: string;
  name: string;
  identifier: string;
};

export type QdnImageWaitResult = 'ready' | 'failed' | 'stopped';

/** How long a picture is waited for before its card says it failed. */
export const QDN_IMAGE_WAIT_MS = 5 * 60_000;

/** Statuses that mean the file will not arrive. */
const GIVE_UP_ON = ['BUILD_FAILED', 'UNSUPPORTED', 'BLOCKED'];

/**
 * How long into a wait NOT_PUBLISHED is not yet believed: a post can reach a
 * reader's node before the transaction of a picture published moments ago.
 */
export const QDN_IMAGE_UNPUBLISHED_GRACE_MS = 60_000;

/** Whether `status`, seen `waitedMs` into a wait, means the file will not come. */
function givesUp(status: string, waitedMs: number): boolean {
  if (status === 'NOT_PUBLISHED') {
    return waitedMs >= QDN_IMAGE_UNPUBLISHED_GRACE_MS;
  }
  return GIVE_UP_ON.includes(status);
}

// Services are upper case, which keeps out the node's own API paths such as
// /arbitrary/resource/status/….
const RESOURCE_PATH = /^\/arbitrary\/([A-Z0-9_]+)\/([^/?#]+)\/([^/?#]+)/;

/** The resource behind an `/arbitrary/SERVICE/NAME/IDENTIFIER` picture URL. */
export function qdnImageResource(src: string): QdnImageResource | null {
  const match = RESOURCE_PATH.exec(src);
  if (!match) return null;
  try {
    return {
      service: decodeURIComponent(match[1]),
      name: decodeURIComponent(match[2]),
      identifier: decodeURIComponent(match[3]),
    };
  } catch {
    return null;
  }
}

/** Soon at first, then every few seconds: a file can take minutes to come. */
export function qdnImagePollDelay(check: number): number {
  return Math.min(8_000, Math.round(1_000 * 1.6 ** check));
}

let waiting = 0;
const queue: Array<() => void> = [];

function waitLimit(): number {
  // GO shares one WebView thread and one node connection between Q-Apps.
  return isMobileGoClient() ? 2 : 4;
}

/** A place among the few pictures waited for at once, or false if stopped first. */
function takeTurn(signal: AbortSignal): Promise<boolean> {
  if (waiting < waitLimit()) {
    waiting += 1;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const start = () => {
      signal.removeEventListener('abort', leave);
      waiting += 1;
      resolve(true);
    };
    const leave = () => {
      const at = queue.indexOf(start);
      if (at >= 0) queue.splice(at, 1);
      resolve(false);
    };
    queue.push(start);
    signal.addEventListener('abort', leave, { once: true });
  });
}

function endTurn() {
  waiting -= 1;
  while (waiting < waitLimit() && queue.length) queue.shift()?.();
}

/**
 * Waits until the node has the picture, taking turns with other pictures so
 * a feed full of them does not flood the node. 'stopped' means `signal` ended
 * the wait first, such as when the card scrolled away.
 */
export async function waitForQdnImage(
  resource: QdnImageResource,
  options: {
    signal: AbortSignal;
    timeoutMs: number;
    /**
     * When the picture was first found missing. The grace for a picture
     * not published yet counts from then, not from each new wait, so
     * scrolling away and back doesn't restart it.
     */
    graceFrom?: number;
  }
): Promise<QdnImageWaitResult> {
  const { signal } = options;
  const startedAt = Date.now();
  const graceFrom = options.graceFrom ?? startedAt;
  const giveUpAt = startedAt + options.timeoutMs;
  if (signal.aborted) return 'stopped';
  if (options.timeoutMs <= 0) return 'failed';
  if (!(await takeTurn(signal))) return 'stopped';
  try {
    const ready = await waitForQdnResource(
      resource.name,
      resource.service,
      resource.identifier,
      {
        signal,
        // Time spent in line counts towards both limits.
        giveUpOn: (status) => givesUp(status, Date.now() - graceFrom),
        timeoutMs: Math.max(0, giveUpAt - Date.now()),
        pollDelayMs: qdnImagePollDelay,
      }
    );
    if (signal.aborted) return 'stopped';
    return ready ? 'ready' : 'failed';
  } finally {
    endTurn();
  }
}
