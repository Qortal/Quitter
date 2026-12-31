import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowedNames = vi.hoisted(() => async () => [] as string[]);

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowedNames,
}));

vi.mock('../../utils/likeNotifications', () => ({
  loadLikeNotifications: vi.fn(async () => []),
}));

vi.mock('../../utils/notificationPosts', () => ({
  prefetchNotificationPosts: vi.fn(async () => {}),
}));

import { useGlobal } from 'qapp-core';
import { useNotifications } from '../../hooks/useNotifications';
import { useWarmNotificationPosts } from '../../hooks/useWarmNotificationPosts';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  notificationsAtom,
  shownNotificationIdsAtom,
  type Notification,
} from '../../state/global/notifications';
import { prefetchNotificationPosts } from '../../utils/notificationPosts';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

const HOUR = 60 * 60 * 1000;

function renderNotifications(store = createStore()) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

/** Core's HTTP search: unfollows (deleted follows) and SuperLikes. */
function stubNodeSearch(rows: () => unknown[] = () => []) {
  const fetchMock = vi.fn(async (_url: string) => ({
    ok: true,
    json: async () => rows(),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const searchesFor = (fetchMock: ReturnType<typeof stubNodeSearch>) => {
  const identifiers = fetchMock.mock.calls.map(([url]) =>
    new URL(String(url), 'http://node').searchParams.get('identifier')
  );
  return {
    unfollows: identifiers.filter((id) => id === 'HASHfollowHASHalice').length,
    superLikes: identifiers.filter((id) => id === 'HASHsuperlike').length,
  };
};

describe('useNotifications at startup and between ticks', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits for the first page of posts before the first refresh', async () => {
    resetStartupSettled();
    const fetchMock = stubNodeSearch();
    const { unmount } = renderNotifications();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => markStartupSettled());
    await waitFor(() => expect(searchesFor(fetchMock).unfollows).toBe(1));
    unmount();
  });

  it('keeps the unfollow and SuperLike searches between ticks, and asks again when forced', async () => {
    const fetchMock = stubNodeSearch();
    const { result, unmount } = renderNotifications();
    await waitFor(() =>
      expect(searchesFor(fetchMock)).toEqual({ unfollows: 1, superLikes: 1 })
    );

    await act(async () => {
      await result.current.refetch();
    });
    expect(searchesFor(fetchMock)).toEqual({ unfollows: 1, superLikes: 1 });

    await act(async () => {
      await result.current.refetch(true);
    });
    expect(searchesFor(fetchMock)).toEqual({ unfollows: 2, superLikes: 2 });
    unmount();
  });

  it('fetches posts ahead only for notifications that can still pop up', async () => {
    const now = Date.now();
    stubNodeSearch(() => [
      // Deleted follows, each one an unfollow at its time.
      { name: 'new', size: 32, created: 1, updated: now - HOUR },
      { name: 'shown', size: 32, created: 1, updated: now - 2 * HOUR },
      { name: 'old', size: 32, created: 1, updated: now - 30 * HOUR },
    ]);
    const store = createStore();
    store.set(shownNotificationIdsAtom, [`unfollow-shown-${now - 2 * HOUR}`]);
    const { unmount } = renderNotifications(store);

    // Without requestIdleCallback the hook waits 1.5 s for an idle moment.
    await waitFor(() => expect(prefetchNotificationPosts).toHaveBeenCalled(), {
      timeout: 4000,
    });
    const warmed = vi.mocked(prefetchNotificationPosts).mock.calls[0][0];
    expect(warmed).toHaveLength(1);
    expect((warmed[0] as Notification).id).toBe(`unfollow-new-${now - HOUR}`);
    expect(store.get(notificationsAtom)).toHaveLength(3);
    unmount();
  });

  it('fetches the newest posts ahead while a list of notifications is open', async () => {
    const list: Notification[] = Array.from({ length: 25 }, (_, index) => ({
      id: `mention-${index}`,
      type: 'mention',
      userName: 'bob',
      message: 'mentioned you in a post',
      timestamp: 1000 - index,
      unread: false,
      postId: `post-${index}`,
      postName: 'bob',
    }));
    const { rerender, unmount } = renderHook(
      ({ items }) => useWarmNotificationPosts(items),
      { initialProps: { items: list } }
    );

    await waitFor(() =>
      expect(prefetchNotificationPosts).toHaveBeenCalledTimes(1)
    );
    const warmed = vi.mocked(prefetchNotificationPosts).mock.calls[0][0];
    expect(warmed).toHaveLength(20);
    expect((warmed[0] as Notification).id).toBe('mention-0');

    // The same list again asks for nothing more.
    rerender({ items: [...list] });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(prefetchNotificationPosts).toHaveBeenCalledTimes(1);
    unmount();
  });
});
