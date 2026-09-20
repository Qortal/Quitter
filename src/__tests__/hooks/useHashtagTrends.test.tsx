import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { ENTITY_POST, ENTITY_REPLY, ENTITY_REPOST, ENTITY_ROOT } from '../../constants/qdn';

const buildSearchPrefix = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    identifierOperations: {
      buildSearchPrefix,
    },
  }),
}));

import { useHashtagTrends } from '../../hooks/useHashtagTrends';

describe('useHashtagTrends', () => {
  beforeEach(() => {
    buildSearchPrefix.mockReset();
    buildSearchPrefix.mockImplementation(async (entity: string, parent: string) => {
      return `${entity}-${parent || 'root'}-prefix`;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads hashtag mention counts from posts, replies, and reposts', async () => {
    const fetcher = vi.fn(async (url: string) => {
      const description = String(url).includes('REPLY')
        ? '~#replytag~'
        : String(url).includes('REPOST')
          ? '~#reposttag~'
          : '~#qortal~,~#torq~';
      return {
        ok: true,
        json: async () => [
          { name: 'alice', identifier: `${url}-1`, metadata: { description } },
          { name: 'bob', identifier: `${url}-2`, metadata: { description } },
        ],
      };
    });
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useHashtagTrends());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(buildSearchPrefix).toHaveBeenCalledWith(ENTITY_POST, ENTITY_ROOT);
    expect(buildSearchPrefix).toHaveBeenCalledWith(ENTITY_REPLY, '');
    expect(buildSearchPrefix).toHaveBeenCalledWith(ENTITY_REPOST, '');
    expect(result.current.trends.map((trend) => trend.topic)).toEqual(
      expect.arrayContaining(['#qortal', '#torq', '#replytag', '#reposttag'])
    );
    expect(result.current.error).toBeNull();
  });
});
