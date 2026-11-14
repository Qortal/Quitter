import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowedNames = vi.hoisted(() =>
  vi.fn(async () => ['bob'] as string[])
);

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
import { notificationsAtom } from '../../state/global/notifications';
import {
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  REVS_HIDDEN_STORAGE_KEY,
  followedPostNotificationsHiddenAtom,
  revsHiddenAtom,
} from '../../state/global/settings';

const MENTION = encodeURIComponent('~@HASHalice~');
const REPLY = encodeURIComponent('~rplyHASHalice~');

type SearchParams = {
  identifier?: string;
  description?: string;
  names?: string[];
};

function setup() {
  const global = makeGlobalMock({ authName: 'alice' });
  // Each entity gets its own prefix, as on a real node.
  global.identifierOperations.buildSearchPrefix.mockImplementation(
    async (entityType: string, parentId: string) => `${entityType}:${parentId}`
  );
  global.lists.fetchResourcesResultsOnly.mockImplementation(
    async (params: SearchParams) => {
      if (params.names?.includes('bob')) {
        return [{ name: 'bob', identifier: 'POST:ROOT-bob', created: 3000 }];
      }
      if (
        `${params.identifier} ${params.description}` === `POST:ROOT ${MENTION}`
      ) {
        return [
          { name: 'carol', identifier: 'POST:ROOT-carol', created: 2000 },
        ];
      }
      if (`${params.identifier} ${params.description}` === `REPLY: ${REPLY}`) {
        return [{ name: 'bob', identifier: 'REPLY:bob', created: 1000 }];
      }
      return [];
    }
  );
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  return global;
}

function renderNotifications(followedPostsHidden?: boolean) {
  const store = createStore();
  store.set(revsHiddenAtom, true);
  if (followedPostsHidden !== undefined) {
    store.set(followedPostNotificationsHiddenAtom, followedPostsHidden);
  }
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

const ids = (store: ReturnType<typeof createStore>) =>
  store.get(notificationsAtom).map((item) => item.id);

describe('useNotifications posts from people you follow', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchFollowedNames.mockClear();
  });

  afterEach(() => {
    vi.mocked(console.error).mockRestore();
    localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('leaves them out by default, but keeps mentions and replies from anyone', async () => {
    const global = setup();
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(ids(store)).toEqual(['mention-POST:ROOT-carol', 'reply-REPLY:bob'])
    );
    // Nothing is looked for: not the follow list, nor their posts.
    expect(fetchFollowedNames).not.toHaveBeenCalled();
    expect(
      global.lists.fetchResourcesResultsOnly.mock.calls.some(
        ([params]) => (params as SearchParams).names !== undefined
      )
    ).toBe(false);
    unmount();
  });

  it('looks for them once the setting is turned off, and stops when it is back on', async () => {
    setup();
    const { store, unmount } = renderNotifications(true);
    await waitFor(() =>
      expect(ids(store)).toEqual(['mention-POST:ROOT-carol', 'reply-REPLY:bob'])
    );

    act(() => store.set(followedPostNotificationsHiddenAtom, false));
    await waitFor(() =>
      expect(ids(store)).toEqual([
        'post-POST:ROOT-bob',
        'mention-POST:ROOT-carol',
        'reply-REPLY:bob',
      ])
    );

    act(() => store.set(followedPostNotificationsHiddenAtom, true));
    await waitFor(() =>
      expect(ids(store)).toEqual(['mention-POST:ROOT-carol', 'reply-REPLY:bob'])
    );
    unmount();
  });
});
