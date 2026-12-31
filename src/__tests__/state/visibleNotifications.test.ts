import { afterEach, describe, expect, it } from 'vitest';
import { createStore } from 'jotai';
import {
  notificationsAtom,
  visibleNotificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import {
  FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY,
  HIDDEN_USERS_STORAGE_KEY,
  REVS_HIDDEN_STORAGE_KEY,
  followedPostNotificationsHiddenAtom,
  hiddenUsersAtom,
  revsHiddenAtom,
} from '../../state/global/settings';
import { notificationsToShow } from '../../utils/notifications';

function note(
  id: string,
  type: Notification['type'],
  userName: string
): Notification {
  return {
    id,
    type,
    userName,
    message: '',
    timestamp: 1,
    unread: true,
  };
}

const revMention = note('rev-mention-1', 'rev-mention', 'bob');
const revReply = note('rev-reply-1', 'rev-reply', 'bob');
const mention = note('mention-1', 'mention', 'bob');
const reply = note('reply-1', 'reply', 'bob');
const post = note('post-1', 'post', 'bob');
const all = [revMention, revReply, mention, reply, post];

const ids = (notifications: Notification[]) =>
  notifications.map((notification) => notification.id);

describe('notificationsToShow', () => {
  it('keeps everything when nothing is hidden', () => {
    expect(notificationsToShow(all, [], false)).toBe(all);
  });

  it('drops a hidden person’s Rev mentions, but not their replies under your Revs', () => {
    expect(ids(notificationsToShow(all, ['Bob'], false))).toEqual([
      'rev-reply-1',
      'mention-1',
      'reply-1',
      'post-1',
    ]);
    // Someone else's Rev mention still shows.
    const carol = note('rev-mention-2', 'rev-mention', 'carol');
    expect(ids(notificationsToShow([carol], ['bob'], false))).toEqual([
      'rev-mention-2',
    ]);
  });

  it('shows no Rev notifications while Revs are off', () => {
    expect(ids(notificationsToShow(all, [], true))).toEqual([
      'mention-1',
      'reply-1',
      'post-1',
    ]);
  });

  it('drops only new posts from people you follow while those are hidden', () => {
    expect(ids(notificationsToShow(all, [], false, true))).toEqual([
      'rev-mention-1',
      'rev-reply-1',
      'mention-1',
      'reply-1',
    ]);
  });
});

describe('visibleNotificationsAtom', () => {
  afterEach(() => {
    localStorage.removeItem(HIDDEN_USERS_STORAGE_KEY);
    localStorage.removeItem(REVS_HIDDEN_STORAGE_KEY);
    localStorage.removeItem(FOLLOWED_POST_NOTIFICATIONS_HIDDEN_STORAGE_KEY);
  });

  it('hides posts from people you follow until Settings show them', () => {
    const store = createStore();
    store.set(notificationsAtom, all);
    expect(store.get(followedPostNotificationsHiddenAtom)).toBe(true);
    expect(ids(store.get(visibleNotificationsAtom))).not.toContain('post-1');

    store.set(followedPostNotificationsHiddenAtom, false);
    expect(ids(store.get(visibleNotificationsAtom))).toContain('post-1');
  });

  it('follows Settings at once, without a new fetch', () => {
    const store = createStore();
    store.set(notificationsAtom, all);
    store.set(hiddenUsersAtom, []);
    store.set(revsHiddenAtom, false);
    store.set(followedPostNotificationsHiddenAtom, false);
    expect(ids(store.get(visibleNotificationsAtom))).toEqual(ids(all));

    store.set(hiddenUsersAtom, ['bob']);
    expect(ids(store.get(visibleNotificationsAtom))).not.toContain(
      'rev-mention-1'
    );

    store.set(hiddenUsersAtom, []);
    store.set(revsHiddenAtom, true);
    expect(ids(store.get(visibleNotificationsAtom))).toEqual([
      'mention-1',
      'reply-1',
      'post-1',
    ]);
    // The stored list keeps everything, for when Settings change back.
    expect(store.get(notificationsAtom)).toBe(all);
  });
});
