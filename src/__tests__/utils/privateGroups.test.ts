import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({ EnumCollisionStrength: { HIGH: 14 } }));

import {
  canPostToGroup,
  postingGroupIds,
  readPrivateGroups,
  sortGroupsByActivity,
  type PrivateGroup,
} from '../../utils/privateGroups';

const group = (over: Partial<PrivateGroup> = {}): PrivateGroup => ({
  groupId: 1,
  groupName: 'Book club',
  description: '',
  owner: 'Qowner',
  ownerName: 'Owner',
  memberCount: 3,
  ...over,
});

describe('private groups', () => {
  it('keeps closed groups only, once each, by name', () => {
    const groups = readPrivateGroups([
      { groupId: 2, groupName: 'zeta', isOpen: false, owner: 'Q2' },
      { groupId: 3, groupName: 'Open house', isOpen: true },
      { groupId: 1, groupName: 'Alpha', isOpen: false, ownerPrimaryName: 'Al' },
      { groupId: 1, groupName: 'Alpha again', isOpen: false },
      { groupId: 'x', groupName: 'Broken', isOpen: false },
      { groupId: 5, groupName: '  ', isOpen: false },
    ]);
    expect(groups.map((g) => [g.groupId, g.groupName, g.ownerName])).toEqual([
      [1, 'Alpha', 'Al'],
      [2, 'zeta', ''],
    ]);
  });

  it('lets any member post, but only the owner in a subscription group', () => {
    const subscription = group({ groupId: 7 });
    expect(canPostToGroup(group(), 'Qmember', [7])).toBe(true);
    expect(canPostToGroup(subscription, 'Qmember', [7])).toBe(false);
    expect(canPostToGroup(subscription, 'Qowner', [7])).toBe(true);
  });

  it('lists groups with the newest posts first, then the rest by name', () => {
    const sorted = sortGroupsByActivity(
      [
        group({ groupId: 1, groupName: 'beta' }),
        group({ groupId: 2, groupName: 'Alpha' }),
        group({ groupId: 3, groupName: 'Quiet' }),
        group({ groupId: 4, groupName: 'Busy' }),
      ],
      { 3: 100, 4: 500 }
    );
    expect(sorted.map((g) => g.groupId)).toEqual([4, 3, 2, 1]);
  });

  it('gives the groups with posts in one steady order', () => {
    expect(postingGroupIds({ 9: 1, 2: 5, 0: 3 })).toEqual([2, 9]);
    expect(postingGroupIds(null)).toEqual([]);
  });
});
