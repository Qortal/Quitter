import { describe, expect, it } from 'vitest';
import { subscribersInGroups } from '../../utils/subscriberCount';

describe('subscribersInGroups', () => {
  it('does not count the group owner as a subscriber', () => {
    expect(subscribersInGroups([6])).toBe(5);
    expect(subscribersInGroups([1])).toBe(0);
  });

  it('adds subscribers from each active subscription', () => {
    expect(subscribersInGroups([6, 3])).toBe(7);
  });
});
