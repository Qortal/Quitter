import { afterEach, describe, expect, it } from 'vitest';
import { createStore } from 'jotai';
import {
  addOwnPendingRevsAtom,
  dropRevAtom,
  revClosingPoint,
  revOriginOf,
  revOwnPendingAtom,
  revSeenAtom,
  revTrayAtom,
  revTrayEntriesAtom,
  type RevTrayEntry,
} from '../../state/global/revs';
import { hiddenUsersAtom } from '../../state/global/settings';
import { ringFor } from '../../utils/revTray';

function placeBubble(name: string, left: number, top: number) {
  const bubble = document.createElement('button');
  bubble.setAttribute('data-rev-bubble', name);
  bubble.getBoundingClientRect = () =>
    ({ left, top, width: 40, height: 40 }) as DOMRect;
  document.body.append(bubble);
  return bubble;
}

describe('Rev viewer origins', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('takes the centre of what was tapped', () => {
    expect(revOriginOf(placeBubble('ann', 10, 20))).toEqual({ x: 30, y: 40 });
    expect(revOriginOf(null)).toBeUndefined();
    expect(revOriginOf(document.createElement('div'))).toBeUndefined();
  });

  it('closes back into the avatar it grew from', () => {
    placeBubble('bob', 100, 10);
    expect(revClosingPoint('ann', 'ann', { x: 5, y: 6 })).toEqual({
      x: 5,
      y: 6,
    });
  });

  it('closes into the bubble of whoever is playing by then', () => {
    placeBubble('ann', 10, 10);
    placeBubble("o'brien", 100, 10);
    expect(revClosingPoint("o'brien", 'ann', { x: 30, y: 30 })).toEqual({
      x: 120,
      y: 30,
    });
  });

  it('slides away when that bubble is off screen or missing', () => {
    placeBubble('bob', 100, -200);
    expect(revClosingPoint('bob', 'ann', { x: 30, y: 30 })).toBeUndefined();
    expect(revClosingPoint('cat', 'ann', { x: 30, y: 30 })).toBeUndefined();
  });
});

describe('Revs you just posted', () => {
  const row = (name: string, identifier: string, created: number) => ({
    name,
    identifier,
    created,
  });

  it('count as yours at once, unwatched, so your ring shows', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    expect(store.get(revTrayAtom).own).toBeNull();
    store.set(addOwnPendingRevsAtom, [row('me', 'me-1', 10)]);
    expect(store.get(revTrayAtom).own).toMatchObject({
      name: 'me',
      unseen: true,
      revs: [row('me', 'me-1', 10)],
    });
  });

  it('count as yours together when shared as a set, in its order', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    const setRow = (identifier: string, batchIndex: number) => ({
      ...row('me', identifier, 10),
      batchId: 'set1',
      batchIndex,
    });
    store.set(addOwnPendingRevsAtom, [row('me', 'me-0', 5)]);
    store.set(addOwnPendingRevsAtom, [
      setRow('me-c', 2),
      setRow('me-a', 0),
      setRow('me-b', 1),
    ]);
    expect(
      store.get(revTrayAtom).own?.revs.map((rev) => rev.identifier)
    ).toEqual(['me-0', 'me-a', 'me-b', 'me-c']);

    // Posting the same Revs again (a retry) replaces them, never doubles them.
    store.set(addOwnPendingRevsAtom, [setRow('me-a', 0), setRow('me-b', 1)]);
    expect(store.get(revOwnPendingAtom).map((rev) => rev.identifier)).toEqual([
      'me-0',
      'me-c',
      'me-a',
      'me-b',
    ]);
    expect(
      store.get(revTrayAtom).own?.revs.map((rev) => rev.identifier)
    ).toEqual(['me-0', 'me-a', 'me-b', 'me-c']);
  });

  it('leave nothing behind when nothing was posted', () => {
    const store = createStore();
    const before = store.get(revOwnPendingAtom);
    store.set(addOwnPendingRevsAtom, []);
    expect(store.get(revOwnPendingAtom)).toBe(before);
  });

  it('leave everywhere at once when deleted', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    store.set(revTrayEntriesAtom, [
      {
        name: 'me',
        revs: [row('me', 'me-0', 5)],
        newestAt: 5,
        followed: false,
        own: true,
      },
      {
        name: 'ann',
        revs: [row('ann', 'ann-1', 6)],
        newestAt: 6,
        followed: true,
        own: false,
      },
    ]);
    store.set(addOwnPendingRevsAtom, [row('me', 'me-1', 10)]);
    store.set(dropRevAtom, 'me-1');
    store.set(dropRevAtom, 'ann-1');
    expect(store.get(revOwnPendingAtom)).toEqual([]);
    expect(store.get(revTrayAtom).own?.revs).toEqual([row('me', 'me-0', 5)]);
    expect(store.get(revTrayAtom).others).toEqual([]);
  });

  it('show only your newest 10 after two sets of 10', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    const set = (batchId: string, created: number) =>
      Array.from({ length: 10 }, (_, batchIndex) => ({
        ...row('me', `${batchId}-${batchIndex}`, created),
        batchId,
        batchIndex,
      }));
    const first = set('seta', 100);
    const second = set('setb', 200);
    store.set(addOwnPendingRevsAtom, first);
    store.set(addOwnPendingRevsAtom, second);
    // The first set is let go here...
    expect(store.get(revOwnPendingAtom)).toEqual(second);
    // ...and doesn't come back while the fetcher still has it.
    store.set(revTrayEntriesAtom, [
      {
        name: 'me',
        revs: first.map((rev, index) => ({
          ...rev,
          created: rev.created + index,
        })),
        newestAt: 109,
        followed: false,
        own: true,
      },
    ]);
    expect(
      store.get(revTrayAtom).own?.revs.map((rev) => rev.identifier)
    ).toEqual(second.map((rev) => rev.identifier));
  });
});

describe('Revs from someone you hide', () => {
  const NOW = 1_800_000_000_000;
  const entry = (name: string, own = false): RevTrayEntry => ({
    name,
    revs: [{ name, identifier: `${name}-1`, created: NOW }],
    newestAt: NOW,
    followed: true,
    own,
  });

  it('leave the top bar and every ring at once, and come back when shown', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    store.set(revTrayEntriesAtom, [
      entry('me', true),
      entry('ann'),
      entry('bob'),
    ]);
    expect(ringFor(store.get(revTrayAtom), 'ann')).toBe('new');

    store.set(hiddenUsersAtom, ['@Ann']);
    const tray = store.get(revTrayAtom);
    expect(tray.others.map((user) => user.name)).toEqual(['bob']);
    expect(ringFor(tray, 'ann')).toBeUndefined();

    store.set(hiddenUsersAtom, []);
    expect(store.get(revTrayAtom).others.map((user) => user.name)).toEqual([
      'ann',
      'bob',
    ]);
  });

  it('never take your own Revs away', () => {
    const store = createStore();
    store.set(revSeenAtom, {});
    store.set(revTrayEntriesAtom, [entry('me', true)]);
    store.set(addOwnPendingRevsAtom, [
      { name: 'me', identifier: 'me-2', created: NOW + 1 },
    ]);
    store.set(hiddenUsersAtom, ['me']);
    expect(
      store.get(revTrayAtom).own?.revs.map((rev) => rev.identifier)
    ).toEqual(['me-1', 'me-2']);
  });
});
