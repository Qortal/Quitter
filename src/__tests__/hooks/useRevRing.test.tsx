import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useRevRing } from '../../hooks/useRevRing';
import {
  revSeenAtom,
  revTrayEntriesAtom,
  revViewerAtom,
} from '../../state/global/revs';
import { revsHiddenAtom } from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const annEntry = {
  name: 'ann',
  revs: [{ name: 'ann', identifier: 'a1', created: 1 }],
  newestAt: 1,
  followed: true,
  own: false,
};

function renderRing(name: string, hidden = false) {
  const store = createTestStore([
    [revTrayEntriesAtom, [annEntry]],
    [revSeenAtom, {}],
    [revsHiddenAtom, hidden],
  ]);
  const view = renderHook(() => useRevRing(name), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

describe('useRevRing', () => {
  it('rings an avatar green while their Rev is unwatched, grey once watched', () => {
    const { store, result } = renderRing('ann');
    expect(result.current.ring).toBe('new');
    act(() => store.set(revSeenAtom, { a1: Date.now() }));
    expect(result.current.ring).toBe('seen');
  });

  it('plays only that person’s Revs', () => {
    const { store, result } = renderRing('ann');
    let opened = false;
    act(() => {
      opened = result.current.open();
    });
    expect(opened).toBe(true);
    expect(store.get(revViewerAtom)).toEqual({
      people: [{ name: 'ann', revs: annEntry.revs }],
    });
  });

  it('grows the viewer out of the tapped avatar', () => {
    const { store, result } = renderRing('ann');
    act(() => {
      result.current.open({ x: 40, y: 120 });
    });
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 40, y: 120 });
  });

  it('has no ring, and plays nothing, for someone without Revs', () => {
    const { store, result } = renderRing('bob');
    expect(result.current.ring).toBeUndefined();
    expect(result.current.open()).toBe(false);
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('shows no rings while Revs are hidden', () => {
    const { result } = renderRing('ann', true);
    expect(result.current.ring).toBeUndefined();
    expect(result.current.open()).toBe(false);
  });
});
