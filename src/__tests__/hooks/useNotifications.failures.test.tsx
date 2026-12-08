import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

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
  notificationsErrorAtom,
  type Notification,
} from '../../state/global/notifications';
import { loadLikeNotifications } from '../../utils/likeNotifications';
import { markStartupSettled } from '../../utils/startupSettled';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';

const earlier: Notification[] = [
  {
    id: 'like-1',
    type: 'like',
    userName: 'bob',
    message: 'liked your post',
    timestamp: 2,
    unread: false,
  },
  {
    id: 'reply-1',
    type: 'reply',
    userName: 'carol',
    message: 'replied to your post',
    timestamp: 1,
    unread: false,
  },
];

function renderNotifications(node: 'up' | 'down') {
  const global = makeGlobalMock({ authName: 'alice' });
  if (node === 'down') {
    global.lists.fetchResourcesResultsOnly.mockRejectedValue(
      new Error('node down')
    );
  }
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (node === 'down') throw new Error('node down');
      return { ok: true, json: async () => [] };
    })
  );
  const store = createStore();
  store.set(notificationsAtom, earlier);
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

describe('useNotifications when searches fail', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    resetQdnResourceCaches();
    markStartupSettled();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the list as it was, and says so, when nothing can be reached', async () => {
    vi.mocked(loadLikeNotifications).mockRejectedValue(new Error('node down'));
    const { store, unmount } = renderNotifications('down');

    await waitFor(() => {
      expect(store.get(notificationsErrorAtom)).toBe(
        "Couldn't load notifications"
      );
    });
    expect(store.get(notificationsAtom)).toEqual(earlier);
    unmount();
  });

  it('keeps the last ones of a kind whose search failed, with no error', async () => {
    vi.mocked(loadLikeNotifications).mockRejectedValue(new Error('timeout'));
    const { store, unmount } = renderNotifications('up');

    // The reply search answered (with nothing); the like search didn't.
    await waitFor(() => {
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'like-1',
      ]);
    });
    expect(store.get(notificationsErrorAtom)).toBeNull();
    unmount();
  });
});
