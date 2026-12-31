import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import type { ReactNode } from 'react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useListReturn: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal, useListReturn } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { useAtomEntries, useAtomEntry } from '../../hooks/useAtomEntry';
import { useHasLiked } from '../../hooks/useHasLiked';
import {
  bumpLikeBurst,
  likeBurstAtom,
  optimisticLikesAtom,
  setOptimisticLike,
} from '../../state/global/likes';
import {
  revPendingOwnerAtom,
  revPendingStoreAtom,
} from '../../state/global/revPending';
import { publishedPollChoicesAtom } from '../../state/global/polls';
import {
  PollChoicePost,
  usePollChoiceLabel,
} from '../../components/PollChoiceMark';
import {
  optimisticEditKey,
  optimisticEditsAtom,
  saveOptimisticEdit,
} from '../../utils/optimisticEdit';

type Store = ReturnType<typeof createStore>;

const renders: Record<string, number> = {};

function LikeCard({ id }: { id: string }) {
  const { hasLiked } = useHasLiked(id, false);
  renders[id] = (renders[id] ?? 0) + 1;
  return <span data-testid={id}>{hasLiked ? 'liked' : 'not liked'}</span>;
}

function renderCards(store: Store, ids: string[]) {
  return render(
    <Provider store={store}>
      {ids.map((id) => (
        <LikeCard key={id} id={id} />
      ))}
    </Provider>
  );
}

const counts = (ids: string[]) => ids.map((id) => renders[id]);

describe('per-post entries', () => {
  beforeEach(() => {
    for (const id of Object.keys(renders)) delete renders[id];
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice', listResults: [] }) as any
    );
    vi.mocked(useListReturn).mockReturnValue([] as any);
  });

  it('re-renders only the liked card, not every card in the feed', async () => {
    const store = createStore();
    const ids = Array.from({ length: 20 }, (_, index) => `post-${index}`);
    const view = renderCards(store, ids);
    await act(async () => {});
    const before = counts(ids);

    act(() => {
      store.set(optimisticLikesAtom, (current) =>
        setOptimisticLike(current, {
          postId: 'post-7',
          userName: 'alice',
          liked: true,
          pending: true,
        })
      );
    });

    expect(view.getByTestId('post-7').textContent).toBe('liked');
    const after = counts(ids);
    expect(after[7]).toBeGreaterThan(before[7]);
    expect(
      after.filter((count, index) => count !== before[index])
    ).toHaveLength(1);
  });

  it('keeps a Rev card still while its pending like is rebuilt for another post', async () => {
    const store = createStore();
    store.set(revPendingOwnerAtom, 'alice');
    store.set(revPendingStoreAtom, {
      alice: {
        likes: {
          'rev-1': {
            revIdentifier: 'rev-1',
            revName: 'bob',
            liked: true,
            at: 1,
          },
        },
        reactions: [],
      },
    });
    const view = renderCards(store, ['rev-1', 'post-1']);
    await act(async () => {});
    expect(view.getByTestId('rev-1').textContent).toBe('liked');
    const revRenders = renders['rev-1'];

    act(() => {
      store.set(optimisticLikesAtom, (current) =>
        setOptimisticLike(current, {
          postId: 'post-1',
          userName: 'alice',
          liked: true,
        })
      );
    });

    expect(view.getByTestId('post-1').textContent).toBe('liked');
    expect(renders['rev-1']).toBe(revRenders);
  });

  it('reads one entry, and stays put when another changes', () => {
    const store = createStore();
    let seen = 0;
    const { result } = renderHook(
      () => {
        seen += 1;
        return useAtomEntry(likeBurstAtom, 'a') ?? 0;
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Provider store={store}>{children}</Provider>
        ),
      }
    );
    expect(result.current).toBe(0);
    const start = seen;

    act(() =>
      store.set(likeBurstAtom, (current) => bumpLikeBurst(current, 'b'))
    );
    expect(seen).toBe(start);

    act(() =>
      store.set(likeBurstAtom, (current) => bumpLikeBurst(current, 'a'))
    );
    expect(result.current).toBe(1);
  });

  it('picks only the edits asked for, and keeps them while others change', () => {
    const store = createStore();
    const mine = optimisticEditKey('alice', 'post-1');
    const { result } = renderHook(
      () => useAtomEntries(optimisticEditsAtom, [mine, null, '']),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Provider store={store}>{children}</Provider>
        ),
      }
    );
    expect(result.current).toEqual({});

    act(() =>
      store.set(optimisticEditsAtom, (edits) =>
        saveOptimisticEdit(edits, 'alice', 'post-1', { text: 'edited' })
      )
    );
    const picked = result.current;
    expect(Object.keys(picked)).toEqual([mine]);
    expect(picked[mine].data).toEqual({ text: 'edited' });

    act(() =>
      store.set(optimisticEditsAtom, (edits) =>
        saveOptimisticEdit(edits, 'bob', 'post-2', { text: 'other' })
      )
    );
    expect(result.current).toBe(picked);
  });

  it('updates a reply’s poll mark only when its own label changes', () => {
    const store = createStore();
    let seen = 0;
    function Reply() {
      seen += 1;
      return (
        <span data-testid="label">{usePollChoiceLabel('Carol') ?? '-'}</span>
      );
    }
    const view = render(
      <Provider store={store}>
        <PollChoicePost postId="poll-a">
          <Reply />
        </PollChoicePost>
      </Provider>
    );
    expect(view.getByTestId('label').textContent).toBe('-');
    const start = seen;

    act(() =>
      store.set(publishedPollChoicesAtom, (current) => ({
        ...current,
        'poll-b': { carol: 'Tea' },
      }))
    );
    expect(seen).toBe(start);

    act(() =>
      store.set(publishedPollChoicesAtom, (current) => ({
        ...current,
        'poll-a': { carol: 'Coffee' },
      }))
    );
    expect(view.getByTestId('label').textContent).toBe('Coffee');
  });
});
