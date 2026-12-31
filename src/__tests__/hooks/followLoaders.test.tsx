import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
}));

import { useGlobal } from 'qapp-core';
import { useFollowsList } from '../../hooks/useFollowsList';
import { useFollowingStorage } from '../../hooks/useFollowingStorage';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

/** Torq at startup: the follow list in memory and the one on the device. */
function startTorq() {
  const global = makeGlobalMock({
    authName: 'Carol',
    listResults: [
      { name: 'Carol', identifier: 'HASHfollowHASHalice', created: 1 },
    ],
  });
  vi.mocked(useGlobal).mockReturnValue(
    global as unknown as ReturnType<typeof useGlobal>
  );
  // The device list then reads who each follow is for, in one batch.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => [] }))
  );
  const { result } = renderHook(
    () => {
      useFollowingStorage();
      return useFollowsList();
    },
    { wrapper: jotaiWrapper(createTestStore()) }
  );
  return { global, result };
}

describe('the follow loaders', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ask the node for the follow list once at startup, for both lists', async () => {
    const { global, result } = startTorq();

    await waitFor(() => expect(result.current.followedUsers).toHaveLength(1));
    // The device list's own read of it comes from the same answer.
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        '/arbitrary/resources/onchain/data',
        expect.anything()
      )
    );
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
  });

  it('ask again, past the shared answer, after a follow or unfollow', async () => {
    const { global, result } = startTorq();
    await waitFor(() => expect(result.current.followedUsers).toHaveLength(1));

    await act(async () => {
      await result.current.refetch();
    });

    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
  });

  it('no longer re-sync every 3 minutes, only at the 30-minute check', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => false,
    });
    const { global, result } = startTorq();
    // vi.waitFor polls with real timers; Testing Library's would be faked.
    await vi.waitFor(() =>
      expect(result.current.followedUsers).toHaveLength(1)
    );
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    const atStart = global.lists.fetchResourcesResultsOnly.mock.calls.length;

    act(() => {
      vi.advanceTimersByTime(3 * 60_000);
    });
    expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(
      atStart
    );

    act(() => {
      vi.advanceTimersByTime(27 * 60_000);
    });
    await vi.waitFor(() =>
      expect(global.lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(
        atStart + 1
      )
    );
  });
});
