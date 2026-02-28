import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  saveProfileToCache,
  loadProfileFromCache,
  clearProfileCache,
  hasCachedProfile,
} from '../../utils/profileCache';

// jsdom ships with an in-memory IndexedDB implementation, so we use it directly
// without mocking. Each test runs against a fresh DB state because vi.clearAllMocks()
// only resets spies — the IDB store persists between tests inside the same suite.
// We therefore clear the cache explicitly in beforeEach.

const USER = 'alice';
const PROFILE_DATA = { bio: 'Hello world', qortalName: USER, avatar: 'data:image/png;base64,abc' };

describe('profileCache (IndexedDB)', () => {
  beforeEach(async () => {
    await clearProfileCache(USER);
    await clearProfileCache('bob');
  });

  describe('saveProfileToCache', () => {
    it('stores profile data for the given user', async () => {
      await saveProfileToCache(USER, PROFILE_DATA);
      const loaded = await loadProfileFromCache(USER);
      expect(loaded).not.toBeNull();
      expect(loaded?.bio).toBe(PROFILE_DATA.bio);
      expect(loaded?.avatar).toBe(PROFILE_DATA.avatar);
    });

    it('does nothing when qortalName is empty string', async () => {
      await saveProfileToCache('', PROFILE_DATA);
      // Should not throw; nothing stored
      const loaded = await loadProfileFromCache('');
      expect(loaded).toBeNull();
    });
  });

  describe('loadProfileFromCache', () => {
    it('returns null when no cache entry exists', async () => {
      const result = await loadProfileFromCache('nonexistent');
      expect(result).toBeNull();
    });

    it('returns null when qortalName is undefined', async () => {
      const result = await loadProfileFromCache(undefined);
      expect(result).toBeNull();
    });

    it('returns the profile within the 5-minute TTL', async () => {
      await saveProfileToCache(USER, PROFILE_DATA);
      const loaded = await loadProfileFromCache(USER);
      expect(loaded).not.toBeNull();
      expect(loaded?.qortalName).toBe(USER);
    });

    it('does not return the timestamp field in the result', async () => {
      await saveProfileToCache(USER, PROFILE_DATA);
      const loaded = await loadProfileFromCache(USER);
      expect(loaded).not.toHaveProperty('timestamp');
    });

    it('returns null when cached profile belongs to a different user', async () => {
      // Save profile for alice but try to load it as bob
      await saveProfileToCache(USER, { ...PROFILE_DATA, qortalName: USER });
      const loaded = await loadProfileFromCache('bob');
      expect(loaded).toBeNull();
    });
  });

  describe('clearProfileCache', () => {
    it('removes the cached entry so subsequent loads return null', async () => {
      await saveProfileToCache(USER, PROFILE_DATA);
      await clearProfileCache(USER);
      const loaded = await loadProfileFromCache(USER);
      expect(loaded).toBeNull();
    });

    it('does nothing when qortalName is undefined', async () => {
      await expect(clearProfileCache(undefined)).resolves.toBeUndefined();
    });
  });

  describe('hasCachedProfile', () => {
    it('returns false when no cache entry exists', async () => {
      expect(await hasCachedProfile('nobody')).toBe(false);
    });

    it('returns true when a valid cache entry exists', async () => {
      await saveProfileToCache(USER, PROFILE_DATA);
      expect(await hasCachedProfile(USER)).toBe(true);
    });

    it('returns false for undefined input', async () => {
      expect(await hasCachedProfile(undefined)).toBe(false);
    });
  });
});
