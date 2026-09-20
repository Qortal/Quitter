import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStore, Provider } from 'jotai';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useReplies } from '../../hooks/useReplies';
import { optimisticRepliesAtom } from '../../state/global/optimisticReplies';
import { makeGlobalMock } from '../../test/qappCoreMock';

function renderUseReplies(
  postId: string,
  store = createStore()
) {
  return {
    store,
    ...renderHook(() => useReplies(postId), {
      wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
    }),
  };
}

describe('useReplies', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the reply count and unique commenter list', async () => {
    const replies = [
      { name: 'alice', created: 10 },
      { name: 'bob', created: 20 },
      { name: 'alice', created: 30 },
    ];
    const mock = makeGlobalMock({ listResults: replies });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const { result } = renderUseReplies('post-1');

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(3);
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'alice',
      'bob',
    ]);
  });

  it('includes optimistic replies in the count immediately', async () => {
    const mock = makeGlobalMock({
      listResults: [{ name: 'alice', identifier: 'reply-a', created: 10 }],
    });
    vi.mocked(useGlobal).mockReturnValue(mock as any);

    const store = createStore();
    const { result } = renderUseReplies('post-1', store);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.count).toBe(1);

    act(() => {
      store.set(optimisticRepliesAtom, [
        {
          id: 'opt-1',
          parentId: 'post-1',
          userName: 'carol',
          text: 'Just posted',
          timestamp: 50,
        },
      ]);
    });

    await waitFor(() => expect(result.current.count).toBe(2));
    expect(result.current.users.map((user) => user.userName)).toEqual([
      'carol',
      'alice',
    ]);
  });
});
