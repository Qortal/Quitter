import { describe, expect, it } from 'vitest';
import { REV_ACTIVE_WINDOW_MS, REV_MAX_ACTIVE } from '../../constants/revs';
import type { RevRow } from '../../utils/revQdn';
import {
  activeRevsByName,
  firstUnseenIndex,
  hasUnseen,
  newRevLabel,
  orderTrayUsers,
  pruneSeen,
  REV_SEEN_KEEP_MAX,
  REV_SEEN_KEEP_MS,
  ringFor,
  withOwnPending,
  type RevTrayUser,
} from '../../utils/revTray';

const NOW = 1_800_000_000_000;
const row = (name: string, identifier: string, created: number) => ({
  name,
  identifier,
  created,
});
// A Rev shared as part of a set: its place in it, from 0.
const setRow = (
  name: string,
  identifier: string,
  created: number,
  batchIndex: number
): RevRow => ({ name, identifier, created, batchId: 'set1', batchIndex });

function user(name: string, overrides: Partial<RevTrayUser> = {}): RevTrayUser {
  return {
    name,
    revs: [row(name, `${name}-1`, NOW)],
    newestAt: NOW,
    followed: false,
    unseen: true,
    ...overrides,
  };
}

describe('activeRevsByName', () => {
  it('keeps the last 7 days, newest first, grouped by person', () => {
    const byName = activeRevsByName(
      [
        row('ann', 'a-old', NOW - REV_ACTIVE_WINDOW_MS - 1),
        row('ann', 'a-1', NOW - 5_000),
        row('ann', 'a-2', NOW - 1_000),
        row('bob', 'b-1', NOW - 2_000),
      ],
      NOW
    );
    expect(byName.get('ann')?.map((rev) => rev.identifier)).toEqual([
      'a-2',
      'a-1',
    ]);
    expect(byName.get('bob')?.map((rev) => rev.identifier)).toEqual(['b-1']);
  });

  it('counts a Rev found by two searches once, and keeps only the newest 10', () => {
    const rows = Array.from({ length: REV_MAX_ACTIVE + 3 }, (_, index) =>
      row('ann', `a-${index}`, NOW - index * 1000)
    );
    const byName = activeRevsByName([...rows, rows[0]], NOW);
    const ann = byName.get('ann') ?? [];
    expect(ann).toHaveLength(REV_MAX_ACTIVE);
    expect(ann[0].identifier).toBe('a-0');
  });

  it('keeps a set together in reverse of its order, however the node timed it', () => {
    const byName = activeRevsByName(
      [
        row('ann', 'a-old', NOW - 9_000),
        setRow('ann', 's-1', NOW - 4_000, 1),
        setRow('ann', 's-0', NOW - 3_000, 0),
        row('ann', 'a-new', NOW - 1_000),
        setRow('ann', 's-2', NOW - 5_000, 2),
      ],
      NOW
    );
    expect(byName.get('ann')?.map((rev) => rev.identifier)).toEqual([
      'a-new',
      's-2',
      's-1',
      's-0',
      'a-old',
    ]);
  });

  it('keeps the 10 that play last when a set takes it past 10', () => {
    const rows = [
      row('ann', 'a-early', NOW - 60_000),
      ...Array.from({ length: REV_MAX_ACTIVE }, (_, index) =>
        // The node gave the set's Revs times in no particular order.
        setRow('ann', `s-${index}`, NOW - 10_000 + ((index * 7) % 10), index)
      ),
    ];
    const ann = activeRevsByName(rows, NOW).get('ann') ?? [];
    expect(ann.map((rev) => rev.identifier)).toEqual(
      Array.from({ length: REV_MAX_ACTIVE }, (_, index) => `s-${9 - index}`)
    );
  });

  it('ignores Revs dated far in the future', () => {
    expect(activeRevsByName([row('ann', 'x', NOW + 3_600_000)], NOW).size).toBe(
      0
    );
  });
});

describe('watched state', () => {
  it('starts at the first unwatched Rev', () => {
    const revs = [row('a', '1', 1), row('a', '2', 2), row('a', '3', 3)];
    expect(firstUnseenIndex(revs, { '1': 1 })).toBe(1);
    expect(firstUnseenIndex(revs, { '1': 1, '2': 1, '3': 1 })).toBe(0);
    expect(hasUnseen(revs, { '1': 1, '2': 1 })).toBe(true);
    expect(hasUnseen(revs, { '1': 1, '2': 1, '3': 1 })).toBe(false);
  });

  it('remembers watched Revs for half a year, long after the top bar', () => {
    const lastWeek = NOW - REV_ACTIVE_WINDOW_MS - 2 * 24 * 60 * 60 * 1000;
    const ancient = NOW - REV_SEEN_KEEP_MS - 1;
    expect(pruneSeen({ keep: lastWeek, drop: ancient }, NOW)).toEqual({
      keep: lastWeek,
    });
  });

  it('keeps the Revs watched last when there are too many', () => {
    const seen: Record<string, number> = {};
    for (let index = 0; index <= REV_SEEN_KEEP_MAX; index += 1) {
      seen[`r${index}`] = NOW - REV_SEEN_KEEP_MAX + index;
    }
    const kept = pruneSeen(seen, NOW);
    expect(Object.keys(kept)).toHaveLength(REV_SEEN_KEEP_MAX);
    // The first watched goes.
    expect(kept.r0).toBeUndefined();
    expect(kept[`r${REV_SEEN_KEEP_MAX}`]).toBe(NOW);
  });
});

