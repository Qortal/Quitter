/** How long the feed should sit before filling posts under the screen. */
export function feedPrefetchTiming(phone: boolean): {
  idleMs: number;
  gapMs: number;
  maxPages: number;
} {
  if (phone) return { idleMs: 8000, gapMs: 7000, maxPages: 2 };
  return { idleMs: 5000, gapMs: 3500, maxPages: 4 };
}

/** Pixels of loaded feed to keep below the viewport. Phones keep a shorter buffer. */
export function feedPrefetchTarget(viewport: number, phone: boolean): number {
  if (viewport <= 0) return 0;
  return viewport * (phone ? 1.4 : 2.6);
}

export function shouldPrefetchFeed(
  bufferBelowPx: number,
  viewport: number,
  phone: boolean
): boolean {
  if (viewport <= 0) return false;
  return bufferBelowPx < feedPrefetchTarget(viewport, phone);
}
