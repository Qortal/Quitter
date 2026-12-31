import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchGroupInfo,
  groupAvatarUrl,
  resetGroupMetadataCache,
  waitForGroupAvatar,
} from '../../utils/groupMetadata';

/** Core's answers for the avatar's status, in order. The last one repeats. */
function stubAvatarStatus(statuses: string[]) {
  const statusCalls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/arbitrary/resource/status/')) {
        statusCalls.push(url);
        const status =
          statuses[Math.min(statusCalls.length, statuses.length) - 1];
        return { ok: true, status: 200, json: async () => ({ status }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    })
  );
  return statusCalls;
}

describe('groupMetadata', () => {
  beforeEach(() => {
    resetGroupMetadataCache();
    vi.unstubAllGlobals();
  });

  it('builds a group avatar URL', () => {
    expect(groupAvatarUrl('Simon James', 1143)).toBe(
      '/arbitrary/THUMBNAIL/Simon%20James/qortal_group_avatar_1143?async=true'
    );
    expect(groupAvatarUrl('Simon James', 1143, { async: false })).toBe(
      '/arbitrary/THUMBNAIL/Simon%20James/qortal_group_avatar_1143'
    );
  });

  it('stops waiting for a group avatar that was never published', async () => {
    const statusCalls = stubAvatarStatus(['NOT_PUBLISHED']);

    await expect(waitForGroupAvatar('Alice', 1143)).resolves.toBe(false);
    expect(statusCalls).toEqual([
      '/arbitrary/resource/status/THUMBNAIL/Alice/qortal_group_avatar_1143?build=true',
    ]);
  });

  it('shares one wait while the node downloads a group avatar', async () => {
    vi.useFakeTimers();
    try {
      const statusCalls = stubAvatarStatus(['DOWNLOADING', 'READY']);

      const first = waitForGroupAvatar('Alice', 1143);
      const second = waitForGroupAvatar('Alice', 1143);
      expect(second).toBe(first);

      await vi.advanceTimersByTimeAsync(1000);
      await expect(first).resolves.toBe(true);
      expect(statusCalls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fetches group details and the owner name', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url === '/groups/1143') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            groupId: 1143,
            groupName: 'Qortal Friends',
            description: 'Come say hello',
            owner: 'Qowner',
            isOpen: true,
            memberCount: 12,
          }),
        };
      }
      if (url === '/names/primary/Qowner') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ name: 'Alice' }),
        };
      }
      throw new Error(`Unexpected fetch ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchGroupInfo(1143)).resolves.toEqual({
      groupId: 1143,
      groupName: 'Qortal Friends',
      description: 'Come say hello',
      owner: 'Qowner',
      ownerName: 'Alice',
      isOpen: true,
      memberCount: 12,
    });
  });

  it('returns null for a missing group', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      }))
    );

    await expect(fetchGroupInfo(99)).resolves.toBeNull();
  });
});
