import { describe, expect, it } from 'vitest';
import {
  RECENT_NAMES_LIMIT,
  orderNamesByRecent,
  rememberRecentName,
} from '../../utils/recentNames';

describe('rememberRecentName', () => {
  it('moves the name to the front once, and keeps only the last few', () => {
    expect(rememberRecentName(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
    expect(rememberRecentName(undefined, 'a')).toEqual(['a']);
    const long = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(rememberRecentName(long, 'z')).toHaveLength(RECENT_NAMES_LIMIT);
  });
});

describe('orderNamesByRecent', () => {
  it('puts the current name first, then recent owned names, then the rest', () => {
    expect(
      orderNamesByRecent(['a', 'b', 'c', 'd'], ['c', 'x', 'a'], 'b')
    ).toEqual({ recent: ['b', 'c', 'a'], rest: ['d'] });
  });

  it('keeps the node order when nothing was used yet', () => {
    expect(orderNamesByRecent(['a', 'b'], undefined)).toEqual({
      recent: [],
      rest: ['a', 'b'],
    });
  });
});
