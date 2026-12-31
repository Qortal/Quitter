import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

vi.mock('../../utils/followingStorageDB', () => ({
  loadFollowingList: vi.fn(async () => []),
}));

const qortalRequest = vi.fn();
(globalThis as { qortalRequest?: unknown }).qortalRequest = qortalRequest;

import { useGlobal } from 'qapp-core';
import {
  updateFollowingPostsNotification,
  useMentionNotificationRegistration,
} from '../../hooks/useMentionNotificationRegistration';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { notificationPermissionAtom } from '../../state/global/notifications';
import {
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  REVS_HIDDEN_STORAGE_KEY,
  followedPostNotificationsHiddenAtom,
  revsHiddenAtom,
} from '../../state/global/settings';
import { loadFollowingList } from '../../utils/followingStorageDB';
import { revReplyMarker } from '../../utils/revReplies';
import { nameKey } from '../../utils/tqc1';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

type AddedNotification = {
  notificationId: string;
  link: string;
  image: string;
  message: Record<string, string>;
  filters: Record<string, unknown>;
};

const IMAGE = '/arbitrary/THUMBNAIL/Torq/qortal_avatar?async=true';

function setup() {
  const global = makeGlobalMock({ authName: 'alice' });
  // Each entity gets its own prefix, as on a real node.
  global.identifierOperations.buildSearchPrefix.mockImplementation(
    async (entityType: string, parentId: string) => `${entityType}:${parentId}`
  );
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  return global;
}

/** Leave followedPostsHidden out to get the setting's default. */
function register(revsHidden = false, followedPostsHidden?: boolean) {
  const store = createStore();
  store.set(notificationPermissionAtom, true);
  store.set(revsHiddenAtom, revsHidden);
  if (followedPostsHidden !== undefined) {
    store.set(followedPostNotificationsHiddenAtom, followedPostsHidden);
  }
  const view = renderHook(() => useMentionNotificationRegistration(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

async function addedNotifications(): Promise<AddedNotification[]> {
  await waitFor(() =>
    expect(qortalRequest).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'NOTIFICATION_ADD' })
    )
  );
  const call = qortalRequest.mock.calls.find(
    ([request]) => request.action === 'NOTIFICATION_ADD'
  );
  return call?.[0].notifications;
}

function byId(notifications: AddedNotification[], id: string) {
  return notifications.find((item) => item.notificationId === id);
}

function actions() {
  return qortalRequest.mock.calls.map(([request]) => request.action);
}

const REV_IDS = [
  'quitter-rev-mention-alice',
  'quitter-rev-reply-alice',
  'quitter-rev-reply-answer-alice',
  'quitter-rev-reply-mention-alice',
];
const FOLLOWING_POSTS_ID = 'quitter-following-posts-alice';

