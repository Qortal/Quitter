import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { Provider, createStore } from 'jotai';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useListReturn: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH' },
  showError: vi.fn(),
  objectToBase64: vi.fn(async (value: unknown) => btoa(JSON.stringify(value))),
}));

const voteOnPoll = vi.fn();
vi.mock('../../utils/pollQdn', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/pollQdn')>();
  return {
    ...actual,
    voteOnPoll: (...args: unknown[]) => voteOnPoll(...args),
  };
});

import { useGlobal, useListReturn } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { usePollVotes } from '../../hooks/usePollVotes';
import { resetQdnMemoryCache } from '../../utils/qdnMemoryCache';
import { writeStoredPollVote } from '../../utils/pollVoteMemory';

function wrapper({ children }: { children: React.ReactNode }) {
  return createElement(Provider, { store: createStore() }, children);
}

describe('usePollVotes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    voteOnPoll.mockResolvedValue('vote-id');
    resetQdnMemoryCache();
    localStorage.clear();
  });

  it('counts votes and applies an optimistic choice immediately', async () => {
    const resources = [
      { name: 'bob', created: 10, data: { optionId: 'opt_1' } },
      { name: 'carol', created: 20, title: 'opt_2' },
    ];
    const mock = makeGlobalMock({ authName: 'alice', listResults: resources });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(resources as any);

    const { result } = renderHook(() => usePollVotes('post-1'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.total).toBe(2);
    expect(result.current.counts).toEqual({ opt_1: 1, opt_2: 1 });
    expect(result.current.votersByOption.opt_1.map((vote) => vote.userName)).toEqual([
      'bob',
    ]);
    expect(result.current.votersByOption.opt_2.map((vote) => vote.userName)).toEqual([
      'carol',
    ]);

    await act(async () => {
      await result.current.vote('opt_2');
    });

    expect(result.current.myOptionId).toBe('opt_2');
    expect(result.current.counts.opt_2).toBe(2);
    expect(voteOnPoll).toHaveBeenCalledWith(
      'post-1',
      'opt_2',
      mock.identifierOperations,
      'alice',
      mock.lists.addNewResources
    );
    expect(mock.lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'DOCUMENT',
        limit: 0,
        mode: 'LATEST',
        includeMetadata: true,
      })
    );
  });

  it('resolves votes from Core metadata and FETCHes missing option ids', async () => {
    const qortalRequest = vi.fn(async () => ({ optionId: 'opt_1' }));
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequest }
    ).qortalRequest = qortalRequest;

    const resources = [
      {
        name: 'bob',
        identifier: 'vote-1',
        metadata: { title: 'opt_2' },
        created: 20,
      },
      { name: 'dave', identifier: 'vote-1', created: 5 },
    ];
    const mock = makeGlobalMock({ authName: 'alice', listResults: resources });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(resources as any);

    const { result } = renderHook(() => usePollVotes('post-2'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.counts).toEqual({ opt_1: 1, opt_2: 1 });
    expect(qortalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FETCH_QDN_RESOURCE',
        name: 'dave',
      })
    );
  });

  it('leaves out votes published after the poll closed and stops new ones', async () => {
    const resources = [
      { name: 'bob', created: 10, data: { optionId: 'opt_1' } },
      { name: 'carol', created: 900, data: { optionId: 'opt_2' } },
    ];
    const mock = makeGlobalMock({ authName: 'alice', listResults: resources });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(resources as any);
    writeStoredPollVote('alice', 'post-closed', 'opt_2');

    const { result } = renderHook(
      () => usePollVotes('post-closed', true, undefined, undefined, 500),
      { wrapper }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.closed).toBe(true);
    expect(result.current.total).toBe(1);
    expect(result.current.counts).toEqual({ opt_1: 1 });
    expect(result.current.myOptionId).toBeNull();

    await act(async () => {
      await result.current.vote('opt_1');
    });
    expect(voteOnPoll).not.toHaveBeenCalled();
    expect(result.current.total).toBe(1);
  });

  it('is loading until votes are fetched, then remembers them', async () => {
    const resources = [{ name: 'bob', created: 10, data: { optionId: 'opt_1' } }];
    const mock = makeGlobalMock({ authName: 'alice', listResults: resources });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(resources as any);

    const first = renderHook(() => usePollVotes('post-cache'), { wrapper });
    expect(first.result.current.isLoading).toBe(true);
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    expect(first.result.current.total).toBe(1);
    first.unmount();

    const second = renderHook(() => usePollVotes('post-cache'), { wrapper });
    expect(second.result.current.isLoading).toBe(false);
    expect(second.result.current.counts).toEqual({ opt_1: 1 });
  });

  it('keeps a saved vote when the search has not indexed it yet', async () => {
    writeStoredPollVote('alice', 'post-saved', 'opt_2');
    const mock = makeGlobalMock({ authName: 'alice', listResults: [] });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue([] as any);

    const { result } = renderHook(() => usePollVotes('post-saved'), { wrapper });

    expect(result.current.myOptionId).toBe('opt_2');
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.myOptionId).toBe('opt_2');
    expect(result.current.counts).toEqual({ opt_2: 1 });
  });

  it('shows metadata votes while the remaining ballots are still loading', async () => {
    let release: (value: { optionId: string }) => void = () => {};
    const pending = new Promise<{ optionId: string }>((resolve) => {
      release = resolve;
    });
    const qortalRequest = vi.fn(() => pending);
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequest }
    ).qortalRequest = qortalRequest;

    const resources = [
      {
        name: 'bob',
        identifier: 'vote-1',
        metadata: JSON.stringify({ title: 'opt_1' }),
        created: 10,
      },
      { name: 'carol', identifier: 'vote-1', created: 20 },
    ];
    const mock = makeGlobalMock({ authName: 'alice', listResults: resources });
    vi.mocked(useGlobal).mockReturnValue(mock as any);
    vi.mocked(useListReturn).mockReturnValue(resources as any);

    const { result } = renderHook(() => usePollVotes('post-slow'), { wrapper });

    await waitFor(() => expect(result.current.counts.opt_1).toBe(1));
    expect(result.current.isLoading).toBe(true);

    release({ optionId: 'opt_2' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.counts).toEqual({ opt_1: 1, opt_2: 1 });
  });
});