describe('orderTrayUsers', () => {
  it('puts unwatched first, then people you follow, then the newest', () => {
    const ordered = orderTrayUsers([
      user('seen-followed', { unseen: false, followed: true }),
      user('new-other-old', { newestAt: 1 }),
      user('new-other-recent', { newestAt: 5 }),
      user('new-followed', { followed: true, newestAt: 0 }),
    ]);
    expect(ordered.map((entry) => entry.name)).toEqual([
      'new-followed',
      'new-other-recent',
      'new-other-old',
      'seen-followed',
    ]);
  });
});

describe('ringFor', () => {
  const tray = {
    own: user('me', { unseen: false }),
    others: [user('ann'), user('bob', { revs: [] })],
  };

  it('is bright while unwatched, dim after, and absent without Revs', () => {
    expect(ringFor(tray, 'ann')).toBe('new');
    expect(ringFor(tray, 'me')).toBe('seen');
    expect(ringFor(tray, 'bob')).toBeUndefined();
    expect(ringFor(tray, 'nobody')).toBeUndefined();
    expect(ringFor(tray, undefined)).toBeUndefined();
  });
});

describe('newRevLabel', () => {
  it('names one person, or the first and how many more', () => {
    expect(newRevLabel(['Ann'])).toBe('New Rev from Ann');
    expect(newRevLabel(['Ann', 'Bob'])).toBe('New Revs from Ann and 1 other');
    expect(newRevLabel(['Ann', 'Bob', 'Cy'])).toBe(
      'New Revs from Ann and 2 others'
    );
  });
});

describe('withOwnPending', () => {
  const entry = (name: string, revs = [row(name, `${name}-1`, NOW)]) => ({
    name,
    revs,
    newestAt: revs[revs.length - 1].created,
    followed: false,
    own: false,
  });

  it('leaves the row alone with nothing just posted', () => {
    const entries = [entry('ann')];
    expect(withOwnPending(entries, [])).toBe(entries);
  });

  it('makes your entry from a Rev you just posted', () => {
    const posted = row('me', 'me-new', NOW + 5);
    expect(withOwnPending([entry('ann')], [posted])).toEqual([
      entry('ann'),
      {
        name: 'me',
        revs: [posted],
        newestAt: NOW + 5,
        followed: false,
        own: true,
      },
    ]);
  });

  it('adds a set just posted in its order, though every Rev has the same time', () => {
    const mine = { ...entry('me', [row('me', 'me-1', NOW - 50)]), own: true };
    const [merged] = withOwnPending(
      [mine],
      [
        setRow('me', 'me-s2', NOW, 2),
        setRow('me', 'me-s0', NOW, 0),
        setRow('me', 'me-s1', NOW, 1),
      ]
    );
    expect(merged.revs.map((rev) => rev.identifier)).toEqual([
      'me-1',
      'me-s0',
      'me-s1',
      'me-s2',
    ]);
    expect(merged.newestAt).toBe(NOW);
  });

  it('keeps a set in order as the fetcher finds part of it', () => {
    // The node's times differ from this device's, and from each other.
    const mine = {
      ...entry('me', [setRow('me', 'me-s1', NOW + 40, 1)]),
      own: true,
    };
    const [merged] = withOwnPending(
      [mine],
      [
        setRow('me', 'me-s0', NOW, 0),
        setRow('me', 'me-s1', NOW, 1),
        setRow('me', 'me-s2', NOW, 2),
      ]
    );
    expect(merged.revs.map((rev) => rev.identifier)).toEqual([
      'me-s0',
      'me-s1',
      'me-s2',
    ]);
    // The fetched row wins over the one posted from here.
    expect(merged.revs[1].created).toBe(NOW + 40);
    expect(merged.newestAt).toBe(NOW + 40);
  });

  it('adds it to your entry once, in posting order', () => {
    const mine = { ...entry('me'), own: true };
    const posted = row('me', 'me-new', NOW + 5);
    const [merged] = withOwnPending([mine], [posted, row('me', 'me-1', NOW)]);
    expect(merged.revs.map((rev) => rev.identifier)).toEqual([
      'me-1',
      'me-new',
    ]);
    expect(merged.newestAt).toBe(NOW + 5);
  });

  // Ten Revs posted together, `created` apart in time.
  const tenOf = (batchId: string, created: number): RevRow[] =>
    Array.from({ length: REV_MAX_ACTIVE }, (_, batchIndex) => ({
      name: 'me',
      identifier: `${batchId}-${batchIndex}`,
      created: created + batchIndex,
      batchId,
      batchIndex,
    }));

  it('keeps only your newest 10, in play order, after two sets of 10', () => {
    const first = tenOf('seta', NOW - 60_000);
    const second = tenOf('setb', NOW);
    // The fetcher has the first set; both wait here.
    const mine = { ...entry('me', first), own: true };
    const [merged] = withOwnPending([mine], [...first, ...second]);
    expect(merged.revs.map((rev) => rev.identifier)).toEqual(
      second.map((rev) => rev.identifier)
    );
    expect(merged.newestAt).toBe(NOW + 9);
  });

  it('lets one Rev posted after a set push out the set’s first', () => {
    const set = tenOf('seta', NOW - 60_000);
    const mine = { ...entry('me', set), own: true };
    const [merged] = withOwnPending([mine], [row('me', 'me-new', NOW)]);
    expect(merged.revs.map((rev) => rev.identifier)).toEqual([
      ...set.slice(1).map((rev) => rev.identifier),
      'me-new',
    ]);
  });
});
