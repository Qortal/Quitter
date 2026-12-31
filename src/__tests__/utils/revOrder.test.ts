import { describe, expect, it } from 'vitest';
import {
  lastInPlayOrder,
  revRowsNewestAt,
  sortRevRows,
} from '../../utils/revOrder';
import type { RevRow } from '../../utils/revQdn';

const row = (
  identifier: string,
  created: number,
  extra: Partial<RevRow> = {}
): RevRow => ({ name: 'ann', identifier, created, ...extra });

const ids = (rows: RevRow[]) => rows.map((item) => item.identifier);

describe('sortRevRows', () => {
  it('orders Revs posted one at a time by when they landed, both ways', () => {
    const rows = [row('b', 20), row('a', 10), row('c', 30)];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual(['a', 'b', 'c']);
    expect(ids(sortRevRows(rows, 'newest'))).toEqual(['c', 'b', 'a']);
    // The input is left as it was.
    expect(ids(rows)).toEqual(['b', 'a', 'c']);
  });

  it('breaks a tie in time by identifier, so every list agrees', () => {
    const rows = [row('y', 10), row('x', 10)];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual(['x', 'y']);
    expect(ids(sortRevRows([...rows].reverse(), 'oldest'))).toEqual(['x', 'y']);
  });

  it('plays a set in the order it was posted, whatever times the node gave it', () => {
    const rows = [
      row('s2', 1003, { batchId: 'set1', batchIndex: 2 }),
      row('s0', 1005, { batchId: 'set1', batchIndex: 0 }),
      row('s1', 1001, { batchId: 'set1', batchIndex: 1 }),
    ];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual(['s0', 's1', 's2']);
  });

  it('places a set in time at its earliest Rev', () => {
    const rows = [
      row('before', 900),
      row('s1', 1001, { batchId: 'set1', batchIndex: 1 }),
      row('between', 1002),
      row('s0', 1005, { batchId: 'set1', batchIndex: 0 }),
      row('after', 1100),
    ];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual([
      'before',
      's0',
      's1',
      'between',
      'after',
    ]);
  });

  it('keeps two people’s sets apart even with the same set id', () => {
    const rows = [
      row('a1', 1000, { batchId: 'same', batchIndex: 1 }),
      row('b0', 1003, { name: 'bob', batchId: 'same', batchIndex: 0 }),
      row('a0', 1004, { batchId: 'same', batchIndex: 0 }),
      row('b1', 1001, { name: 'bob', batchId: 'same', batchIndex: 1 }),
    ];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual(['a0', 'a1', 'b0', 'b1']);
  });

  it("makes 'newest' the exact mirror of 'oldest'", () => {
    const rows = [
      row('s1', 1001, { batchId: 'set1', batchIndex: 1 }),
      row('x', 1001),
      row('s0', 1005, { batchId: 'set1', batchIndex: 0 }),
      row('t0', 2000, { batchId: 'set2', batchIndex: 0 }),
      row('t1', 1999, { batchId: 'set2', batchIndex: 1 }),
      row('y', 500),
    ];
    expect(ids(sortRevRows(rows, 'newest'))).toEqual(
      ids(sortRevRows(rows, 'oldest')).reverse()
    );
    expect(ids(sortRevRows(sortRevRows(rows, 'newest'), 'oldest'))).toEqual(
      ids(sortRevRows(rows, 'oldest'))
    );
  });

  it('still orders part of a set, such as when its first Rev is gone', () => {
    const rows = [
      row('s3', 1001, { batchId: 'set1', batchIndex: 3 }),
      row('s1', 1004, { batchId: 'set1', batchIndex: 1 }),
      row('s2', 1002, { batchId: 'set1', batchIndex: 2 }),
    ];
    expect(ids(sortRevRows(rows, 'oldest'))).toEqual(['s1', 's2', 's3']);
  });
});

describe('revRowsNewestAt', () => {
  it('is the latest time among the rows, or 0 for none', () => {
    expect(revRowsNewestAt([row('a', 5), row('b', 9), row('c', 7)])).toBe(9);
    expect(revRowsNewestAt([])).toBe(0);
  });
});

describe('lastInPlayOrder', () => {
  it('is the Rev that plays last, even when it landed first', () => {
    expect(
      lastInPlayOrder([
        row('s1', 1000, { batchId: 'set1', batchIndex: 1 }),
        row('s0', 1003, { batchId: 'set1', batchIndex: 0 }),
      ])?.identifier
    ).toBe('s1');
    expect(lastInPlayOrder([row('a', 1), row('b', 2)])?.identifier).toBe('b');
    expect(lastInPlayOrder([])).toBeUndefined();
  });
});
