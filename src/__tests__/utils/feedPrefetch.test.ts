import { describe, expect, it, vi } from 'vitest';
import {
  FEED_DRY_LOADS,
  createFeedLoadAhead,
  feedLoadAheadTiming,
  feedPrefetchTarget,
  shouldPrefetchFeed,
  type FeedMeasure,
} from '../../utils/feedPrefetch';

describe('feedPrefetch', () => {
  it('keeps a shorter buffer on a phone than in Hub', () => {
    expect(feedPrefetchTarget(800, true)).toBeLessThan(
      feedPrefetchTarget(800, false)
    );
  });

  it('prefetches when the loaded feed below the screen is thin', () => {
    expect(shouldPrefetchFeed(400, 800, true)).toBe(true);
    expect(shouldPrefetchFeed(3000, 800, true)).toBe(false);
    expect(shouldPrefetchFeed(2000, 800, false)).toBe(true);
    expect(shouldPrefetchFeed(4000, 800, false)).toBe(false);
    expect(shouldPrefetchFeed(0, 0, false)).toBe(false);
  });
});

/** A feed whose loaded height below the screen the test controls. */
function feedHarness(options: { below: number; phone?: boolean }) {
  const viewport = 800;
  let below = options.below;
  let end = 5000;
  let time = 0;
  const timers: Array<() => void> = [];
  const pending: Array<{ resolve: () => void; reject: () => void }> = [];
  const loadMore = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        pending.push({ resolve, reject });
      })
  );
  const measure = (): FeedMeasure => ({ below, viewport, end });
  const loadAhead = createFeedLoadAhead({
    measure,
    loadMore,
    phone: () => Boolean(options.phone),
    hidden: () => false,
    now: () => time,
    later: (run) => {
      timers.push(run);
    },
  });

  return {
    loadAhead,
    loadMore,
    /** The page arrives and grows the loaded feed by `grow` pixels. */
    async finishPage(grow: number, fail = false) {
      const page = pending.shift();
      if (!page) throw new Error('no page in flight');
      below += grow;
      end += grow;
      if (fail) page.reject();
      else page.resolve();
      await Promise.resolve();
      await Promise.resolve();
      timers.splice(0).forEach((run) => run());
    },
    scrollDown(px: number) {
      below -= px;
    },
    advance(ms: number) {
      time += ms;
    },
  };
}

describe('createFeedLoadAhead', () => {
  it('loads the next page while the reader is still scrolling', () => {
    const feed = feedHarness({ below: 1200 });

    feed.loadAhead.check();
    feed.loadAhead.check();

    expect(feed.loadMore).toHaveBeenCalledTimes(1);
  });

  it('does not load while enough posts are already below the screen', () => {
    const feed = feedHarness({ below: 5000 });
    feed.loadAhead.check();
    expect(feed.loadMore).not.toHaveBeenCalled();
  });

  it('keeps loading pages until a few screens are ready below', async () => {
    const feed = feedHarness({ below: 300 });

    feed.loadAhead.check();
    await feed.finishPage(1600);
    expect(feed.loadMore).toHaveBeenCalledTimes(2);

    await feed.finishPage(1600);
    expect(feed.loadMore).toHaveBeenCalledTimes(2);
  });

  it('rests after pages in a row that add nothing, then tries again', async () => {
    const feed = feedHarness({ below: 300 });

    feed.loadAhead.check();
    for (let page = 0; page < FEED_DRY_LOADS; page += 1) {
      await feed.finishPage(0);
    }
    expect(feed.loadMore).toHaveBeenCalledTimes(FEED_DRY_LOADS);

    feed.loadAhead.check();
    expect(feed.loadMore).toHaveBeenCalledTimes(FEED_DRY_LOADS);

    feed.advance(feedLoadAheadTiming(false).dryRestMs);
    feed.loadAhead.check();
    expect(feed.loadMore).toHaveBeenCalledTimes(FEED_DRY_LOADS + 1);
  });

  it('counts growth that the reader scrolled past as progress', async () => {
    const feed = feedHarness({ below: 300 });

    feed.loadAhead.check();
    feed.scrollDown(250);
    await feed.finishPage(1400);
    feed.scrollDown(900);
    await feed.finishPage(1400);
    feed.scrollDown(900);
    await feed.finishPage(1400);

    // Every page grew the feed, so none of them counted as empty.
    expect(feed.loadMore).toHaveBeenCalledTimes(4);
  });

  it('waits after a page fails', async () => {
    const feed = feedHarness({ below: 300 });

    feed.loadAhead.check();
    await feed.finishPage(0, true);
    feed.loadAhead.check();
    expect(feed.loadMore).toHaveBeenCalledTimes(1);

    feed.advance(feedLoadAheadTiming(false).errorRestMs);
    feed.loadAhead.check();
    expect(feed.loadMore).toHaveBeenCalledTimes(2);
  });

  it('asks again once the list is able to page', () => {
    let ready = false;
    const loadMore = vi.fn(() => (ready ? new Promise<void>(() => {}) : null));
    const loadAhead = createFeedLoadAhead({
      measure: () => ({ below: 100, viewport: 800, end: 900 }),
      loadMore,
      phone: () => false,
      hidden: () => false,
    });

    loadAhead.check();
    ready = true;
    loadAhead.check();

    expect(loadMore).toHaveBeenCalledTimes(2);
  });

  it('stops asking once the feed is gone', async () => {
    const feed = feedHarness({ below: 300 });

    feed.loadAhead.check();
    feed.loadAhead.stop();
    await feed.finishPage(0);
    feed.loadAhead.check();

    expect(feed.loadMore).toHaveBeenCalledTimes(1);
  });
});
