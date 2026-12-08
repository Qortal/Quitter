/**
 * How far the list may have gone under the header and still count as at the
 * top. A few pixels of scroll still show most of the newest post.
 */
export const NEWEST_POST_SLACK_PX = 24;

/**
 * New posts go in at the top of the feed list. When that top shows under the
 * header, the reader already sees them and the "new posts" pill adds nothing.
 */
export function newestPostInView({
  listTop,
  headerBottom,
  viewport,
}: {
  listTop: number;
  headerBottom: number;
  viewport: number;
}): boolean {
  return (
    listTop >= Math.max(0, headerBottom) - NEWEST_POST_SLACK_PX &&
    listTop < viewport
  );
}

/** Measures the home feed's list against its header. */
export function homeFeedNewestPostInView(
  list: HTMLElement | null | undefined
): boolean {
  if (!list || typeof window === 'undefined') return false;
  const rect = list.getBoundingClientRect();
  // A list that is not laid out (a covered page) shows nothing.
  if (!rect.width && !rect.height) return false;
  const header = document.querySelector<HTMLElement>(
    '[data-testid="feed-top-panel"]'
  );
  return newestPostInView({
    listTop: rect.top,
    headerBottom: header?.getBoundingClientRect().bottom ?? 0,
    viewport: window.innerHeight || document.documentElement.clientHeight || 0,
  });
}
