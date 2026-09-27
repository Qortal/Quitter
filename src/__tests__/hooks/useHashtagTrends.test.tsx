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
import { resetHashtagTrendCache } from '../../utils/hashtagTrends';

describe('useHashtagTrends', () => {
  beforeEach(() => {
    resetHashtagTrendCache();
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

  it('runs one scan when two trend widgets mount together', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => [
        { name: 'alice', identifier: 'post-1', metadata: { description: '~#qortal~' } },
      ],
    }));
    vi.stubGlobal('fetch', fetcher);

    renderHook(() => useHashtagTrends());
    renderHook(() => useHashtagTrends());

    await waitFor(() => {
      expect(fetcher.mock.calls.length).toBeGreaterThan(0);
    });
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledTimes(3);
    });
  });
});
