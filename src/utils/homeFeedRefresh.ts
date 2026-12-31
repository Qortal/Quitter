import {
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../constants/qdn';
import { scrollPageToTop } from './pageScroll';
import { forgetPagePlace } from './pagePlaces';
import { resetFeedCounts } from './feedCounts';

const listeners = new Set<() => void>();
const notificationListeners = new Set<() => void>();

/** The mounted home feed refetches when Home is pressed. */
export function subscribeHomeFeedRefresh(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const HOME_FEED_LISTS = [LIST_POSTS_FEED, LIST_POSTS_FEED_FOLLOWING_SUB];

/**
 * Drop the loaded Home feed, so it loads again from its first page, as after
 * a block or a name switch. The counts batch forgets the posts it covered.
 */
export function dropHomeFeedList(lists: {
  deleteList: (listName: string) => void;
}): void {
  lists.deleteList(LIST_POSTS_FEED);
  resetFeedCounts();
}

/** Reload a feed that was left in the background long enough for its fetch to stall. */
export const FEED_IDLE_REFRESH_MS = 60_000;

export function shouldRefreshFeedAfterIdle(hiddenForMs: number): boolean {
  return hiddenForMs >= FEED_IDLE_REFRESH_MS;
}

/** Keep Q-App's saved feed scroll from pulling the page back down after Home. */
export function scrollFeedToTop(): void {
  if (typeof window === 'undefined') return;
  forgetPagePlace({ pathname: '/' });
  for (const listName of HOME_FEED_LISTS) {
    sessionStorage.setItem(`scroll-position-${listName}`, '0');
  }
  scrollPageToTop();
}

/** Drop fetches that never returned after the app sat idle. */
export function releaseStalledFeedFetches(): void {
  const release = (
    globalThis as { __torqReleaseRequestQueues?: () => void }
  ).__torqReleaseRequestQueues;
  release?.();
}

/**
 * Ask the mounted home feed for the latest posts.
 * Posts already on screen stay until that search returns.
 */
export function requestHomeFeedRefresh(): void {
  releaseStalledFeedFetches();
  listeners.forEach((listener) => listener());
  scrollFeedToTop();
}

/** The notification list refetches from QDN, skipping the session search cache. */
export function subscribeNotificationRefresh(listener: () => void): () => void {
  notificationListeners.add(listener);
  return () => {
    notificationListeners.delete(listener);
  };
}

export function requestNotificationRefresh(): void {
  notificationListeners.forEach((listener) => listener());
}

/** Home, including the logo, reloads the feed and the notification list. */
export function requestHomeRefresh(): void {
  requestHomeFeedRefresh();
  requestNotificationRefresh();
}
