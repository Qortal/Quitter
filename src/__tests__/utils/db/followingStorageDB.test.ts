import { describe, it, expect, vi, beforeEach } from 'vitest';
import localforage from 'localforage';

import {
  loadFollowingList,
  saveFollowingList,
  addFollowedUser,
  removeFollowedUser,
  removeFollowedUserByName,
  isUserFollowed,
  getFollowedUserByIdentifier,
  clearFollowingList,
  getFollowingStorageKey,
  type FollowedUser,
} from '../../../utils/followingStorageDB';

// Reset a per-test in-memory store so tests don't bleed into each other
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
};

const OWNER = 'alice';

const makeUser = (name: string, identifier: string): FollowedUser => ({
  name,
  identifier,
  lastValidated: Date.now(),
});

describe('followingStorageDB', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    makeStore();
  });

  describe('getFollowingStorageKey', () => {
    it('returns the correct storage key for a user', () => {
      expect(getFollowingStorageKey('alice')).toBe('following_alice');
    });
  });

  describe('loadFollowingList', () => {
    it('returns an empty array when nothing is stored', async () => {
      const list = await loadFollowingList(OWNER);
      expect(list).toEqual([]);
    });

    it('returns the stored list', async () => {
      const users = [makeUser('bob', 'id-bob')];
      await saveFollowingList(OWNER, users);
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('bob');
    });
  });

  describe('saveFollowingList', () => {
    it('persists a list and can be retrieved', async () => {
      const users = [makeUser('bob', 'id-bob'), makeUser('carol', 'id-carol')];
      await saveFollowingList(OWNER, users);
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(2);
    });

    it('overwrites any previously stored list', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      await saveFollowingList(OWNER, [makeUser('carol', 'id-carol')]);
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('carol');
    });
  });

  describe('addFollowedUser', () => {
    it('adds a new user to the list', async () => {
      await addFollowedUser(OWNER, makeUser('bob', 'id-bob'));
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('bob');
    });

    it('does not add a duplicate entry with the same identifier', async () => {
      const user = makeUser('bob', 'id-bob');
      await addFollowedUser(OWNER, user);
      await addFollowedUser(OWNER, user);
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
    });

    it('allows adding multiple users with different identifiers', async () => {
      await addFollowedUser(OWNER, makeUser('bob', 'id-bob'));
      await addFollowedUser(OWNER, makeUser('carol', 'id-carol'));
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(2);
    });
  });

  describe('removeFollowedUser', () => {
    it('removes the user with the matching identifier', async () => {
      await saveFollowingList(OWNER, [
        makeUser('bob', 'id-bob'),
        makeUser('carol', 'id-carol'),
      ]);
      await removeFollowedUser(OWNER, 'id-bob');
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('carol');
    });

    it('leaves the list unchanged when identifier is not found', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      await removeFollowedUser(OWNER, 'nonexistent-id');
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
    });
  });

  describe('removeFollowedUserByName', () => {
    it('removes the user with the matching name', async () => {
      await saveFollowingList(OWNER, [
        makeUser('bob', 'id-bob'),
        makeUser('carol', 'id-carol'),
      ]);
      await removeFollowedUserByName(OWNER, 'bob');
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('carol');
    });

    it('leaves the list unchanged when name is not found', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      await removeFollowedUserByName(OWNER, 'nobody');
      const list = await loadFollowingList(OWNER);
      expect(list).toHaveLength(1);
    });
  });

  describe('isUserFollowed', () => {
    it('returns false when the list is empty', async () => {
      expect(await isUserFollowed(OWNER, 'bob')).toBe(false);
    });

    it('returns true when the user is in the following list', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      expect(await isUserFollowed(OWNER, 'bob')).toBe(true);
    });

    it('returns false when the user is not in the following list', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      expect(await isUserFollowed(OWNER, 'carol')).toBe(false);
    });
  });

  describe('getFollowedUserByIdentifier', () => {
    it('returns null when identifier is not found', async () => {
      const result = await getFollowedUserByIdentifier(OWNER, 'missing-id');
      expect(result).toBeNull();
    });

    it('returns the matching followed user object', async () => {
      const user = makeUser('bob', 'id-bob');
      await saveFollowingList(OWNER, [user]);
      const result = await getFollowedUserByIdentifier(OWNER, 'id-bob');
      expect(result?.name).toBe('bob');
      expect(result?.identifier).toBe('id-bob');
    });
  });

  describe('clearFollowingList', () => {
    it('removes all entries for the user', async () => {
      await saveFollowingList(OWNER, [makeUser('bob', 'id-bob')]);
      await clearFollowingList(OWNER);
      const list = await loadFollowingList(OWNER);
      expect(list).toEqual([]);
    });
  });
});
