import { describe, it, expect } from 'vitest';
import type { Notification } from '../../state/global/notifications';
import {
  NOTIFICATION_PREVIEW_LIMIT,
  markNotificationRead,
  previewNotifications,
  resolveNotificationTarget,
  sortNotificationsNewestFirst,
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
        note({
          id: 'p',
          postId: 'post-1',
          postName: 'alice',
        })
      )
    ).toEqual({ type: 'post', postId: 'post-1', postName: 'alice' });
  });
});
