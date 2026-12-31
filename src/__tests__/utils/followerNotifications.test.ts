import { describe, expect, it } from 'vitest';
import { unfollowsFromFollowRows } from '../../utils/followerNotifications';

describe('unfollowsFromFollowRows', () => {
  it('lists the deleted follows, newest first, at the time they happened', () => {
    expect(
      unfollowsFromFollowRows([
        { name: 'river', size: 32, created: 100, updated: 300 },
        { name: 'bob', size: 48, created: 100 },
        { name: 'joe', size: 32, created: 100, updated: 900 },
      ])
    ).toEqual([
      { name: 'joe', at: 900 },
      { name: 'river', at: 300 },
    ]);
  });

  it('uses the first publish when a row was never updated', () => {
    expect(
      unfollowsFromFollowRows([{ name: 'cara', size: 32, created: 70 }])
    ).toEqual([{ name: 'cara', at: 70 }]);
  });

  it('skips a row it cannot name or date', () => {
    expect(
      unfollowsFromFollowRows([
        { size: 32, updated: 5 },
        { name: 'cara', size: 32 },
        null,
      ])
    ).toEqual([]);
    expect(unfollowsFromFollowRows('nope')).toEqual([]);
  });

  it('keeps the newest 40', () => {
    const rows = Array.from({ length: 45 }, (_, index) => ({
      name: `name${index}`,
      size: 32,
      updated: index + 1,
    }));
    const unfollows = unfollowsFromFollowRows(rows);
    expect(unfollows).toHaveLength(40);
    expect(unfollows[0]).toEqual({ name: 'name44', at: 45 });
  });
});
