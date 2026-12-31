import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useIsFollowing } from '../../hooks/useIsFollowing';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

const qdn = vi.hoisted(() => {
  const EMPTY: unknown[] = [];
  const lists = new Map<string, unknown[]>();
  const listeners = new Set<() => void>();
  const global = {
    auth: { name: 'bob' },
    identifierOperations: {
      hashString: vi.fn(async (value: string) => `#${value}` as string | null),
    },
    lists: {
      fetchResourcesResultsOnly: vi.fn(),
      addList: (name: string, items: unknown[]) => {
        lists.set(name, items);
        listeners.forEach((listener) => listener());
      },
    },
  };
  return { EMPTY, lists, listeners, global };
});

vi.mock('qapp-core', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    EnumCollisionStrength: { HIGH: 2 },
    useGlobal: () => qdn.global,
    useListReturn: (name: string | null) =>
      useSyncExternalStore(
        (listener) => {
          qdn.listeners.add(listener);
          return () => {
            qdn.listeners.delete(listener);
          };
        },
        () => (name && qdn.lists.get(name)) || qdn.EMPTY
      ),
  };
});

const fetchFollows = qdn.global.lists.fetchResourcesResultsOnly;
const aliceFollow = { name: 'bob', identifier: '#follow#alice' };

afterEach(() => {
  fetchFollows.mockReset();
  qdn.global.identifierOperations.hashString.mockClear();
  qdn.lists.clear();
  clearErrorLog();
});

describe('useIsFollowing', () => {
  it("says the check failed, rather than that you don't follow them", async () => {
    fetchFollows.mockRejectedValueOnce(new Error('node down'));
    const { result } = renderHook(() => useIsFollowing('alice'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.failed).toBe(true);
    expect(result.current.isFollowing).toBe(false);
    expect(getErrorLog()).toEqual([
      expect.objectContaining({ source: 'Follow check', message: 'node down' }),
    ]);
  });

  it('checks again on Retry', async () => {
    fetchFollows
      .mockRejectedValueOnce(new Error('node down'))
      .mockResolvedValueOnce([aliceFollow]);
    const { result } = renderHook(() => useIsFollowing('alice'));
    await waitFor(() => expect(result.current.failed).toBe(true));

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.isFollowing).toBe(true));
    expect(result.current.failed).toBe(false);
    expect(result.current.isLoading).toBe(false);
    expect(fetchFollows).toHaveBeenCalledTimes(2);
  });

  it("fails when the follow name can't be made", async () => {
    qdn.global.identifierOperations.hashString.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useIsFollowing('alice'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.failed).toBe(true);
    expect(fetchFollows).not.toHaveBeenCalled();
  });

  it("doesn't let a late failure for the last profile mark this one", async () => {
    let failFirst: (error: Error) => void = () => {};
    fetchFollows
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            failFirst = reject;
          })
      )
      .mockResolvedValueOnce([]);
    const { result, rerender } = renderHook(
      ({ name }) => useIsFollowing(name),
      { initialProps: { name: 'alice' } }
    );
    await waitFor(() => expect(fetchFollows).toHaveBeenCalledTimes(1));

    rerender({ name: 'carol' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => failFirst(new Error('node down')));

    expect(result.current.failed).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });
});
