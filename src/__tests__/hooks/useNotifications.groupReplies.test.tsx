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
  type Notification,
} from '../../state/global/notifications';

const REPLY = encodeURIComponent('~rplyHASHalice~');

type Row = { name: string; identifier: string; created: number };

function setup({
  groupReplyRows = [] as Row[],
  postReplyRows = [] as Row[],
  groupSearchFails = false,
} = {}) {
  const global = makeGlobalMock({ authName: 'alice' });
  // Each entity gets its own prefix, as on a real node.
  global.identifierOperations.buildSearchPrefix.mockImplementation(
    async (entityType: string, parentId: string) => `${entityType}:${parentId}`
  );
  const results: Record<string, Row[]> = {
    [`REPLY: ${REPLY}`]: postReplyRows,
    [`REPLY_PRIVATE: ${REPLY}`]: groupReplyRows,
  };
  global.lists.fetchResourcesResultsOnly.mockImplementation(
    async (params: { identifier?: string; description?: string }) => {
      if (groupSearchFails && params.identifier === 'REPLY_PRIVATE:') {
        throw new Error('search failed');
      }
      return results[`${params.identifier} ${params.description}`] ?? [];
    }
  );
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  return global;
}

function renderNotifications(existing: Notification[] = []) {
  const store = createStore();
  store.set(notificationsAtom, existing);
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

describe('useNotifications group replies', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.mocked(console.error).mockRestore();
  });

  it('tells you of replies to your private group posts', async () => {
    const global = setup({
      groupReplyRows: [
        { name: 'bob', identifier: 'REPLY_PRIVATE:g1', created: 3000 },
        // Your own reply in your own group thread is not news.
        { name: 'alice', identifier: 'REPLY_PRIVATE:g2', created: 4000 },
        // Core matches the identifier anywhere; only the group replies count.
        { name: 'carol', identifier: 'other-REPLY_PRIVATE:g3', created: 5000 },
      ],
      postReplyRows: [{ name: 'dave', identifier: 'REPLY:p1', created: 1000 }],
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(store.get(notificationsAtom)).toHaveLength(2));

    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'REPLY_PRIVATE:',
      description: REPLY,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    const [group, post] = store.get(notificationsAtom);
    expect(group).toEqual({
      id: 'group-reply-REPLY_PRIVATE:g1',
      type: 'reply',
      userName: 'bob',
      message: 'replied to your group post',
      timestamp: 3000,
      unread: true,
      postId: 'REPLY_PRIVATE:g1',
      postName: 'bob',
    });
    // Public replies are told as before.
    expect(post).toMatchObject({
      id: 'reply-REPLY:p1',
      message: 'replied to your post',
    });
    unmount();
  });

  it('keeps the group replies it had when their search fails', async () => {
    setup({
      groupSearchFails: true,
      postReplyRows: [{ name: 'dave', identifier: 'REPLY:p1', created: 1000 }],
    });
    const earlier: Notification = {
      id: 'group-reply-REPLY_PRIVATE:g1',
      type: 'reply',
      userName: 'bob',
      message: 'replied to your group post',
      timestamp: 3000,
      unread: false,
      postId: 'REPLY_PRIVATE:g1',
      postName: 'bob',
    };
    const { store, unmount } = renderNotifications([earlier]);

    await waitFor(() =>
      expect(store.get(notificationsAtom).map((n) => n.id)).toEqual([
        'group-reply-REPLY_PRIVATE:g1',
        'reply-REPLY:p1',
      ])
    );
    expect(store.get(notificationsAtom)[0].unread).toBe(false);
    unmount();
  });
});
