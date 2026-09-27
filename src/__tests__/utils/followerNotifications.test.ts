import { describe, expect, it } from 'vitest';
import {
  readKnownFollowers,
  syncFollowerMemory,
  writeKnownFollowers,
} from '../../utils/followerNotifications';

describe('syncFollowerMemory', () => {
  it('treats the first follower list as a baseline', () => {
    expect(syncFollowerMemory(null, ['bob', 'cara'], 500)).toEqual({
      names: ['bob', 'cara'],
      unfollows: [],
    });
  });

  it('records a name that stops following and drops it if they follow again', () => {
    const afterLeave = syncFollowerMemory(
      { names: ['bob', 'cara'], unfollows: [] },
      ['cara'],
      800
    );
    expect(afterLeave.unfollows).toEqual([{ name: 'bob', at: 800 }]);

    const afterReturn = syncFollowerMemory(afterLeave, ['cara', 'bob'], 900);
    expect(afterReturn.unfollows).toEqual([]);
    expect(afterReturn.names).toEqual(['cara', 'bob']);
  });

  it('keeps an unfollow on the next check', () => {
    const memory = syncFollowerMemory(
      { names: ['bob'], unfollows: [{ name: 'bob', at: 800 }] },
      [],
      900
    );
    expect(memory.unfollows).toEqual([{ name: 'bob', at: 800 }]);
  });
});

describe('known follower storage', () => {
  it('round-trips the remembered followers for one account', () => {
    const memory = { names: ['bob'], unfollows: [{ name: 'cara', at: 10 }] };
    writeKnownFollowers('alice', memory);
    expect(readKnownFollowers('alice')).toEqual(memory);
    expect(readKnownFollowers('dave')).toBeNull();
  });
});
