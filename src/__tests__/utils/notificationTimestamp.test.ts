import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getLastViewedTimestamp,
  notificationWasSeen,
  readSeenNotifications,
  rememberSeenNotifications,
  setLastViewedNotificationsTimestamp,
  subscribeSeenNotifications,
} from '../../utils/notificationTimestamp';

const USER = 'alice';
const KEY = `notifications_last_viewed_${USER}`;

describe('notificationTimestamp', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('getLastViewedTimestamp', () => {
    it('returns 0 when no timestamp is stored', () => {
      expect(getLastViewedTimestamp(USER)).toBe(0);
    });

    it('returns the stored timestamp as a number', () => {
      const ts = 1700000000000;
      localStorage.setItem(KEY, ts.toString());
      expect(getLastViewedTimestamp(USER)).toBe(ts);
    });

    it('is user-specific: different users have independent timestamps', () => {
      const ts = 1700000000000;
      localStorage.setItem(KEY, ts.toString());
      expect(getLastViewedTimestamp('bob')).toBe(0);
    });
  });

  describe('setLastViewedNotificationsTimestamp', () => {
    it('writes a timestamp to localStorage', () => {
      const before = Date.now();
      setLastViewedNotificationsTimestamp(USER);
      const after = Date.now();

      const stored = Number(localStorage.getItem(KEY));
      expect(stored).toBeGreaterThanOrEqual(before);
      expect(stored).toBeLessThanOrEqual(after);
    });

    it('overwrites a previous timestamp', () => {
      localStorage.setItem(KEY, '1000');
      setLastViewedNotificationsTimestamp(USER);
      const stored = Number(localStorage.getItem(KEY));
      expect(stored).toBeGreaterThan(1000);
    });

    it('keeps up with a notification stamped ahead of this clock', () => {
      const ahead = Date.now() + 90_000;
      setLastViewedNotificationsTimestamp(USER, ahead);
      expect(Number(localStorage.getItem(KEY))).toBe(ahead);
    });

    it('stores timestamps independently per user', () => {
      setLastViewedNotificationsTimestamp('alice');
      setLastViewedNotificationsTimestamp('bob');

      const aliceKey = `notifications_last_viewed_alice`;
      const bobKey = `notifications_last_viewed_bob`;
      expect(localStorage.getItem(aliceKey)).not.toBeNull();
      expect(localStorage.getItem(bobKey)).not.toBeNull();
    });
  });

  describe('seen notifications', () => {
    it('tells listeners when notifications are marked seen', () => {
      const listener = vi.fn();
      const stop = subscribeSeenNotifications(listener);
      rememberSeenNotifications(USER, [{ id: 'post-1', timestamp: 10 }]);
      expect(listener).toHaveBeenCalledTimes(1);
      stop();
      rememberSeenNotifications(USER, [{ id: 'post-2', timestamp: 20 }]);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('remembers a previewed notification and treats a newer one as unseen', () => {
      rememberSeenNotifications(USER, [
        { id: 'reply-1', timestamp: 100 },
        { id: 'like-1', timestamp: 40 },
      ]);

      expect(readSeenNotifications(USER)).toEqual({
        'reply-1': 100,
        'like-1': 40,
      });
      expect(
        notificationWasSeen(
          { id: 'reply-1', timestamp: 100, unread: true },
          readSeenNotifications(USER)
        )
      ).toBe(true);
      expect(
        notificationWasSeen(
          { id: 'like-1', timestamp: 80, unread: true },
          readSeenNotifications(USER)
        )
      ).toBe(false);
      expect(
        notificationWasSeen(
          { id: 'mention-1', timestamp: 10, unread: true },
          readSeenNotifications(USER)
        )
      ).toBe(false);
    });

    it('keeps an old one read after hundreds of newer ones', () => {
      const old = { id: 'mention-1', timestamp: 1, unread: true };
      rememberSeenNotifications(USER, [old]);
      rememberSeenNotifications(
        USER,
        Array.from({ length: 700 }, (_, index) => ({
          id: `like-${index}`,
          timestamp: 1000 + index,
        }))
      );
      expect(notificationWasSeen(old, readSeenNotifications(USER))).toBe(true);
    });

    it('treats seconds and milliseconds as the same moment', () => {
      rememberSeenNotifications(USER, [{ id: 'reply-1', timestamp: 1_700_000_000 }]);
      expect(
        notificationWasSeen(
          { id: 'reply-1', timestamp: 1_700_000_000_000, unread: true },
          readSeenNotifications(USER)
        )
      ).toBe(true);
    });
  });
});
