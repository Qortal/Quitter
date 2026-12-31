import { describe, expect, it, vi } from 'vitest';
import { LIST_POSTS_FEED } from '../../constants/qdn';
import {
  requestHomeFeedRefresh,
  requestHomeRefresh,
  scrollFeedToTop,
  shouldRefreshFeedAfterIdle,
  subscribeHomeFeedRefresh,
  subscribeNotificationRefresh,
} from '../../utils/homeFeedRefresh';

describe('shouldRefreshFeedAfterIdle', () => {
  it('reloads after the app was hidden for a minute', () => {
    expect(shouldRefreshFeedAfterIdle(59_000)).toBe(false);
    expect(shouldRefreshFeedAfterIdle(60_000)).toBe(true);
  });
});

describe('requestHomeFeedRefresh', () => {
  it('asks the mounted feed to reload without clearing its posts', () => {
    const reload = vi.fn();
    const release = vi.fn();
    const previous = (
      globalThis as { __torqReleaseRequestQueues?: () => void }
    ).__torqReleaseRequestQueues;
    (
      globalThis as { __torqReleaseRequestQueues?: () => void }
    ).__torqReleaseRequestQueues = release;
    const unsubscribe = subscribeHomeFeedRefresh(reload);

    requestHomeFeedRefresh();

    expect(release).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(release.mock.invocationCallOrder[0]).toBeLessThan(
      reload.mock.invocationCallOrder[0]
    );
    (
      globalThis as { __torqReleaseRequestQueues?: () => void }
    ).__torqReleaseRequestQueues = previous;

    unsubscribe();
    requestHomeFeedRefresh();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('clears the saved feed scroll position and jumps to the top', () => {
    sessionStorage.setItem(`scroll-position-${LIST_POSTS_FEED}`, '900');
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    scrollFeedToTop();

    expect(sessionStorage.getItem(`scroll-position-${LIST_POSTS_FEED}`)).toBe(
      '0'
    );
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    scrollTo.mockRestore();
  });

  it('reloads the feed and the notification list together', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const reloadFeed = vi.fn();
    const reloadNotifications = vi.fn();
    const unsubscribeFeed = subscribeHomeFeedRefresh(reloadFeed);
    const unsubscribeNotifications =
      subscribeNotificationRefresh(reloadNotifications);

    requestHomeRefresh();

    expect(reloadFeed).toHaveBeenCalledTimes(1);
    expect(reloadNotifications).toHaveBeenCalledTimes(1);

    unsubscribeFeed();
    unsubscribeNotifications();
    scrollTo.mockRestore();
  });
});
