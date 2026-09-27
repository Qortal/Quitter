import { describe, expect, it } from 'vitest';
import {
  feedPrefetchTarget,
  feedPrefetchTiming,
  shouldPrefetchFeed,
} from '../../utils/feedPrefetch';

describe('feedPrefetch', () => {
  it('keeps a shorter idle buffer on a phone than in Hub', () => {
    expect(feedPrefetchTiming(true).maxPages).toBeLessThan(
      feedPrefetchTiming(false).maxPages
    );
    expect(feedPrefetchTiming(true).idleMs).toBeGreaterThan(
      feedPrefetchTiming(false).idleMs
    );
    expect(feedPrefetchTarget(800, true)).toBeLessThan(
      feedPrefetchTarget(800, false)
    );
  });

  it('prefetches when the loaded feed below the screen is thin', () => {
    expect(shouldPrefetchFeed(400, 800, true)).toBe(true);
    expect(shouldPrefetchFeed(2000, 800, true)).toBe(false);
    expect(shouldPrefetchFeed(1500, 800, false)).toBe(true);
    expect(shouldPrefetchFeed(0, 0, false)).toBe(false);
  });
});