import { describe, expect, it } from 'vitest';
import {
  hasUnreadNotifications,
  newestNotificationTime,
} from '../../utils/notificationBell';

describe('hasUnreadNotifications', () => {
  const now = 1_800_000_000_000;
  const note = (id: string, timestamp: number) => ({
    id,
    timestamp,
    unread: true,
  });

  it('lights for a notification newer than the last visit', () => {
    expect(
      hasUnreadNotifications([note('a', now - 1000)], now - 5000, {}, now)
    ).toBe(true);
  });

  it('stays dark once the list was visited after the newest notification', () => {
    expect(
      hasUnreadNotifications([note('a', now - 5000)], now - 1000, {}, now)
    ).toBe(false);
  });

  it('stays dark for a notification already seen on screen', () => {
    expect(
      hasUnreadNotifications(
        [note('a', now - 1000)],
        now - 5000,
        { a: now - 1000 },
        now
      )
    ).toBe(false);
  });

  it('stays dark for notifications older than two days', () => {
    const old = now - 3 * 24 * 60 * 60 * 1000;
    expect(hasUnreadNotifications([note('a', old)], 0, {}, now)).toBe(false);
  });

  it('reads timestamps given in seconds', () => {
    const seconds = Math.floor((now - 1000) / 1000);
    expect(
      hasUnreadNotifications([note('a', seconds)], now - 60_000, {}, now)
    ).toBe(true);
  });
});

describe('newestNotificationTime', () => {
  it('returns the newest time in milliseconds', () => {
    expect(
      newestNotificationTime([
        { timestamp: 1_700_000_000 },
        { timestamp: 1_700_000_500_000 },
      ])
    ).toBe(1_700_000_500_000);
  });

  it('returns 0 for an empty list', () => {
    expect(newestNotificationTime([])).toBe(0);
  });
});
