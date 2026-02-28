import { describe, it, expect, vi, beforeEach } from 'vitest';

// localforage is auto-mocked via src/test/setup.ts
import localforage from 'localforage';

import {
  getCachedPrimaryName,
  setCachedPrimaryName,
  cleanupExpiredPrimaryNames,
} from '../../utils/primaryNamesCache';

const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours
const ADDRESS = '0xABC123';
const NAME = 'alice';

// The setup mock makes localforage.createInstance return the same mock instance.
// primaryNamesCache.ts calls createInstance at module-load time, so the exported
// functions already use the mocked instance.

describe('primaryNamesCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset in-memory store between tests by clearing the mock implementation
    const store: Record<string, unknown> = {};
    vi.mocked(localforage.getItem).mockImplementation(async (key: string) => store[key] ?? null);
    vi.mocked(localforage.setItem).mockImplementation(async (key: string, value: unknown) => {
      store[key] = value;
      return value;
    });
    vi.mocked(localforage.removeItem).mockImplementation(async (key: string) => {
      delete store[key];
    });
    vi.mocked(localforage.keys).mockImplementation(async () => Object.keys(store));
  });

  describe('getCachedPrimaryName', () => {
    it('returns undefined when no entry exists in cache', async () => {
      const result = await getCachedPrimaryName(ADDRESS);
      expect(result).toBeUndefined();
    });

    it('returns the cached name when within TTL', async () => {
      await setCachedPrimaryName(ADDRESS, NAME);
      const result = await getCachedPrimaryName(ADDRESS);
      expect(result).toBe(NAME);
    });

    it('returns null when cached name is null (user has no primary name)', async () => {
      await setCachedPrimaryName(ADDRESS, null);
      const result = await getCachedPrimaryName(ADDRESS);
      expect(result).toBeNull();
    });

    it('returns undefined and removes the entry when cache has expired', async () => {
      // Seed an expired entry directly via the mock
      const expiredEntry = {
        address: ADDRESS,
        name: NAME,
        timestamp: Date.now() - CACHE_DURATION - 1000,
      };
      vi.mocked(localforage.getItem).mockResolvedValueOnce(expiredEntry);

      const result = await getCachedPrimaryName(ADDRESS);

      expect(result).toBeUndefined();
      expect(localforage.removeItem).toHaveBeenCalledWith(ADDRESS);
    });
  });

  describe('setCachedPrimaryName', () => {
    it('stores an entry with address, name, and current timestamp', async () => {
      const before = Date.now();
      await setCachedPrimaryName(ADDRESS, NAME);
      const after = Date.now();

      const storedCall = vi.mocked(localforage.setItem).mock.calls[0];
      expect(storedCall[0]).toBe(ADDRESS);

      const stored = storedCall[1] as { address: string; name: string; timestamp: number };
      expect(stored.address).toBe(ADDRESS);
      expect(stored.name).toBe(NAME);
      expect(stored.timestamp).toBeGreaterThanOrEqual(before);
      expect(stored.timestamp).toBeLessThanOrEqual(after);
    });

    it('can store null as the name', async () => {
      await setCachedPrimaryName(ADDRESS, null);
      const storedCall = vi.mocked(localforage.setItem).mock.calls[0];
      const stored = storedCall[1] as { name: string | null };
      expect(stored.name).toBeNull();
    });
  });

  describe('cleanupExpiredPrimaryNames', () => {
    it('removes entries whose timestamp is older than 24 hours', async () => {
      const expiredKey = 'expiredAddr';
      const freshKey = 'freshAddr';
      const now = Date.now();

      const store: Record<string, unknown> = {
        [expiredKey]: { address: expiredKey, name: 'eve', timestamp: now - CACHE_DURATION - 1000 },
        [freshKey]: { address: freshKey, name: 'bob', timestamp: now - 1000 },
      };

      vi.mocked(localforage.keys).mockResolvedValueOnce([expiredKey, freshKey]);
      vi.mocked(localforage.getItem).mockImplementation(async (key: string) => store[key] ?? null);

      await cleanupExpiredPrimaryNames();

      expect(localforage.removeItem).toHaveBeenCalledWith(expiredKey);
      expect(localforage.removeItem).not.toHaveBeenCalledWith(freshKey);
    });

    it('does not call removeItem when all entries are fresh', async () => {
      const freshKey = 'freshAddr';
      const store: Record<string, unknown> = {
        [freshKey]: { address: freshKey, name: 'bob', timestamp: Date.now() - 1000 },
      };

      vi.mocked(localforage.keys).mockResolvedValueOnce([freshKey]);
      vi.mocked(localforage.getItem).mockImplementation(async (key: string) => store[key] ?? null);

      await cleanupExpiredPrimaryNames();

      expect(localforage.removeItem).not.toHaveBeenCalled();
    });

    it('does nothing when cache is empty', async () => {
      vi.mocked(localforage.keys).mockResolvedValueOnce([]);
      await cleanupExpiredPrimaryNames();
      expect(localforage.removeItem).not.toHaveBeenCalled();
    });
  });
});
