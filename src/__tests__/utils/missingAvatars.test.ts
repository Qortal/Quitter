import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  MISSING_AVATAR_TTL_MS,
  confirmAvatarMissing,
  findPublishedAvatars,
  forgetMissingAvatar,
  isAvatarMissing,
  markAvatarMissing,
  resetMissingAvatars,
  useAvatarMissing,
} from '../../utils/missingAvatars';

const STORAGE_KEY = 'torq-missing-avatars';

/** A node whose avatar search knows these names. */
function nodeWithAvatars(...published: string[]) {
  const fetchMock = vi.fn(async (url: string) => {
    const asked = new URL(url, 'http://node').searchParams.getAll('name');
    return {
      ok: true,
      json: async () =>
        asked
          .filter((name) =>
            published.some((p) => p.toLowerCase() === name.toLowerCase())
          )
          .map((name) => ({ name, identifier: 'qortal_avatar' })),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function askedNames(fetchMock: ReturnType<typeof vi.fn>, call = 0) {
  return new URL(String(fetchMock.mock.calls[call][0]), 'http://node')
    .searchParams;
}

describe('missingAvatars', () => {
  beforeEach(() => {
    resetMissingAvatars();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('remembers a missing avatar for a day, whatever the case of the name', () => {
    vi.useFakeTimers();
    markAvatarMissing('Bob');
    expect(isAvatarMissing('bob')).toBe(true);
    expect(isAvatarMissing('BOB')).toBe(true);
    expect(
      JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    ).toHaveProperty('bob');

    vi.advanceTimersByTime(MISSING_AVATAR_TTL_MS + 1);
    expect(isAvatarMissing('Bob')).toBe(false);
  });

  it('ignores the User placeholder and empty names', () => {
    markAvatarMissing('User');
    markAvatarMissing('  ');
    expect(isAvatarMissing('User')).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('forgets a name on request', () => {
    markAvatarMissing('bob');
    forgetMissingAvatar('Bob');
    expect(isAvatarMissing('bob')).toBe(false);
  });

  it('reads the list this device kept, without the expired names', async () => {
    const now = Date.now();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ bob: now + 60_000, old: now - 1, junk: 'x' })
    );
    vi.resetModules();
    const fresh = await import('../../utils/missingAvatars');
    expect(fresh.isAvatarMissing('Bob')).toBe(true);
    expect(fresh.isAvatarMissing('old')).toBe(false);
    expect(fresh.isAvatarMissing('junk')).toBe(false);
    fresh.resetMissingAvatars();
  });

  it('asks the node about 40 names per search and remembers the ones left out', async () => {
    const fetchMock = nodeWithAvatars('alice', 'Name7');
    const names = [
      'alice',
      ...Array.from({ length: 44 }, (_, i) => `name${i}`),
    ];

    const published = await findPublishedAvatars(names);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = askedNames(fetchMock);
    expect(first.get('service')).toBe('THUMBNAIL');
    expect(first.get('identifier')).toBe('qortal_avatar');
    expect(first.get('exactmatchnames')).toBe('true');
    expect(first.get('mode')).toBe('ALL');
    expect(first.getAll('name')).toHaveLength(40);
    expect(askedNames(fetchMock, 1).getAll('name')).toHaveLength(5);

    expect([...published].sort()).toEqual(['alice', 'name7']);
    expect(isAvatarMissing('alice')).toBe(false);
    expect(isAvatarMissing('name7')).toBe(false);
    expect(isAvatarMissing('name8')).toBe(true);
  });

  it('remembers nothing when the node cannot be asked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => [] }))
    );
    await expect(findPublishedAvatars(['bob'])).rejects.toThrow();
    expect(isAvatarMissing('bob')).toBe(false);
  });

  it('checks avatars that fail together in one search', async () => {
    vi.useFakeTimers();
    const fetchMock = nodeWithAvatars('alice');

    const answers = Promise.all([
      confirmAvatarMissing('alice'),
      confirmAvatarMissing('bob'),
      confirmAvatarMissing('bob'),
      confirmAvatarMissing('carol'),
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120);

    expect(await answers).toEqual([false, true, true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(askedNames(fetchMock).getAll('name')).toEqual([
      'alice',
      'bob',
      'carol',
    ]);

    // Known now: no second search.
    expect(await confirmAvatarMissing('bob')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not call an avatar missing when the search fails', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      })
    );
    const answer = confirmAvatarMissing('bob');
    await vi.advanceTimersByTimeAsync(120);
    expect(await answer).toBe(false);
    expect(isAvatarMissing('bob')).toBe(false);
  });

  it('tells avatars on screen as soon as a name turns out to be missing', () => {
    const { result } = renderHook(() => useAvatarMissing('bob'));
    expect(result.current).toBe(false);
    act(() => markAvatarMissing('bob'));
    expect(result.current).toBe(true);
    act(() => forgetMissingAvatar('bob'));
    expect(result.current).toBe(false);
  });

  it('keeps at most 2000 names, dropping the oldest', async () => {
    nodeWithAvatars();
    await findPublishedAvatars(
      Array.from({ length: 2001 }, (_, i) => `name${i}`)
    );
    expect(isAvatarMissing('name0')).toBe(false);
    expect(isAvatarMissing('name1')).toBe(true);
    expect(isAvatarMissing('name2000')).toBe(true);
    expect(
      Object.keys(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'))
    ).toHaveLength(2000);
  });
});
