import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPOST,
  ENTITY_REV,
  ENTITY_ROOT,
} from '../../constants/qdn';

const buildSearchPrefix = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    identifierOperations: {
      buildSearchPrefix,
    },
  }),
}));

import { useHashtagTrends } from '../../hooks/useHashtagTrends';
import {
  HASHTAG_TREND_CACHE_MS,
  HASHTAG_TRENDS_STORAGE_KEY,
  resetHashtagTrendCache,
} from '../../utils/hashtagTrends';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

function storeTrends(at: number, topics: string[]) {
  localStorage.setItem(
    HASHTAG_TRENDS_STORAGE_KEY,
    JSON.stringify({
      trends: topics.map((topic, index) => ({ topic, posts: 10 - index })),
      at,
    })
  );
}

function taggedPosts(description: string) {
  return vi.fn(async () => ({
    ok: true,
    json: async () => [
      { name: 'alice', identifier: 'post-1', metadata: { description } },
      { name: 'bob', identifier: 'post-2', metadata: { description } },
    ],
  }));
}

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

  it('loads hashtag mention counts from posts, replies, reposts, and Revs', async () => {
    const fetcher = vi.fn(async (url: string) => {
      const description = String(url).includes('REPLY')
        ? '~#replytag~'
        : String(url).includes('REPOST')
          ? '~#reposttag~'
          : String(url).includes('REV')
            ? 'rv1;i;6000,~#revtag~'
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
    expect(buildSearchPrefix).toHaveBeenCalledWith(ENTITY_REV, ENTITY_ROOT);
    // Revs' tags follow their own fields, so that search isn't anchored.
    const revUrl = fetcher.mock.calls
      .map(([url]) => String(url))
      .find((url) => url.includes('REV-'));
    expect(revUrl).toContain('prefix=false');
    expect(result.current.trends.map((trend) => trend.topic)).toEqual(
      expect.arrayContaining([
        '#qortal',
        '#torq',
        '#replytag',
        '#reposttag',
        '#revtag',
      ])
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
      // Posts, replies, reposts, and Revs.
      expect(fetcher).toHaveBeenCalledTimes(4);
    });
  });

  it('keeps the trends it found for the next open', async () => {
    vi.stubGlobal('fetch', taggedPosts('~#qortal~'));
    const { result } = renderHook(() => useHashtagTrends());
    await waitFor(() => {
      expect(result.current.trends.map((trend) => trend.topic)).toEqual([
        '#qortal',
      ]);
    });

    const stored = JSON.parse(
      localStorage.getItem(HASHTAG_TRENDS_STORAGE_KEY) ?? 'null'
    );
    expect(stored.trends).toEqual([{ topic: '#qortal', posts: 2 }]);
    expect(Date.now() - stored.at).toBeLessThan(5000);
  });

  it('shows trends from the last open at once and skips the search while fresh', async () => {
    storeTrends(Date.now() - 60_000, ['#kept', '#also']);
    const fetcher = taggedPosts('~#new~');
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useHashtagTrends());

    expect(result.current.isLoading).toBe(false);
    expect(result.current.trends.map((trend) => trend.topic)).toEqual([
      '#kept',
      '#also',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('shows old trends while it fetches new ones, without partial counts', async () => {
    storeTrends(Date.now() - HASHTAG_TREND_CACHE_MS - 1000, ['#old']);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetcher = vi.fn(async (url: string) => {
      // Posts answer at once; the last source waits.
      if (String(url).includes('REV')) await gate;
      return {
        ok: true,
        json: async () => [
          {
            name: 'alice',
            identifier: `${url}-1`,
            metadata: { description: '~#new~' },
          },
          {
            name: 'bob',
            identifier: `${url}-2`,
            metadata: { description: '~#new~' },
          },
        ],
      };
    });
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useHashtagTrends());
    await waitFor(() => {
      expect(
        fetcher.mock.calls.some(([url]) => String(url).includes('REV'))
      ).toBe(true);
    });
    expect(result.current.trends.map((trend) => trend.topic)).toEqual(['#old']);

    release();
    await waitFor(() => {
      expect(result.current.trends.map((trend) => trend.topic)).toEqual([
        '#new',
      ]);
    });
  });

  it('keeps old trends up when the new search fails', async () => {
    storeTrends(Date.now() - HASHTAG_TREND_CACHE_MS - 1000, ['#old']);
    const fetcher = vi.fn(async () => {
      throw new Error('node away');
    });
    vi.stubGlobal('fetch', fetcher);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { result } = renderHook(() => useHashtagTrends());
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(result.current.error).toBeNull();
    expect(result.current.trends.map((trend) => trend.topic)).toEqual(['#old']);
  });

  it('waits for the open to settle before searching', async () => {
    resetStartupSettled();
    const fetcher = taggedPosts('~#qortal~');
    vi.stubGlobal('fetch', fetcher);

    const { result } = renderHook(() => useHashtagTrends());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetcher).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(true);

    markStartupSettled();
    await waitFor(() => {
      expect(result.current.trends.map((trend) => trend.topic)).toEqual([
        '#qortal',
      ]);
    });
  });
});
