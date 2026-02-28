import { describe, it, expect, vi, beforeEach } from 'vitest';

// qapp-core uses a non-.js dayjs import that breaks in ESM test mode — mock it.
vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import {
  handleFollowUser,
  handleUnfollowUser,
} from '../../utils/followingHelpers';

// We mock the entire followingStorageDB so we can spy on addFollowedUser
// and removeFollowedUserByName directly without needing a real IndexedDB.
vi.mock('../../utils/followingStorageDB', () => ({
  addFollowedUser: vi.fn(async () => {}),
  removeFollowedUserByName: vi.fn(async () => {}),
}));

import {
  addFollowedUser,
  removeFollowedUserByName,
} from '../../utils/followingStorageDB';

// A minimal identifierOperations mock that simulates hashing
const makeIdentifierOps = (followHash = 'FOLLOW_HASH', userHash = 'USER_HASH') => ({
  hashString: vi.fn(async (input: string) => {
    if (input === 'follow') return followHash;
    return userHash;
  }),
});

describe('followingHelpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handleFollowUser', () => {
    it('calls addFollowedUser with the correct name and identifier', async () => {
      const ops = makeIdentifierOps('FOLLOW_HASH', 'USER_HASH');

      await handleFollowUser('alice', 'bob', ops);

      expect(addFollowedUser).toHaveBeenCalledTimes(1);
      const [callerName, followedUser] = vi.mocked(addFollowedUser).mock.calls[0];
      expect(callerName).toBe('alice');
      expect(followedUser.name).toBe('bob');
      expect(followedUser.identifier).toBe('FOLLOW_HASHUSER_HASH');
    });

    it('constructs the identifier by concatenating followHash + userHash', async () => {
      const ops = makeIdentifierOps('AAA', 'BBB');
      await handleFollowUser('alice', 'bob', ops);

      const [, followedUser] = vi.mocked(addFollowedUser).mock.calls[0];
      expect(followedUser.identifier).toBe('AAABBB');
    });

    it('throws when currentUserName is empty', async () => {
      const ops = makeIdentifierOps();
      await expect(handleFollowUser('', 'bob', ops)).rejects.toThrow(
        'Both user names are required'
      );
    });

    it('throws when targetUserName is empty', async () => {
      const ops = makeIdentifierOps();
      await expect(handleFollowUser('alice', '', ops)).rejects.toThrow(
        'Both user names are required'
      );
    });

    it('throws when identifierOperations fails to hash', async () => {
      const ops = { hashString: vi.fn(async () => null) };
      await expect(handleFollowUser('alice', 'bob', ops)).rejects.toThrow(
        'Failed to create follow identifier'
      );
    });

    it('stores a lastValidated timestamp close to now', async () => {
      const ops = makeIdentifierOps('H1', 'H2');
      const before = Date.now();
      await handleFollowUser('alice', 'bob', ops);
      const after = Date.now();

      const [, followedUser] = vi.mocked(addFollowedUser).mock.calls[0];
      expect(followedUser.lastValidated).toBeGreaterThanOrEqual(before);
      expect(followedUser.lastValidated).toBeLessThanOrEqual(after);
    });
  });

  describe('handleUnfollowUser', () => {
    it('calls removeFollowedUserByName with the correct arguments', async () => {
      await handleUnfollowUser('alice', 'bob');

      expect(removeFollowedUserByName).toHaveBeenCalledOnce();
      expect(removeFollowedUserByName).toHaveBeenCalledWith('alice', 'bob');
    });

    it('throws when currentUserName is empty', async () => {
      await expect(handleUnfollowUser('', 'bob')).rejects.toThrow(
        'Both user names are required'
      );
    });

    it('throws when targetUserName is empty', async () => {
      await expect(handleUnfollowUser('alice', '')).rejects.toThrow(
        'Both user names are required'
      );
    });
  });
});