describe('useMentionNotificationRegistration', () => {
  beforeEach(() => {
    setup();
    vi.mocked(loadFollowingList).mockResolvedValue([]);
  });

  afterEach(() => {
    delete (window as { _qdnName?: string })._qdnName;
    localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('asks Hub once the first page of posts is in', async () => {
    resetStartupSettled();
    register();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(qortalRequest).not.toHaveBeenCalled();

    act(() => markStartupSettled());
    await addedNotifications();
  });

  it('adds Rev mention and Rev reply alerts that open the Rev in Torq', async () => {
    register();
    const notifications = await addedNotifications();

    // Added first; then only the alert that no longer applies goes, by id.
    await waitFor(() =>
      expect(qortalRequest.mock.calls.map(([request]) => request)).toEqual([
        expect.objectContaining({ action: 'NOTIFICATION_ADD' }),
        {
          action: 'NOTIFICATION_REMOVE',
          notificationIds: [FOLLOWING_POSTS_ID],
        },
      ])
    );
    expect(notifications.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-rev-mention-alice',
      'quitter-rev-reply-alice',
      'quitter-rev-reply-answer-alice',
      'quitter-rev-reply-mention-alice',
      'quitter-superlike-alice',
    ]);

    const postMention = byId(notifications, 'quitter-mention-alice')!;
    const postReply = byId(notifications, 'quitter-reply-alice')!;
    const revMention = byId(notifications, 'quitter-rev-mention-alice')!;
    const revReply = byId(notifications, 'quitter-rev-reply-alice')!;
    expect(revMention).toEqual({
      notificationId: 'quitter-rev-mention-alice',
      link: 'qortal://APP/Torq/rev/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} mentioned you in a Rev',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REV:ROOT',
        description: '~@HASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(revReply).toEqual({
      notificationId: 'quitter-rev-reply-alice',
      link: 'qortal://APP/Torq/rev-reply/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} replied to your Rev',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REV_REPLY:',
        description: revReplyMarker('HASHalice'),
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    // Replies on anyone's Rev that answer or mention you, opened the same way.
    for (const [id, en, description] of [
      [
        'quitter-rev-reply-answer-alice',
        '{name} replied to you on a Rev',
        '~rtoHASHalice~',
      ],
      [
        'quitter-rev-reply-mention-alice',
        '{name} mentioned you in a Rev reply',
        '~@HASHalice~',
      ],
    ]) {
      const alert = byId(notifications, id)!;
      expect(alert).toEqual({
        notificationId: id,
        link: 'qortal://APP/Torq/rev-reply/{name}/{identifier}',
        image: IMAGE,
        message: expect.objectContaining({ en }),
        filters: {
          service: 'DOCUMENT',
          identifier: 'REV_REPLY:',
          description,
          excludeBlocked: true,
          mode: 'ALL',
        },
      });
      expect(Object.keys(alert.message).sort()).toEqual(
        Object.keys(postMention.message).sort()
      );
    }
    expect(Object.keys(revMention.message).sort()).toEqual(
      Object.keys(postMention.message).sort()
    );
    expect(Object.keys(revReply.message).sort()).toEqual(
      Object.keys(postReply.message).sort()
    );
  });

  it('points every alert at the copy of Torq that is running', async () => {
    (window as { _qdnName?: string })._qdnName = 'testing';
    register();
    const notifications = await addedNotifications();

    expect(byId(notifications, 'quitter-rev-mention-alice')?.link).toBe(
      'qortal://APP/testing/rev/{name}/{identifier}'
    );
    expect(byId(notifications, 'quitter-rev-reply-alice')?.link).toBe(
      'qortal://APP/testing/rev-reply/{name}/{identifier}'
    );
    expect(byId(notifications, 'quitter-mention-alice')?.link).toBe(
      'qortal://APP/testing/post/{name}/{identifier}'
    );
    // Torq's picture, not the test copy's or Quitter's.
    expect(byId(notifications, 'quitter-mention-alice')?.image).toBe(IMAGE);
  });

  it('opens post alerts in Torq, under the ids Hub already has', async () => {
    vi.mocked(loadFollowingList).mockResolvedValue([
      { name: 'bob', identifier: 'follow-bob', lastValidated: 1 },
    ]);
    register(false, false);
    const notifications = await addedNotifications();

    expect(notifications.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-rev-mention-alice',
      'quitter-rev-reply-alice',
      'quitter-rev-reply-answer-alice',
      'quitter-rev-reply-mention-alice',
      'quitter-superlike-alice',
      'quitter-following-posts-alice',
    ]);
    expect(notifications[0]).toEqual({
      notificationId: 'quitter-mention-alice',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} mentioned you in a post',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'POST:ROOT',
        description: '~@HASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(notifications[1]).toEqual({
      notificationId: 'quitter-reply-alice',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} replied to your post',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REPLY:',
        description: '~rplyHASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(byId(notifications, FOLLOWING_POSTS_ID)?.filters).toEqual({
      service: 'DOCUMENT',
      identifier: 'POST:ROOT',
      excludeBlocked: true,
      mode: 'ALL',
      names: ['bob'],
    });
    // Every alert still applies, so none is removed.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(actions()).toEqual(['NOTIFICATION_ADD']);
  });

  it('alerts on Torq Standard comments that answer or mention you, in any app', async () => {
    register();
    const notifications = await addedNotifications();
    const key = await nameKey('alice');
    for (const [id, mark, en] of [
      ['torq-comment-reply-alice', `~r:${key}~`, '{name} replied to you'],
      [
        'torq-comment-mention-alice',
        `~@:${key}~`,
        '{name} mentioned you in a comment',
      ],
    ]) {
      expect(byId(notifications, id)).toEqual({
        notificationId: id,
        // Torq opens them under the post they answer, or on their own.
        link: 'qortal://APP/Torq/post/{name}/{identifier}',
        image: expect.any(String),
        message: expect.objectContaining({ en }),
        filters: {
          service: 'COMMENT',
          identifier: 'tqc1-',
          description: mark,
          excludeBlocked: true,
          mode: 'ALL',
        },
      });
    }
  });

  it('leaves out the Rev alerts while Revs are off, and asks again when they change', async () => {
    const { store } = register(true);
    const notifications = await addedNotifications();
    expect(notifications.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-superlike-alice',
    ]);

    await waitFor(() =>
      expect(qortalRequest).toHaveBeenLastCalledWith({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [...REV_IDS, FOLLOWING_POSTS_ID],
      })
    );

    // Turned on: the Rev alerts are added, and nothing else is removed.
    qortalRequest.mockClear();
    act(() => store.set(revsHiddenAtom, false));
    const withRevs = await addedNotifications();
    expect(withRevs.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-rev-mention-alice',
      'quitter-rev-reply-alice',
      'quitter-rev-reply-answer-alice',
      'quitter-rev-reply-mention-alice',
      'quitter-superlike-alice',
    ]);
    await waitFor(() =>
      expect(qortalRequest).toHaveBeenLastCalledWith({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [FOLLOWING_POSTS_ID],
      })
    );

    // And off again: the Rev alerts go, by id.
    qortalRequest.mockClear();
    act(() => store.set(revsHiddenAtom, true));
    const withoutRevs = await addedNotifications();
    expect(withoutRevs.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-superlike-alice',
    ]);
    await waitFor(() =>
      expect(qortalRequest).toHaveBeenLastCalledWith({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [...REV_IDS, FOLLOWING_POSTS_ID],
      })
    );
    expect(qortalRequest).toHaveBeenCalledTimes(2);
  });

  it('leaves out the following-posts alert by default, and has Hub drop it', async () => {
    vi.mocked(loadFollowingList).mockResolvedValue([
      { name: 'bob', identifier: 'follow-bob', lastValidated: 1 },
    ]);
    register();
    const notifications = await addedNotifications();

    // Mentions and replies still come, from anyone.
    expect(notifications.map((item) => item.notificationId)).toEqual([
      'quitter-mention-alice',
      'quitter-reply-alice',
      'quitter-reply-mention-alice',
      'quitter-superlike-mention-alice',
      'torq-comment-reply-alice',
      'torq-comment-mention-alice',
      'quitter-group-reply-alice',
      'quitter-rev-mention-alice',
      'quitter-rev-reply-alice',
      'quitter-rev-reply-answer-alice',
      'quitter-rev-reply-mention-alice',
      'quitter-superlike-alice',
    ]);
    await waitFor(() =>
      expect(qortalRequest).toHaveBeenLastCalledWith({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [FOLLOWING_POSTS_ID],
      })
    );
    expect(loadFollowingList).not.toHaveBeenCalled();
  });

  it('adds the following-posts alert when shown, and drops it when hidden again', async () => {
    vi.mocked(loadFollowingList).mockResolvedValue([
      { name: 'bob', identifier: 'follow-bob', lastValidated: 1 },
    ]);
    const { store } = register(false, true);
    await waitFor(() => expect(actions()).toContain('NOTIFICATION_REMOVE'));

    qortalRequest.mockClear();
    act(() => store.set(followedPostNotificationsHiddenAtom, false));
    const shown = await addedNotifications();
    expect(byId(shown, FOLLOWING_POSTS_ID)?.filters).toMatchObject({
      names: ['bob'],
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(actions()).toEqual(['NOTIFICATION_ADD']);

    qortalRequest.mockClear();
    act(() => store.set(followedPostNotificationsHiddenAtom, true));
    const hidden = await addedNotifications();
    expect(byId(hidden, FOLLOWING_POSTS_ID)).toBeUndefined();
    await waitFor(() =>
      expect(qortalRequest).toHaveBeenLastCalledWith({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [FOLLOWING_POSTS_ID],
      })
    );
  });

  it('adds an alert for a SuperLike message that mentions you', async () => {
    register();
    const notifications = await addedNotifications();

    const alert = byId(notifications, 'quitter-superlike-mention-alice');
    expect(alert).toEqual({
      notificationId: 'quitter-superlike-mention-alice',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} mentioned you in a SuperLike',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REPLY:',
        description: '~sl@HASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(Object.keys(alert!.message).sort()).toEqual(
      Object.keys(byId(notifications, 'quitter-mention-alice')!.message).sort()
    );
  });

  it('adds an alert for a reply that mentions you', async () => {
    register();
    const notifications = await addedNotifications();

    const alert = byId(notifications, 'quitter-reply-mention-alice');
    expect(alert).toEqual({
      notificationId: 'quitter-reply-mention-alice',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} mentioned you in a reply',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REPLY:',
        description: '~@HASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(Object.keys(alert!.message).sort()).toEqual(
      Object.keys(byId(notifications, 'quitter-mention-alice')!.message).sort()
    );
  });

  it('adds an alert for a reply to your private group post', async () => {
    register();
    const notifications = await addedNotifications();

    const alert = byId(notifications, 'quitter-group-reply-alice');
    expect(alert).toEqual({
      notificationId: 'quitter-group-reply-alice',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} replied to your group post',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'REPLY_PRIVATE:',
        description: '~rplyHASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(Object.keys(alert!.message).sort()).toEqual(
      Object.keys(byId(notifications, 'quitter-reply-alice')!.message).sort()
    );
  });

  it('adds Q-App and website alerts for the account, on posts and replies', async () => {
    const global = setup();
    Object.assign(global, { auth: { name: 'alice', address: 'QALICE' } });
    // Prefixes shaped as a node's: the app's hash, then the entity's.
    global.identifierOperations.buildSearchPrefix.mockImplementation(
      async (entityType: string, parentId: string) =>
        `APP-${entityType}-${parentId}-`
    );
    register();
    const notifications = await addedNotifications();

    const app = byId(notifications, 'quitter-app-mention-QALICE');
    const website = byId(notifications, 'quitter-website-mention-QALICE');
    expect(app).toEqual({
      notificationId: 'quitter-app-mention-QALICE',
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({ en: '{name} mentioned your Q-App' }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'APP-',
        description: '~qapp@HASHQALICE~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
    expect(website).toMatchObject({
      link: 'qortal://APP/Torq/post/{name}/{identifier}',
      message: expect.objectContaining({
        en: '{name} mentioned your website',
      }),
      filters: { identifier: 'APP-', description: '~web@HASHQALICE~' },
    });
    const languages = Object.keys(
      byId(notifications, 'quitter-mention-alice')!.message
    ).sort();
    expect(Object.keys(app!.message).sort()).toEqual(languages);
    expect(Object.keys(website!.message).sort()).toEqual(languages);
  });

  it('adds a SuperLike alert that opens the SuperLiked post in Torq', async () => {
    register();
    const notifications = await addedNotifications();

    expect(byId(notifications, 'quitter-superlike-alice')).toEqual({
      notificationId: 'quitter-superlike-alice',
      link: 'qortal://APP/Torq/superlike/{name}/{identifier}',
      image: IMAGE,
      message: expect.objectContaining({
        en: '{name} SuperLiked your post',
      }),
      filters: {
        service: 'DOCUMENT',
        identifier: 'HASHsuperlike',
        description: '~slHASHalice~',
        excludeBlocked: true,
        mode: 'ALL',
      },
    });
  });

  it('asks Hub once while the Revs setting stays the same', async () => {
    const { rerender } = register();
    await addedNotifications();
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      qortalRequest.mock.calls.filter(
        ([request]) => request.action === 'NOTIFICATION_ADD'
      )
    ).toHaveLength(1);
  });

  // Without its prefix, a Rev filter would match the post alerts' resources.
  it.each([
    [
      'REV',
      [
        'quitter-rev-reply-alice',
        'quitter-rev-reply-answer-alice',
        'quitter-rev-reply-mention-alice',
      ],
    ],
    ['REV_REPLY', ['quitter-rev-mention-alice']],
  ])(
    'skips only the alert whose %s prefix is missing',
    async (entity, kept) => {
      const global = setup();
      global.identifierOperations.buildSearchPrefix.mockImplementation(
        async (entityType: string, parentId: string) =>
          entityType === entity ? '' : `${entityType}:${parentId}`
      );
      register();
      const notifications = await addedNotifications();

      expect(notifications.map((item) => item.notificationId)).toEqual([
        'quitter-mention-alice',
        'quitter-reply-alice',
        'quitter-reply-mention-alice',
        'quitter-superlike-mention-alice',
        'torq-comment-reply-alice',
        'torq-comment-mention-alice',
        'quitter-group-reply-alice',
        ...kept,
        'quitter-superlike-alice',
      ]);
    }
  );
});

// Hub's rules for this app, kept as upstream Qortal-Hub keeps them: an ADD
// merges by notificationId and needs the session's permission; a REMOVE
// drops the ids it names, or every rule when it names none. Each change
// lands when Hub gets the request; holdNextReply only delays the answer,
// as a slow round trip would.
describe('useMentionNotificationRegistration against Hub', () => {
  let hubRules: Map<string, unknown>;
  let addAllowed: boolean;
  let holdNextReply: boolean;
  let releaseReply: (() => void) | null;

  function hubKeys() {
    return [...hubRules.keys()].sort();
  }

  beforeEach(() => {
    setup();
    vi.mocked(loadFollowingList).mockResolvedValue([]);
    hubRules = new Map();
    addAllowed = true;
    holdNextReply = false;
    releaseReply = null;
    qortalRequest.mockImplementation(
      async (request: {
        action: string;
        notifications?: AddedNotification[];
        notificationIds?: string[];
      }) => {
        if (request.action === 'NOTIFICATION_ADD') {
          if (!addAllowed) {
            throw new Error(
              'Notification permission required. Call NOTIFICATION_PERMISSION first.'
            );
          }
          for (const item of request.notifications ?? []) {
            hubRules.set(item.notificationId, item);
          }
        } else if (request.action === 'NOTIFICATION_REMOVE') {
          const ids = request.notificationIds ?? [];
          if (ids.length === 0) hubRules.clear();
          for (const id of ids) hubRules.delete(id);
        }
        if (holdNextReply) {
          holdNextReply = false;
          await new Promise<void>((resolve) => {
            releaseReply = resolve;
          });
        }
        return true;
      }
    );
  });

  afterEach(() => {
    qortalRequest.mockReset();
    localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('keeps the working alerts when Hub refuses the ADD', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const earlier = [
      'quitter-mention-alice',
      'quitter-reply-alice',
      ...REV_IDS,
      FOLLOWING_POSTS_ID,
    ];
    for (const id of earlier) hubRules.set(id, { notificationId: id });
    addAllowed = false;
    register();

    await waitFor(() => expect(errors).toHaveBeenCalled());
    expect(actions()).toEqual(['NOTIFICATION_ADD']);
    expect(hubKeys()).toEqual([...earlier].sort());
    errors.mockRestore();
  });

  it.each([
    [
      'on, off, on',
      false,
      [
        'quitter-mention-alice',
        'quitter-reply-alice',
        'quitter-reply-mention-alice',
        'quitter-superlike-mention-alice',
        'torq-comment-reply-alice',
        'torq-comment-mention-alice',
        'quitter-group-reply-alice',
        'quitter-rev-mention-alice',
        'quitter-rev-reply-alice',
        'quitter-rev-reply-answer-alice',
        'quitter-rev-reply-mention-alice',
        'quitter-superlike-alice',
      ],
    ],
    [
      'off, on, off',
      true,
      [
        'quitter-mention-alice',
        'quitter-reply-alice',
        'quitter-reply-mention-alice',
        'quitter-superlike-mention-alice',
        'torq-comment-reply-alice',
        'torq-comment-mention-alice',
        'quitter-group-reply-alice',
        'quitter-superlike-alice',
      ],
    ],
  ])(
    'ends with the right alerts when Revs go %s before Hub answers',
    async (_order, startHidden, expected) => {
      const { store } = register(startHidden);
      await waitFor(() => expect(actions()).toContain('NOTIFICATION_REMOVE'));
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

      // Hub has the toggled run's first request but has not answered it.
      holdNextReply = true;
      act(() => store.set(revsHiddenAtom, !startHidden));
      await waitFor(() => expect(releaseReply).not.toBeNull());
      act(() => store.set(revsHiddenAtom, startHidden));
      await act(async () => {
        releaseReply?.();
      });

      await waitFor(() => expect(hubKeys()).toEqual([...expected].sort()));
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(hubKeys()).toEqual([...expected].sort());
    }
  );
});

describe('updateFollowingPostsNotification', () => {
  const operations = {
    buildSearchPrefix: vi.fn(
      async (entityType: string, parentId: string) =>
        `${entityType}:${parentId}`
    ),
  };

  afterEach(() => {
    qortalRequest.mockReset();
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('changes only the following-posts alert, so the Rev alerts stay', async () => {
    localStorage.setItem(
      FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
      'false'
    );
    vi.mocked(loadFollowingList).mockResolvedValue([]);

    await updateFollowingPostsNotification(
      'alice',
      operations,
      'bob',
      'follow'
    );
    expect(qortalRequest).toHaveBeenCalledTimes(1);
    const [added] = qortalRequest.mock.calls[0];
    expect(added.action).toBe('NOTIFICATION_ADD');
    expect(
      added.notifications.map((item: AddedNotification) => item.notificationId)
    ).toEqual(['quitter-following-posts-alice']);

    await updateFollowingPostsNotification(
      'alice',
      operations,
      'bob',
      'unfollow'
    );
    expect(qortalRequest).toHaveBeenLastCalledWith({
      action: 'NOTIFICATION_REMOVE',
      notificationIds: ['quitter-following-posts-alice'],
    });
  });

  it('only drops the alert while posts from people you follow are hidden', async () => {
    vi.mocked(loadFollowingList).mockResolvedValue([
      { name: 'carol', identifier: 'follow-carol', lastValidated: 1 },
    ]);

    await updateFollowingPostsNotification(
      'alice',
      operations,
      'bob',
      'follow'
    );

    expect(qortalRequest.mock.calls.map(([request]) => request)).toEqual([
      {
        action: 'NOTIFICATION_REMOVE',
        notificationIds: ['quitter-following-posts-alice'],
      },
    ]);
  });
});
