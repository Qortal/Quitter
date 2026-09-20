import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchGroupInfo,
  groupAvatarUrl,
  resetGroupMetadataCache,
} from '../../utils/groupMetadata';

describe('groupMetadata', () => {
  beforeEach(() => {
    resetGroupMetadataCache();
    vi.unstubAllGlobals();
  });

  it('builds a group avatar URL', () => {
    expect(groupAvatarUrl('Simon James', 1143)).toBe(
      '/arbitrary/THUMBNAIL/Simon%20James/qortal_group_avatar_1143?async=true'
    );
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
