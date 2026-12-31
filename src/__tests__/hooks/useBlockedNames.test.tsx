import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

import { useBlockedNames } from '../../hooks/useBlockedNames';
import {
  blockedNamesAtom,
  isLoadingBlockedNamesAtom,
  blockedNamesErrorAtom,
  hasFetchedBlockedNamesAtom,
} from '../../state/global/blockedNames';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

// qortalRequest is a global injected at runtime; stub it
const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

describe('useBlockedNames', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the current blockedNames atom value (empty by default)', () => {
    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    expect(result.current.blockedNames).toEqual(new Set());
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.hasFetched).toBe(false);
  });

  it('returns blockedNames seeded into the atom', () => {
    const seeded = new Set(['spammer', 'troll']);
    const store = createTestStore([[blockedNamesAtom, seeded]]);

    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    expect(result.current.blockedNames).toEqual(seeded);
  });

  it('keeps refetch the same between renders', () => {
    const store = createTestStore();
    const { result, rerender } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });
    const first = result.current.refetch;

    rerender();

    expect(result.current.refetch).toBe(first);
  });

  it('refetch populates blockedNames from qortalRequest response', async () => {
    qortalRequestMock.mockResolvedValueOnce(['spammer', 'bot']);

    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.blockedNames).toEqual(new Set(['spammer', 'bot']));
    expect(result.current.hasFetched).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('refetch sets an empty set when qortalRequest returns a non-array', async () => {
    qortalRequestMock.mockResolvedValueOnce(null);

    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.blockedNames).toEqual(new Set());
  });

  it('refetch sets error and empty set on qortalRequest failure', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('QDN unavailable'));

    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.error).toBe('QDN unavailable');
    expect(result.current.blockedNames).toEqual(new Set());
    expect(result.current.hasFetched).toBe(false);
  });

  it('keeps the list from the last launch when the refresh fails', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('QDN unavailable'));

    const store = createTestStore([[blockedNamesAtom, new Set(['spammer'])]]);
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.blockedNames).toEqual(new Set(['spammer']));
    expect(result.current.hasFetched).toBe(false);
  });

  it('keeps the list it fetched for the next launch', async () => {
    qortalRequestMock.mockResolvedValueOnce(['spammer']);

    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(JSON.parse(localStorage.getItem('torq-blocked-names')!)).toEqual([
      'spammer',
    ]);
  });

  it('sets isLoading to false after refetch completes', async () => {
    qortalRequestMock.mockResolvedValueOnce([]);

    const store = createTestStore();
    const { result } = renderHook(() => useBlockedNames(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.isLoading).toBe(false);
  });
});
