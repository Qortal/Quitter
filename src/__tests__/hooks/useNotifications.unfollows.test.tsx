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
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';

function renderNotifications(existing: Notification[] = []) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const store = createStore();
  store.set(notificationsAtom, existing);
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

const unfollowsIn = (list: Notification[]) =>
  list.filter((notification) => notification.type === 'unfollow');

describe('useNotifications unfollows', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reads them from the deleted follows, at the time they happened', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => [
        { name: 'bob', size: 48, created: 100 },
        { name: 'joe', size: 32, created: 100, updated: 900 },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(unfollowsIn(store.get(notificationsAtom))).toHaveLength(1)
    );

    expect(unfollowsIn(store.get(notificationsAtom))[0]).toMatchObject({
      id: 'unfollow-joe-900',
      userName: 'joe',
      message: 'unfollowed you',
      timestamp: 900,
    });
    const url = new URL(
      String((fetchMock.mock.calls as unknown as string[][])[0][0]),
      'http://node'
    );
    expect(url.pathname).toBe('/arbitrary/resources/search');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      identifier: 'HASHfollowHASHalice',
      mode: 'ALL',
      limit: '0',
      excludeblocked: 'true',
    });
    unmount();
  });

  it('keeps the ones it has when the search fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 }))
    );
    const known: Notification = {
      id: 'unfollow-joe-900',
      type: 'unfollow',
      userName: 'joe',
      message: 'unfollowed you',
      timestamp: 900,
      unread: false,
    };
    const { store, unmount } = renderNotifications([known]);

    await waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(
        'Error fetching unfollows:',
        expect.anything()
      )
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(unfollowsIn(store.get(notificationsAtom))).toEqual([known]);
    unmount();
  });
});
