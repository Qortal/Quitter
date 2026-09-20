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
import { POLL_VOTE_SEARCH_LIMIT } from '../../constants/polls';
import { usePollVotes } from '../../hooks/usePollVotes';

function wrapper({ children }: { children: React.ReactNode }) {
  return createElement(Provider, { store: createStore() }, children);
}

describe('usePollVotes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    voteOnPoll.mockResolvedValue('vote-id');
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
        includemetadata: true,
        prefix: false,
        limit: POLL_VOTE_SEARCH_LIMIT,
      })
    );
  });

  it('resolves votes from Core metadata and FETCHes missing option ids', async () => {
    const qortalRequest = vi.fn(async () => ({ optionId: 'opt_1' }));
    (
      global as unknown as { qortalRequest: typeof qortalRequest }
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
});
