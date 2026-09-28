/** Pixels of loaded feed to keep below the viewport. Phones keep a shorter buffer. */
export function feedPrefetchTarget(viewport: number, phone: boolean): number {
  if (viewport <= 0) return 0;
  return viewport * (phone ? 3 : 4);
}

export function shouldPrefetchFeed(
  bufferBelowPx: number,
  viewport: number,
  phone: boolean
): boolean {
  if (viewport <= 0) return false;
  return bufferBelowPx < feedPrefetchTarget(viewport, phone);
}

/**
 * checkMs: how often a scrolling feed looks at what is left below.
 * settleMs: how long new rows get to lay out before they are measured.
 * dryRestMs / errorRestMs: how long the feed stops asking after pages that
 * brought nothing, or after a failed page.
 */
export function feedLoadAheadTiming(phone: boolean): {
  checkMs: number;
  settleMs: number;
  dryRestMs: number;
  errorRestMs: number;
} {
  if (phone) {
    return {
      checkMs: 200,
      settleMs: 80,
      dryRestMs: 12_000,
      errorRestMs: 8_000,
    };
  }
  return { checkMs: 120, settleMs: 50, dryRestMs: 8_000, errorRestMs: 5_000 };
}

/** Pages in a row that add nothing before the feed rests. Hidden accounts can empty a page. */
export const FEED_DRY_LOADS = 3;

export type FeedMeasure = {
  /** Pixels of loaded feed, placeholders included, below the bottom of the screen. */
  below: number;
  viewport: number;
  /** Bottom of the loaded feed in page coordinates. Scrolling does not move it. */
  end: number;
};

export type FeedLoadAhead = {
  /** Load the next page now if the feed below the screen is running short. */
  check: () => void;
  stop: () => void;
};

/**
 * Keeps a few screens of posts loaded below the reader while they scroll,
 * one page at a time, so the end of the feed is not where they wait.
 */
export function createFeedLoadAhead(options: {
  measure: () => FeedMeasure | null;
  /** Null while the list cannot page yet. */
  loadMore: () => Promise<unknown> | null;
  phone: () => boolean;
  hidden?: () => boolean;
  now?: () => number;
  later?: (run: () => void, ms: number) => unknown;
}): FeedLoadAhead {
  const now = options.now ?? Date.now;
  const later =
    options.later ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const hidden =
    options.hidden ??
    (() => typeof document !== 'undefined' && Boolean(document.hidden));
  let loading = false;
  let stopped = false;
  let restUntil = 0;
  let dry = 0;

  const check = () => {
    if (stopped || loading || hidden() || now() < restUntil) return;
    const start = options.measure();
    if (!start) return;
    const phone = options.phone();
    if (!shouldPrefetchFeed(start.below, start.viewport, phone)) {
      dry = 0;
      return;
    }
    const request = options.loadMore();
    if (!request) return;
    const timing = feedLoadAheadTiming(phone);
    loading = true;

    const finish = (failed: boolean) => {
      later(() => {
        loading = false;
        if (stopped) return;
        if (failed) {
          restUntil = now() + timing.errorRestMs;
          return;
        }
        const end = options.measure();
        const grew = end ? end.end - start.end : 0;
        dry = grew < start.viewport / 4 ? dry + 1 : 0;
        if (dry >= FEED_DRY_LOADS) {
          dry = 0;
          restUntil = now() + timing.dryRestMs;
          return;
        }
        check();
      }, timing.settleMs);
    };

    request.then(
      () => finish(false),
      () => finish(true)
    );
  };

  return {
    check,
    stop: () => {
      stopped = true;
    },
  };
}
