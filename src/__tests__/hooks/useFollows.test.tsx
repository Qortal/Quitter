import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSetAtom } from 'jotai';

import { useFollows, useIsFollowingFromList } from '../../hooks/useFollows';
import { followedUsersAtom } from '../../state/global/follows';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const makeUser = (userName: string) => ({
  userName,
  followIdentifier: `follow-${userName}`,
  timestamp: Date.now(),
});

describe('useFollows', () => {
  it('returns empty followedUsers initially', () => {
    const store = createTestStore();
    const { result } = renderHook(() => useFollows(), {
      wrapper: jotaiWrapper(store),
    });
    expect(result.current.followedUsers).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('reflects users seeded into the atom', () => {
    const users = [makeUser('bob'), makeUser('carol')];
    const store = createTestStore([[followedUsersAtom, users]]);

    const { result } = renderHook(() => useFollows(), {
      wrapper: jotaiWrapper(store),
    });

    expect(result.current.followedUsers).toHaveLength(2);
    expect(result.current.followedUsers[0].userName).toBe('bob');
    expect(result.current.followedUsers[1].userName).toBe('carol');
  });

  it('reactively updates when the atom changes', async () => {
    const store = createTestStore();

    const { result: followsResult } = renderHook(() => useFollows(), {
      wrapper: jotaiWrapper(store),
    });
    const { result: setterResult } = renderHook(
      () => useSetAtom(followedUsersAtom),
      { wrapper: jotaiWrapper(store) }
    );

    expect(followsResult.current.followedUsers).toHaveLength(0);

    await act(async () => {
      setterResult.current([makeUser('dave')]);
    });

    expect(followsResult.current.followedUsers).toHaveLength(1);
    expect(followsResult.current.followedUsers[0].userName).toBe('dave');
  });
});

describe('useIsFollowingFromList', () => {
  it('returns false when followedUsers is empty', () => {
    const store = createTestStore();
    const { result } = renderHook(() => useIsFollowingFromList('bob'), {
      wrapper: jotaiWrapper(store),
    });
    expect(result.current).toBe(false);
  });

  it('returns true when target is in the followed list', () => {
    const store = createTestStore([[followedUsersAtom, [makeUser('bob')]]]);
    const { result } = renderHook(() => useIsFollowingFromList('bob'), {
      wrapper: jotaiWrapper(store),
    });
    expect(result.current).toBe(true);
  });

  it('returns false for a user not in the followed list', () => {
    const store = createTestStore([[followedUsersAtom, [makeUser('bob')]]]);
    const { result } = renderHook(() => useIsFollowingFromList('carol'), {
      wrapper: jotaiWrapper(store),
    });
    expect(result.current).toBe(false);
  });

  it('updates reactively when the atom changes', async () => {
    const store = createTestStore();

    const { result: isFollowing } = renderHook(
      () => useIsFollowingFromList('eve'),
      { wrapper: jotaiWrapper(store) }
    );
    const { result: setter } = renderHook(
      () => useSetAtom(followedUsersAtom),
      { wrapper: jotaiWrapper(store) }
    );

    expect(isFollowing.current).toBe(false);

    await act(async () => {
      setter.current([makeUser('eve')]);
    });

    expect(isFollowing.current).toBe(true);
  });
});
