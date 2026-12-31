import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

vi.mock('../../utils/qdnResourceSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/qdnResourceSearch')>()),
  searchQdnResources: vi.fn(async () => []),
}));

vi.mock('../../utils/revReplies', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revReplies')>()),
  revReplyPrefix: vi.fn(async () => 'reply-prefix'),
  fetchRevReplies: vi.fn(async () => []),
  publishRevReply: vi.fn(),
}));

import { useGlobal } from 'qapp-core';
import {
  rememberSentRevReply,
  resetRevReplyCache,
  useRevReplies,
  useWaitingRevReplies,
} from '../../hooks/useRevReplies';
import {
  addRevReactionAtom,
  revPendingOwnerAtom,
  revPendingStoreAtom,
} from '../../state/global/revPending';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import {
  fetchRevReplies,
  publishRevReply,
  type RevReply,
} from '../../utils/revReplies';

const rev = { name: 'ann', identifier: 'rev-1' };

function sentReply(id: string): RevReply {
  return {
    name: 'viewer',
    identifier: id,
    revName: 'ann',
    revIdentifier: 'rev-1',
    text: '🔥',
    createdAt: 10,
  };
}

describe('useRevReplies', () => {
  beforeEach(() => {
    resetRevReplyCache();
    localStorage.clear();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
  });

  it('takes in replies saved with a batch of reactions', async () => {
    const store = createTestStore();
    const { result } = renderHook(() => useRevReplies(rev, true), {
      wrapper: jotaiWrapper(store),
    });
    await waitFor(() => expect(result.current.replies).toEqual([]));
    expect(result.current.count).toBe(0);

    act(() => rememberSentRevReply(sentReply('reply-a')));
    await waitFor(() => expect(result.current.count).toBe(1));
    expect(result.current.replies?.map((reply) => reply.identifier)).toEqual([
      'reply-a',
    ]);

    // The same reply again changes nothing.
    act(() => rememberSentRevReply(sentReply('reply-a')));
    expect(result.current.replies).toHaveLength(1);
  });

  it('loads the others once a reply is sent after they failed', async () => {
    vi.mocked(fetchRevReplies).mockRejectedValueOnce(new Error('Offline'));
    const { result } = renderHook(() => useRevReplies(rev, true), {
      wrapper: jotaiWrapper(createTestStore()),
    });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.replies).toBeNull();

    const theirs = { ...sentReply('theirs'), name: 'cat', text: 'First!' };
    vi.mocked(fetchRevReplies).mockResolvedValueOnce([theirs]);
    vi.mocked(publishRevReply).mockResolvedValueOnce(sentReply('mine'));
    await act(async () => {
      await result.current.send('🔥');
    });
    await waitFor(() =>
      expect(result.current.replies?.map((reply) => reply.identifier)).toEqual([
        'theirs',
        'mine',
      ])
    );
    expect(result.current.failed).toBe(false);
  });

  it('still says the replies failed when a reply sent meanwhile fails', async () => {
    vi.mocked(fetchRevReplies).mockRejectedValueOnce(new Error('Offline'));
    const { result } = renderHook(() => useRevReplies(rev, true), {
      wrapper: jotaiWrapper(createTestStore()),
    });
    await waitFor(() => expect(result.current.failed).toBe(true));

    vi.mocked(publishRevReply).mockRejectedValueOnce(new Error('Declined'));
    await act(async () => {
      await expect(result.current.send('Hi')).rejects.toThrow('Declined');
    });
    expect(result.current.replies).toBeNull();
    expect(result.current.failed).toBe(true);
  });

  it('loads the next Rev’s replies when the last one’s were still on their way', async () => {
    let arrive: (replies: RevReply[]) => void = () => undefined;
    vi.mocked(fetchRevReplies).mockImplementationOnce(
      () => new Promise<RevReply[]>((resolve) => (arrive = resolve))
    );
    const { result, rerender } = renderHook(
      ({ key, load }: { key: typeof rev; load: boolean }) =>
        useRevReplies(key, load),
      {
        wrapper: jotaiWrapper(createTestStore()),
        initialProps: { key: rev, load: true },
      }
    );
    await waitFor(() => expect(result.current.loading).toBe(true));

    // The sheet is put away and the next Rev comes up before they arrive.
    const next = { name: 'ann', identifier: 'rev-2' };
    rerender({ key: rev, load: false });
    rerender({ key: next, load: false });
    await act(async () => arrive([sentReply('late')]));

    vi.mocked(fetchRevReplies).mockResolvedValueOnce([
      { ...sentReply('theirs'), revIdentifier: 'rev-2' },
    ]);
    rerender({ key: next, load: true });
    await waitFor(() =>
      expect(result.current.replies?.map((reply) => reply.identifier)).toEqual([
        'theirs',
      ])
    );
    expect(result.current.loading).toBe(false);
    expect(fetchRevReplies).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      next,
      expect.anything()
    );
  });

  it('shows your reactions waiting for approval as replies', () => {
    const store = createTestStore([
      [revPendingStoreAtom, {}],
      [revPendingOwnerAtom, 'viewer'],
    ]);
    store.set(addRevReactionAtom, {
      rev: { identifier: 'rev-1', name: 'ann' },
      emoji: '😍',
    });
    store.set(addRevReactionAtom, {
      rev: { identifier: 'rev-2', name: 'bob' },
      emoji: '🔥',
    });
    const { result } = renderHook(
      () => useWaitingRevReplies('rev-1', 'viewer'),
      { wrapper: jotaiWrapper(store) }
    );
    expect(result.current).toEqual([
      expect.objectContaining({
        name: 'viewer',
        revName: 'ann',
        revIdentifier: 'rev-1',
        text: '😍',
        pending: true,
        waiting: expect.any(String),
      }),
    ]);
  });
});
