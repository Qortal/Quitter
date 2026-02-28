import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getLastViewedTimestamp,
  setLastViewedNotificationsTimestamp,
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

    it('stores timestamps independently per user', () => {
      setLastViewedNotificationsTimestamp('alice');
      setLastViewedNotificationsTimestamp('bob');

      const aliceKey = `notifications_last_viewed_alice`;
      const bobKey = `notifications_last_viewed_bob`;
      expect(localStorage.getItem(aliceKey)).not.toBeNull();
      expect(localStorage.getItem(bobKey)).not.toBeNull();
    });
  });
});
