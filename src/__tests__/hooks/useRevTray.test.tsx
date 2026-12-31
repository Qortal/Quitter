import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const followedNames = vi.fn(async () => ['friend']);
vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => followedNames,
}));

vi.mock('../../utils/revQdn', () => ({
  searchRevRows: vi.fn(),
}));

vi.mock('../../utils/revReadiness', () => ({
  cancelAllRevDownloads: vi.fn(),
  prepareRev: vi.fn(),
  revGaveUp: vi.fn(() => false),
}));

import { useGlobal } from 'qapp-core';
import { useRevTray } from '../../hooks/useRevTray';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  revAnnouncementsAtom,
  revTrayEntriesAtom,
} from '../../state/global/revs';
import { hiddenUsersAtom, revsHiddenAtom } from '../../state/global/settings';
import { searchRevRows, type RevRow } from '../../utils/revQdn';
import {
  cancelAllRevDownloads,
  prepareRev,
  type ReadyRev,
} from '../../utils/revReadiness';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('useRevTray', () => {
  let now: number;
  let rows: RevRow[];

  beforeEach(() => {
    now = Date.now();
    rows = [
      { name: 'friend', identifier: 'f1', created: now - 2000 },
      { name: 'friend', identifier: 'f2', created: now - 1000 },
      { name: 'stranger', identifier: 's1', created: now - 3000 },
    ];
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'me' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    vi.mocked(searchRevRows).mockImplementation(
      async (_lists, _ops, options) => (options?.name === 'me' ? [] : rows)
    );
  });

  afterEach(() => {
    vi.mocked(prepareRev).mockReset();
    vi.mocked(cancelAllRevDownloads).mockClear();
  });

  function renderTray(hidden = false) {
    const store = createTestStore([
      [revsHiddenAtom, hidden],
      [hiddenUsersAtom, []],
    ]);
    const view = renderHook(() => useRevTray(), {
      wrapper: jotaiWrapper(store),
    });
    return { store, ...view };
  }

  it('looks for Revs once the first page of posts is in', async () => {
    resetStartupSettled();
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({ row, document: {} } as ReadyRev)
    );
    const { store, unmount } = renderTray();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(searchRevRows).not.toHaveBeenCalled();
    expect(prepareRev).not.toHaveBeenCalled();

    act(() => markStartupSettled());
    await waitFor(() =>
      expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual(
        expect.arrayContaining(['friend', 'stranger'])
      )
    );
    unmount();
  });

  it('adds a person only once every one of their Revs is fetched', async () => {
    const lateRev = deferred<ReadyRev | null>();
    vi.mocked(prepareRev).mockImplementation((row) =>
      row.identifier === 'f2'
        ? lateRev.promise
        : Promise.resolve({ row, document: {} } as ReadyRev)
    );

    const { store, unmount } = renderTray();

    await waitFor(() =>
      expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual([
        'stranger',
      ])
    );

    await act(async () => {
      lateRev.resolve({ row: rows[1], document: {} } as ReadyRev);
    });

    await waitFor(() => {
      const friend = store
        .get(revTrayEntriesAtom)
        .find((entry) => entry.name === 'friend');
      expect(friend?.revs.map((rev) => rev.identifier)).toEqual(['f1', 'f2']);
      expect(friend?.followed).toBe(true);
    });
    unmount();
  });

  it('orders by the rows this search found, not ones cached from a link', async () => {
    const place = (batchIndex: number) => ({ batchId: 'set1', batchIndex });
    rows = [
      { name: 'friend', identifier: 'b0', created: now - 3000, ...place(0) },
      { name: 'friend', identifier: 'b1', created: now - 2000, ...place(1) },
      { name: 'friend', identifier: 'b2', created: now - 1000, ...place(2) },
    ];
    // b1 was opened from a notification first: its cached row has no time
    // and no place in the set.
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({
        row:
          row.identifier === 'b1'
            ? { name: 'friend', identifier: 'b1', created: 0 }
            : row,
        document: {},
      } as ReadyRev)
    );

    const { store, unmount } = renderTray();

    await waitFor(() => {
      const friend = store
        .get(revTrayEntriesAtom)
        .find((entry) => entry.name === 'friend');
      expect(friend?.revs.map((rev) => rev.identifier)).toEqual([
        'b0',
        'b1',
        'b2',
      ]);
      expect(friend?.revs.every((rev) => rev.created > 0)).toBe(true);
    });
    unmount();
  });

  it('plays a set in the order it was posted, whatever times the node gave it', async () => {
    const place = (batchIndex: number) => ({ batchId: 'set1', batchIndex });
    rows = [
      { name: 'friend', identifier: 'b2', created: now - 3000, ...place(2) },
      { name: 'friend', identifier: 'b0', created: now - 1000, ...place(0) },
      { name: 'friend', identifier: 'b1', created: now - 2000, ...place(1) },
      { name: 'friend', identifier: 'f0', created: now - 9000 },
    ];
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({ row, document: {} } as ReadyRev)
    );

    const { store, unmount } = renderTray();

    await waitFor(() => {
      const friend = store
        .get(revTrayEntriesAtom)
        .find((entry) => entry.name === 'friend');
      expect(friend?.revs.map((rev) => rev.identifier)).toEqual([
        'f0',
        'b0',
        'b1',
        'b2',
      ]);
      // People are still ordered by their latest Rev's time.
      expect(friend?.newestAt).toBe(now - 1000);
    });
    unmount();
  });

  it('announces new Revs from people you follow, not from others', async () => {
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({ row, document: {} } as ReadyRev)
    );

    const { store, unmount } = renderTray();

    await waitFor(() =>
      expect(store.get(revAnnouncementsAtom)).toEqual([
        { name: 'friend', identifier: 'f1' },
        { name: 'friend', identifier: 'f2' },
      ])
    );
    unmount();
  });

  it('does not look for Revs while they are hidden', async () => {
    const { store, unmount } = renderTray(true);
    await act(async () => {});
    expect(searchRevRows).not.toHaveBeenCalled();
    expect(store.get(revTrayEntriesAtom)).toEqual([]);
    unmount();
  });

  it('searches your own Revs, everyone’s, and the people you follow', async () => {
    vi.mocked(prepareRev).mockResolvedValue(null);
    const { unmount } = renderTray();
    await waitFor(() => expect(searchRevRows).toHaveBeenCalledTimes(3));
    const calls = vi.mocked(searchRevRows).mock.calls.map((call) => call[2]);
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'me', fresh: true }),
        expect.objectContaining({ names: ['friend'], fresh: true }),
      ])
    );
    unmount();
  });

  it('starts empty for another account, not with the last one’s Revs', async () => {
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({ row, document: {} } as ReadyRev)
    );
    const { store, rerender, unmount } = renderTray();
    await waitFor(() =>
      expect(store.get(revTrayEntriesAtom).length).toBeGreaterThan(0)
    );

    // The next account's first check hasn't come back yet.
    vi.mocked(searchRevRows).mockImplementation(() => new Promise(() => {}));
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'other' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    rerender();
    await waitFor(() => expect(store.get(revTrayEntriesAtom)).toEqual([]));
    expect(store.get(revAnnouncementsAtom)).toEqual([]);
    unmount();
  });

  it('takes someone out of the top bar as soon as they are hidden', async () => {
    vi.mocked(prepareRev).mockImplementation((row) =>
      Promise.resolve({ row, document: {} } as ReadyRev)
    );
    const { store, unmount } = renderTray();
    await waitFor(() =>
      expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual(
        expect.arrayContaining(['friend', 'stranger'])
      )
    );
    const searches = vi.mocked(searchRevRows).mock.calls.length;

    act(() => store.set(hiddenUsersAtom, ['Stranger']));

    // At once, without waiting for the next check.
    expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual([
      'friend',
    ]);
    expect(searchRevRows).toHaveBeenCalledTimes(searches);
    unmount();
  });

  it('leaves out someone hidden while their Revs came down', async () => {
    const friendRevs = deferred<ReadyRev | null>();
    vi.mocked(prepareRev).mockImplementation((row) =>
      row.name === 'friend'
        ? friendRevs.promise
        : Promise.resolve({ row, document: {} } as ReadyRev)
    );
    const { store, unmount } = renderTray();
    await waitFor(() =>
      expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual([
        'stranger',
      ])
    );

    act(() => store.set(hiddenUsersAtom, ['friend']));
    await act(async () => {
      friendRevs.resolve({ row: rows[0], document: {} } as ReadyRev);
    });

    expect(store.get(revTrayEntriesAtom).map((entry) => entry.name)).toEqual([
      'stranger',
    ]);
    expect(store.get(revAnnouncementsAtom)).toEqual([]);
    unmount();
  });

  it('calls off its downloads when Revs are turned off', async () => {
    vi.mocked(prepareRev).mockResolvedValue(null);
    const { store, unmount } = renderTray();
    await waitFor(() => expect(searchRevRows).toHaveBeenCalled());
    expect(cancelAllRevDownloads).not.toHaveBeenCalled();

    act(() => store.set(revsHiddenAtom, true));

    expect(cancelAllRevDownloads).toHaveBeenCalledTimes(1);
    unmount();
    // Already called off: nothing was running.
    expect(cancelAllRevDownloads).toHaveBeenCalledTimes(1);
  });

  it('calls off the last account’s downloads when another takes over', async () => {
    vi.mocked(prepareRev).mockResolvedValue(null);
    const { rerender, unmount } = renderTray();
    await waitFor(() => expect(searchRevRows).toHaveBeenCalled());

    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'other' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    rerender();

    expect(cancelAllRevDownloads).toHaveBeenCalledTimes(1);
    unmount();
  });
});
