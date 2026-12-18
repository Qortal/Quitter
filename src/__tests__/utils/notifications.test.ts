import { describe, it, expect } from 'vitest';
import type { Notification } from '../../state/global/notifications';
import {
  NOTIFICATION_PREVIEW_LIMIT,
  likeNotificationParts,
  markNotificationRead,
  notificationTextParts,
  previewNotifications,
  resolveNotificationTarget,
  sameNotifications,
  sortNotificationsNewestFirst,
  withPreservedReadState,
} from '../../utils/notifications';

function note(
  overrides: Partial<Notification> & Pick<Notification, 'id'>
): Notification {
  return {
    type: 'mention',
    userName: 'alice',
    message: 'mentioned you in a post',
    timestamp: 1000,
    unread: true,
    ...overrides,
  };
}

describe('sameNotifications', () => {
  it('sees an unchanged refresh as the same list', () => {
    const shown = [note({ id: 'a' }), note({ id: 'b', timestamp: 900 })];
    const refreshed = shown.map((item) => ({ ...item }));
    expect(sameNotifications(shown, refreshed)).toBe(true);
  });

  it('notices a new, reread, or renamed notification', () => {
    const shown = [note({ id: 'a' })];
    expect(
      sameNotifications(shown, [note({ id: 'a' }), note({ id: 'b' })])
    ).toBe(false);
    expect(sameNotifications(shown, [note({ id: 'a', unread: false })])).toBe(
      false
    );
    expect(
      sameNotifications(
        [note({ id: 'like-1', type: 'like', actorNames: ['bob'] })],
        [note({ id: 'like-1', type: 'like', actorNames: ['carol', 'bob'] })]
      )
    ).toBe(false);
  });
});

describe('notification helpers', () => {
  it('sorts newest first and keeps the preview short', () => {
    const notes = [
      note({ id: 'old', timestamp: 1 }),
      note({ id: 'new', timestamp: 9 }),
      note({ id: 'mid', timestamp: 5 }),
    ];

    expect(sortNotificationsNewestFirst(notes).map((item) => item.id)).toEqual([
      'new',
      'mid',
      'old',
    ]);
    expect(previewNotifications(notes, 2).map((item) => item.id)).toEqual([
      'new',
      'mid',
    ]);
    expect(NOTIFICATION_PREVIEW_LIMIT).toBeGreaterThanOrEqual(40);
    expect(
      previewNotifications(
        Array.from({ length: 45 }, (_, index) =>
          note({ id: `n${index}`, timestamp: index })
        )
      )
    ).toHaveLength(40);
  });

  it('marks a notification read without changing the others', () => {
    const notes = [note({ id: 'a' }), note({ id: 'b' })];
    const next = markNotificationRead(notes, 'a');

    expect(next[0].unread).toBe(false);
    expect(next[1].unread).toBe(true);
  });

  it('opens followers as a profile and posts as the source post', () => {
    expect(
      resolveNotificationTarget(
        note({ id: 'f', type: 'follower', userName: 'bob' })
      )
    ).toEqual({ type: 'user', userName: 'bob' });
    expect(
      resolveNotificationTarget(
        note({ id: 'u', type: 'unfollow', userName: 'cara' })
      )
    ).toEqual({ type: 'user', userName: 'cara' });
    expect(
      resolveNotificationTarget(
        note({
          id: 'p',
          postId: 'post-1',
          postName: 'alice',
        })
      )
    ).toEqual({ type: 'post', postId: 'post-1', postName: 'alice' });
  });

  it('opens a Rev mention as the Rev and says where you were mentioned', () => {
    const revMention = note({
      id: 'rev-mention-REV_1',
      type: 'rev-mention',
      userName: 'bob',
      message: 'mentioned you in a Rev',
      revName: 'bob',
      revIdentifier: 'REV_1',
    });

    expect(resolveNotificationTarget(revMention)).toEqual({
      type: 'rev',
      name: 'bob',
      identifier: 'REV_1',
    });
    expect(
      resolveNotificationTarget({ ...revMention, revIdentifier: undefined })
    ).toBeNull();
    expect(notificationTextParts(revMention)).toEqual([
      { text: '@bob', bold: true },
      { text: ' mentioned you in a Rev' },
    ]);
  });

  it('opens a Rev reply as your Rev with its replies showing', () => {
    const revReply = note({
      id: 'rev-reply-REPLY_1',
      type: 'rev-reply',
      userName: 'bob',
      message: 'replied to your Rev',
      revName: 'alice',
      revIdentifier: 'REV_1',
    });

    expect(resolveNotificationTarget(revReply)).toEqual({
      type: 'rev',
      name: 'alice',
      identifier: 'REV_1',
      replies: true,
    });
    expect(
      resolveNotificationTarget({ ...revReply, revIdentifier: undefined })
    ).toBeNull();
    expect(notificationTextParts(revReply)).toEqual([
      { text: '@bob', bold: true },
      { text: ' replied to your Rev' },
    ]);
  });

  it('opens a Rev reply that answers or mentions you by the reply', () => {
    for (const type of ['rev-reply', 'rev-mention'] as const) {
      expect(
        resolveNotificationTarget(
          note({
            id: `x-${type}`,
            type,
            userName: 'bob',
            message: 'replied to you on a Rev',
            revIdentifier: 'REV_1',
            replyName: 'bob',
            replyIdentifier: 'REV_REPLY_1',
          })
        )
      ).toEqual({ type: 'rev-reply', name: 'bob', identifier: 'REV_REPLY_1' });
    }
  });

  it('writes a combined like sentence and marks a new liker unread', () => {
    expect(
      likeNotificationParts(['alice'])
        .map((part) => part.text)
        .join('')
    ).toBe('@alice liked your recent post');
    expect(
      likeNotificationParts(['alice', 'bob'])
        .map((part) => part.text)
        .join('')
    ).toBe('@alice and @bob liked your recent post');
    expect(
      likeNotificationParts(['alice', 'bob', 'cara'])
        .map((part) => part.text)
        .join('')
    ).toBe('@alice, @bob, and @cara liked your recent post');
    expect(
      likeNotificationParts(['alice', 'bob', 'cara', 'dave', 'erin'])
        .map((part) => part.text)
        .join('')
    ).toBe('@alice, @bob, @cara, and 2 more liked your recent post');

    const read = note({
      id: 'like-post-1',
      type: 'like',
      userName: 'alice',
      actorNames: ['alice', 'bob'],
      message: 'liked your recent post',
      unread: false,
    });
    const grew = note({
      id: 'like-post-1',
      type: 'like',
      userName: 'cara',
      actorNames: ['cara', 'alice', 'bob'],
      message: 'liked your recent post',
      unread: true,
    });

    expect(withPreservedReadState(read, grew).unread).toBe(true);
    expect(
      withPreservedReadState(read, {
        ...grew,
        actorNames: ['bob', 'alice'],
      }).unread
    ).toBe(false);
    expect(
      notificationTextParts(grew)
        .map((part) => part.text)
        .join('')
    ).toBe('@cara, @alice, and @bob liked your recent post');
  });
});
