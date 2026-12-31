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
import {
  REVS_HIDDEN_STORAGE_KEY,
  revsHiddenAtom,
} from '../../state/global/settings';
import { revReplyMarker } from '../../utils/revReplies';

const MENTION = encodeURIComponent('~@HASHalice~');
const REPLY_MARKER = revReplyMarker('HASHalice');
const REPLY = encodeURIComponent(REPLY_MARKER);
const ANSWER = encodeURIComponent('~rtoHASHalice~');

type Row = {
  name: string;
  identifier: string;
  created: number;
  metadata?: { description?: string };
};

function setup({
  revRows = [] as Row[],
  postRows = [] as Row[],
  revReplyRows = [] as Row[],
  postReplyRows = [] as Row[],
  answerRows = [] as Row[],
  replyMentionRows = [] as Row[],
  revSearchesFail = false,
} = {}) {
  const global = makeGlobalMock({ authName: 'alice' });
  // Each entity gets its own prefix, as on a real node.
  global.identifierOperations.buildSearchPrefix.mockImplementation(
    async (entityType: string, parentId: string) => `${entityType}:${parentId}`
  );
  const results: Record<string, Row[]> = {
    [`POST:ROOT ${MENTION}`]: postRows,
    [`REV:ROOT ${MENTION}`]: revRows,
    [`REPLY: ${REPLY}`]: postReplyRows,
    [`REV_REPLY: ${REPLY}`]: revReplyRows,
    [`REV_REPLY: ${ANSWER}`]: answerRows,
    [`REV_REPLY: ${MENTION}`]: replyMentionRows,
  };
  global.lists.fetchResourcesResultsOnly.mockImplementation(
    async (params: { identifier?: string; description?: string }) => {
      if (revSearchesFail && params.identifier?.startsWith('REV')) {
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

type SearchParams = { identifier?: string; description?: string };

// Keeps the first search for `identifier` waiting until released, as a slow
// node would, so the fetch that made it is still running meanwhile.
function holdFirstSearch(global: ReturnType<typeof setup>, identifier: string) {
  const answer =
    global.lists.fetchResourcesResultsOnly.getMockImplementation() as (
      params: SearchParams
    ) => Promise<Row[]>;
  const waiting: { release?: () => void } = {};
  let holding = true;
  global.lists.fetchResourcesResultsOnly.mockImplementation(
    async (params: SearchParams) => {
      if (holding && params.identifier === identifier) {
        holding = false;
        await new Promise<void>((resolve) => {
          waiting.release = resolve;
        });
      }
      return answer(params);
    }
  );
  return {
    held: () => waiting.release !== undefined,
    release: () => waiting.release?.(),
  };
}

function renderNotifications(
  existing: Notification[] = [],
  revsHidden = false
) {
  const store = createStore();
  store.set(notificationsAtom, existing);
  store.set(revsHiddenAtom, revsHidden);
  const view = renderHook(() => useNotifications(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

function replyRow(
  name: string,
  identifier: string,
  created: number,
  description?: string
): Row {
  return description === undefined
    ? { name, identifier, created }
    : { name, identifier, created, metadata: { description } };
}

describe('useNotifications Revs', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.mocked(console.error).mockRestore();
    localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
  });

  it('turns Revs that mention you into notifications, newest first', async () => {
    const global = setup({
      revRows: [
        { name: 'bob', identifier: 'REV:ROOT-old', created: 1000 },
        { name: 'carol', identifier: 'REV:ROOT-new', created: 3000 },
        // The same Rev listed twice becomes one notification.
        { name: 'carol', identifier: 'REV:ROOT-new', created: 3000 },
      ],
      postRows: [{ name: 'dave', identifier: 'POST:ROOT-1', created: 2000 }],
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(store.get(notificationsAtom)).toHaveLength(3));

    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'REV:ROOT',
      description: MENTION,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    const [newest, post, oldest] = store.get(notificationsAtom);
    expect(newest).toEqual({
      id: 'rev-mention-REV:ROOT-new',
      type: 'rev-mention',
      userName: 'carol',
      message: 'mentioned you in a Rev',
      timestamp: 3000,
      unread: true,
      revName: 'carol',
      revIdentifier: 'REV:ROOT-new',
    });
    // Post mentions are untouched.
    expect(post).toMatchObject({
      id: 'mention-POST:ROOT-1',
      type: 'mention',
      message: 'mentioned you in a post',
      postId: 'POST:ROOT-1',
      postName: 'dave',
    });
    expect(oldest).toMatchObject({
      id: 'rev-mention-REV:ROOT-old',
      type: 'rev-mention',
      userName: 'bob',
      revIdentifier: 'REV:ROOT-old',
    });
    unmount();
  });

  it('turns replies to your Revs into notifications for those Revs', async () => {
    const global = setup({
      revReplyRows: [
        replyRow('bob', 'REV_REPLY:r1', 1000, `${REPLY_MARKER},~rvrev-1~`),
        replyRow('carol', 'REV_REPLY:r2', 3000, `${REPLY_MARKER},~rvrev-2~`),
        // The same reply listed twice becomes one notification.
        replyRow('carol', 'REV_REPLY:r2', 3000, `${REPLY_MARKER},~rvrev-2~`),
        // Your own reply on your own Rev is not news.
        replyRow('alice', 'REV_REPLY:r3', 4000, `${REPLY_MARKER},~rvrev-1~`),
        // Without the Rev it belongs to, there is nothing to open.
        replyRow('dave', 'REV_REPLY:r4', 5000, REPLY_MARKER),
        replyRow('erin', 'REV_REPLY:r5', 6000),
      ],
      postReplyRows: [{ name: 'dave', identifier: 'REPLY:p1', created: 2000 }],
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(store.get(notificationsAtom)).toHaveLength(3));

    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'REV_REPLY:',
      description: REPLY,
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    const [newest, postReply, oldest] = store.get(notificationsAtom);
    expect(newest).toEqual({
      id: 'rev-reply-REV_REPLY:r2',
      type: 'rev-reply',
      userName: 'carol',
      message: 'replied to your Rev',
      timestamp: 3000,
      unread: true,
      revName: 'alice',
      revIdentifier: 'rev-2',
    });
    // Post replies are untouched.
    expect(postReply).toMatchObject({
      id: 'reply-REPLY:p1',
      type: 'reply',
      message: 'replied to your post',
      postId: 'REPLY:p1',
    });
    expect(oldest).toMatchObject({
      id: 'rev-reply-REV_REPLY:r1',
      type: 'rev-reply',
      userName: 'bob',
      revName: 'alice',
      revIdentifier: 'rev-1',
    });
    unmount();
  });

  it("tells you of Rev replies that answer or mention you, on anyone's Rev", async () => {
    const global = setup({
      answerRows: [
        replyRow(
          'bob',
          'REV_REPLY:a1',
          1000,
          '~rplyHASHgus~,~rvrev-9~,~rtoHASHalice~'
        ),
        // Your own reply is not news.
        replyRow('alice', 'REV_REPLY:a2', 1500, '~rvrev-9~,~rtoHASHalice~'),
      ],
      replyMentionRows: [
        replyRow(
          'carol',
          'REV_REPLY:m1',
          2000,
          '~rplyHASHgus~,~rvrev-9~,~@HASHalice~'
        ),
        // Already told as an answer.
        replyRow('bob', 'REV_REPLY:a1', 1000, '~rvrev-9~,~rtoHASHalice~'),
        // Without its Rev there is nothing to open.
        replyRow('dave', 'REV_REPLY:m2', 3000, '~@HASHalice~'),
      ],
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(store.get(notificationsAtom)).toHaveLength(2));

    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: 'REV_REPLY:',
      description: ANSWER,
      includeMetadata: true,
      limit: 20,
      reverse: true,
      mode: 'ALL',
    });
    const [mention, answer] = store.get(notificationsAtom);
    expect(mention).toEqual({
      id: 'rev-reply-mention-REV_REPLY:m1',
      type: 'rev-mention',
      userName: 'carol',
      message: 'mentioned you in a Rev reply',
      timestamp: 2000,
      unread: true,
      revIdentifier: 'rev-9',
      replyName: 'carol',
      replyIdentifier: 'REV_REPLY:m1',
    });
    expect(answer).toEqual({
      id: 'rev-answer-REV_REPLY:a1',
      type: 'rev-reply',
      userName: 'bob',
      message: 'replied to you on a Rev',
      timestamp: 1000,
      unread: true,
      revIdentifier: 'rev-9',
      replyName: 'bob',
      replyIdentifier: 'REV_REPLY:a1',
    });
    unmount();
  });

  it('keeps Rev notifications you already opened read', async () => {
    setup({
      revRows: [
        { name: 'bob', identifier: 'REV:ROOT-old', created: 1000 },
        { name: 'carol', identifier: 'REV:ROOT-new', created: 3000 },
      ],
      revReplyRows: [
        replyRow('dave', 'REV_REPLY:r1', 2000, `${REPLY_MARKER},~rvrev-1~`),
      ],
    });
    const { store, unmount } = renderNotifications([
      {
        id: 'rev-mention-REV:ROOT-old',
        type: 'rev-mention',
        userName: 'bob',
        message: 'mentioned you in a Rev',
        timestamp: 1000,
        unread: false,
        revName: 'bob',
        revIdentifier: 'REV:ROOT-old',
      },
      {
        id: 'rev-reply-REV_REPLY:r1',
        type: 'rev-reply',
        userName: 'dave',
        message: 'replied to your Rev',
        timestamp: 2000,
        unread: false,
        revName: 'alice',
        revIdentifier: 'rev-1',
      },
    ]);

    await waitFor(() =>
      expect(store.get(notificationsAtom)[0]?.id).toBe(
        'rev-mention-REV:ROOT-new'
      )
    );
    expect(
      store.get(notificationsAtom).map(({ id, unread }) => [id, unread])
    ).toEqual([
      ['rev-mention-REV:ROOT-new', true],
      ['rev-reply-REV_REPLY:r1', false],
      ['rev-mention-REV:ROOT-old', false],
    ]);
    unmount();
  });

  it('still shows post notifications when the Rev searches fail', async () => {
    setup({
      revSearchesFail: true,
      postRows: [{ name: 'dave', identifier: 'POST:ROOT-1', created: 2000 }],
      postReplyRows: [{ name: 'erin', identifier: 'REPLY:p1', created: 1000 }],
    });
    const { store, unmount } = renderNotifications();

    await waitFor(() =>
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'mention-POST:ROOT-1',
        'reply-REPLY:p1',
      ])
    );
    expect(console.error).toHaveBeenCalledWith(
      'Error fetching Rev mentions:',
      expect.any(Error)
    );
    expect(console.error).toHaveBeenCalledWith(
      'Error fetching Rev replies:',
      expect.any(Error)
    );
    unmount();
  });

  it('looks for nothing about Revs while they are off, and does once they are on', async () => {
    const global = setup({
      revRows: [{ name: 'bob', identifier: 'REV:ROOT-1', created: 3000 }],
      revReplyRows: [
        replyRow('carol', 'REV_REPLY:r1', 2000, `${REPLY_MARKER},~rvrev-1~`),
      ],
      postRows: [{ name: 'dave', identifier: 'POST:ROOT-1', created: 1000 }],
    });
    const { store, unmount } = renderNotifications([], true);

    await waitFor(() =>
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'mention-POST:ROOT-1',
      ])
    );
    const searched = () =>
      global.lists.fetchResourcesResultsOnly.mock.calls.map(
        ([params]) => (params as { identifier?: string }).identifier
      );
    expect(searched().filter((id) => id?.startsWith('REV'))).toEqual([]);

    // Turned back on, they are looked for at once.
    act(() => store.set(revsHiddenAtom, false));
    await waitFor(() =>
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'rev-mention-REV:ROOT-1',
        'rev-reply-REV_REPLY:r1',
        'mention-POST:ROOT-1',
      ])
    );
    unmount();
  });

  it('stops looking for Revs in a running fetch once they are turned off', async () => {
    const global = setup({
      revRows: [{ name: 'bob', identifier: 'REV:ROOT-1', created: 3000 }],
      postRows: [{ name: 'dave', identifier: 'POST:ROOT-1', created: 1000 }],
    });
    // The post mention search comes before the Rev searches.
    const search = holdFirstSearch(global, 'POST:ROOT');
    const { store, unmount } = renderNotifications();

    await waitFor(() => expect(search.held()).toBe(true));
    act(() => store.set(revsHiddenAtom, true));
    await act(async () => search.release());

    await waitFor(() =>
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'mention-POST:ROOT-1',
      ])
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    const revSearches =
      global.lists.fetchResourcesResultsOnly.mock.calls.filter(([params]) =>
        (params as { identifier?: string }).identifier?.startsWith('REV')
      );
    expect(revSearches).toEqual([]);
    unmount();
  });

  it('looks for Revs right after a running fetch when they are turned on', async () => {
    const global = setup({
      revRows: [{ name: 'bob', identifier: 'REV:ROOT-1', created: 3000 }],
      postRows: [{ name: 'dave', identifier: 'POST:ROOT-1', created: 1000 }],
    });
    // The post reply search comes after the Rev searches were skipped.
    const search = holdFirstSearch(global, 'REPLY:');
    const { store, unmount } = renderNotifications([], true);

    await waitFor(() => expect(search.held()).toBe(true));
    act(() => store.set(revsHiddenAtom, false));
    await act(async () => search.release());

    // Not at the next poll, 80 seconds away.
    await waitFor(() =>
      expect(store.get(notificationsAtom).map((item) => item.id)).toEqual([
        'rev-mention-REV:ROOT-1',
        'mention-POST:ROOT-1',
      ])
    );
    unmount();
  });
});
