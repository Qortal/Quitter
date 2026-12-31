import { describe, it, expect, vi, beforeEach } from 'vitest';
import localforage from 'localforage';

import {
  loadShownNotifications,
  saveShownNotifications,
  addShownNotifications,
  clearShownNotifications,
  cleanupStaleNotifications,
  loadSnackbarEnabled,
  saveSnackbarEnabled,
  loadSoundEnabled,
  saveSoundEnabled,
  getShownNotificationsKey,
  type ShownNotification,
} from '../../../utils/notificationStorageDB';

const STALE_THRESHOLD = 48 * 60 * 60 * 1000; // 48 hours
const USER = 'alice';

const makeStore = () => {
  const store: Record<string, unknown> = {};
  vi.mocked(localforage.getItem).mockImplementation(async (key: string) => store[key] ?? null);
  vi.mocked(localforage.setItem).mockImplementation(async (key: string, value: unknown) => {
    store[key] = value;
    return value;
  });
  vi.mocked(localforage.removeItem).mockImplementation(async (key: string) => {
    delete store[key];
  });
  return store;
};

describe('notificationStorageDB', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    makeStore();
  });

  describe('getShownNotificationsKey', () => {
    it('returns a namespaced key for the user', () => {
      expect(getShownNotificationsKey(USER)).toBe('shown_notifications_alice');
    });
  });

  describe('loadShownNotifications', () => {
    it('returns an empty array when nothing is stored', async () => {
      const result = await loadShownNotifications(USER);
      expect(result).toEqual([]);
    });

    it('returns stored notification IDs', async () => {
      await saveShownNotifications(USER, ['id-1', 'id-2']);
      const result = await loadShownNotifications(USER);
      expect(result).toContain('id-1');
      expect(result).toContain('id-2');
    });

    it('filters out entries older than 48 hours and saves the cleaned list', async () => {
      const staleEntry: ShownNotification = { id: 'stale-id', timestamp: Date.now() - STALE_THRESHOLD - 1000 };
      const freshEntry: ShownNotification = { id: 'fresh-id', timestamp: Date.now() - 1000 };

      const key = getShownNotificationsKey(USER);
      const store: Record<string, unknown> = { [key]: [staleEntry, freshEntry] };

      vi.mocked(localforage.getItem).mockImplementation(async (k: string) => store[k] ?? null);
      vi.mocked(localforage.setItem).mockImplementation(async (k: string, value: unknown) => {
        store[k] = value;
        return value;
      });

      const result = await loadShownNotifications(USER);

      expect(result).not.toContain('stale-id');
      expect(result).toContain('fresh-id');
      // Should have persisted the cleaned list
      expect(localforage.setItem).toHaveBeenCalled();
    });

    it('does not write back when all entries are fresh', async () => {
      const freshEntry: ShownNotification = { id: 'fresh-id', timestamp: Date.now() - 1000 };
      const key = getShownNotificationsKey(USER);
      const store: Record<string, unknown> = { [key]: [freshEntry] };
      vi.mocked(localforage.getItem).mockImplementation(async (k: string) => store[k] ?? null);

      await loadShownNotifications(USER);

      // setItem should NOT be called because nothing was cleaned up
      expect(localforage.setItem).not.toHaveBeenCalled();
    });
  });

  describe('saveShownNotifications', () => {
    it('stores notification IDs as ShownNotification objects with timestamps', async () => {
      const before = Date.now();
      await saveShownNotifications(USER, ['id-1', 'id-2']);
      const after = Date.now();

      const callArgs = vi.mocked(localforage.setItem).mock.calls[0];
      const stored = callArgs[1] as ShownNotification[];

      expect(stored).toHaveLength(2);
      stored.forEach((entry) => {
        expect(entry.timestamp).toBeGreaterThanOrEqual(before);
        expect(entry.timestamp).toBeLessThanOrEqual(after);
      });
    });
  });

  describe('addShownNotifications', () => {
    it('adds new IDs to an existing list', async () => {
      await saveShownNotifications(USER, ['id-1']);
      await addShownNotifications(USER, ['id-2']);
      const result = await loadShownNotifications(USER);
      expect(result).toContain('id-1');
      expect(result).toContain('id-2');
    });

    it('does not add duplicate IDs', async () => {
      await saveShownNotifications(USER, ['id-1']);
      await addShownNotifications(USER, ['id-1']);
      const result = await loadShownNotifications(USER);
      expect(result.filter((id) => id === 'id-1')).toHaveLength(1);
    });

    it('keeps the time each ID was first shown, so old ones still expire', async () => {
      const key = getShownNotificationsKey(USER);
      const shownLongAgo = Date.now() - STALE_THRESHOLD + 60_000;
      const store = makeStore();
      store[key] = [{ id: 'old-id', timestamp: shownLongAgo }];

      await addShownNotifications(USER, ['new-id']);
      await saveShownNotifications(USER, ['old-id', 'new-id']);

      const stored = store[key] as ShownNotification[];
      expect(stored.find((entry) => entry.id === 'old-id')?.timestamp).toBe(
        shownLongAgo
      );

      vi.spyOn(Date, 'now').mockReturnValue(shownLongAgo + STALE_THRESHOLD + 1);
      try {
        expect(await loadShownNotifications(USER)).toEqual(['new-id']);
      } finally {
        vi.mocked(Date.now).mockRestore();
      }
    });

    it('does nothing when all provided IDs already exist', async () => {
      await saveShownNotifications(USER, ['id-1', 'id-2']);
      const callsBefore = vi.mocked(localforage.setItem).mock.calls.length;
      await addShownNotifications(USER, ['id-1', 'id-2']);
      // setItem should not be called again
      expect(vi.mocked(localforage.setItem).mock.calls.length).toBe(callsBefore);
    });
  });

  describe('clearShownNotifications', () => {
    it('removes all notifications for the user', async () => {
      await saveShownNotifications(USER, ['id-1', 'id-2']);
      await clearShownNotifications(USER);
      const result = await loadShownNotifications(USER);
      expect(result).toEqual([]);
    });
  });

  describe('cleanupStaleNotifications', () => {
    it('returns 0 when there are no stored notifications', async () => {
      const cleaned = await cleanupStaleNotifications(USER);
      expect(cleaned).toBe(0);
    });

    it('returns the number of stale entries that were removed', async () => {
      const stale: ShownNotification = { id: 'stale', timestamp: Date.now() - STALE_THRESHOLD - 1000 };
      const fresh: ShownNotification = { id: 'fresh', timestamp: Date.now() - 1000 };
      const key = getShownNotificationsKey(USER);
      const store: Record<string, unknown> = { [key]: [stale, fresh] };

      vi.mocked(localforage.getItem).mockImplementation(async (k: string) => store[k] ?? null);
      vi.mocked(localforage.setItem).mockImplementation(async (k: string, value: unknown) => {
        store[k] = value;
        return value;
      });

      const cleaned = await cleanupStaleNotifications(USER);
      expect(cleaned).toBe(1);
    });

    it('returns 0 and does not write when all entries are fresh', async () => {
      const fresh: ShownNotification = { id: 'fresh', timestamp: Date.now() - 1000 };
      const key = getShownNotificationsKey(USER);
      const store: Record<string, unknown> = { [key]: [fresh] };

      vi.mocked(localforage.getItem).mockImplementation(async (k: string) => store[k] ?? null);

      const cleaned = await cleanupStaleNotifications(USER);
      expect(cleaned).toBe(0);
      expect(localforage.setItem).not.toHaveBeenCalled();
    });
  });

  describe('loadSnackbarEnabled / saveSnackbarEnabled', () => {
    it('defaults to true when no preference is stored', async () => {
      expect(await loadSnackbarEnabled()).toBe(true);
    });

    it('returns saved preference (false)', async () => {
      await saveSnackbarEnabled(false);
      // Simulate the setItem having stored the value
      vi.mocked(localforage.getItem).mockResolvedValueOnce(false);
      expect(await loadSnackbarEnabled()).toBe(false);
    });

    it('returns saved preference (true)', async () => {
      await saveSnackbarEnabled(true);
      vi.mocked(localforage.getItem).mockResolvedValueOnce(true);
      expect(await loadSnackbarEnabled()).toBe(true);
    });
  });

  describe('loadSoundEnabled / saveSoundEnabled', () => {
    it('defaults to true when no preference is stored', async () => {
      expect(await loadSoundEnabled()).toBe(true);
    });

    it('returns saved preference (false)', async () => {
      await saveSoundEnabled(false);
      vi.mocked(localforage.getItem).mockResolvedValueOnce(false);
      expect(await loadSoundEnabled()).toBe(false);
    });
  });
});
