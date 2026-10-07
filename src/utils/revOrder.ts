/**
 * The order Revs play in. Revs shared together (a set) reach QDN within a
 * moment of each other, so their `created` times can't be trusted to keep
 * the order the poster chose. Each one carries its place in the set instead,
 * and the whole set sits in time where its first Rev landed.
 */
import type { RevRow } from './revQdn';

/** A set's id, as its Revs' descriptions carry it. */
export const REV_BATCH_ID_PATTERN = /^[0-9a-z]{1,11}$/;

/** 'oldest' is the order they play in; 'newest' is its exact reverse. */
export type RevPlayOrder = 'oldest' | 'newest';

type Orderable = Pick<
  RevRow,
  'name' | 'identifier' | 'created' | 'batchId' | 'batchIndex'
>;

function setKey(row: Orderable): string {
  return row.batchId ? `${row.name}\n${row.batchId}` : '';
}

/**
 * The one place Revs are ordered. A set's time is the node's earliest
 * `created` among its rows, never the poster's clock, so a phone set to the
 * wrong time can't misplace it.
 */
export function sortRevRows<T extends Orderable>(
  rows: readonly T[],
  order: RevPlayOrder
): T[] {
  const setStarts = new Map<string, number>();
  for (const row of rows) {
    const key = setKey(row);
    if (!key) continue;
    const start = setStarts.get(key);
    if (start === undefined || row.created < start) {
      setStarts.set(key, row.created);
    }
  }
  const sorted = rows
    .map((row) => {
      const key = setKey(row);
      return {
        row,
        key,
        at: key ? setStarts.get(key)! : row.created,
        place: key ? (row.batchIndex ?? 0) : 0,
      };
    })
    .sort(
      (a, b) =>
        a.at - b.at ||
        compareText(a.key, b.key) ||
        a.place - b.place ||
        a.row.created - b.row.created ||
        compareText(a.row.identifier, b.row.identifier)
    )
    .map(({ row }) => row);
  return order === 'oldest' ? sorted : sorted.reverse();
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The latest `created` among rows (0 for none): when someone last posted. */
export function revRowsNewestAt(
  rows: readonly Pick<RevRow, 'created'>[]
): number {
  return rows.reduce((newest, row) => Math.max(newest, row.created), 0);
}

/** The Rev that plays last, or undefined for none. */
export function lastInPlayOrder<T extends Orderable>(
  rows: readonly T[]
): T | undefined {
  const sorted = sortRevRows(rows, 'oldest');
  return sorted[sorted.length - 1];
}
