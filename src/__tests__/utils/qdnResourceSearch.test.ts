import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QDN_SEARCH_PAGE,
  cachedHashString,
  invalidateQdnSearchesForIdentifier,
  primeQdnSearch,
  rememberedHttpSearch,
  replyFetchConcurrency,
  resetQdnResourceCaches,
  searchQdnResources,
} from '../../utils/qdnResourceSearch';

describe('qdnResourceSearch', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  it('coalesces identical in-flight Core searches', async () => {
    let finish!: (value: unknown[]) => void;
    const fetchResourcesResultsOnly = vi.fn(
      () =>
        new Promise<unknown[]>((resolve) => {
          finish = resolve;
        })
    );

    const first = searchQdnResources(
      { fetchResourcesResultsOnly },
      { service: 'DOCUMENT', identifier: 'like-1' }
    );
    const second = searchQdnResources(
      { fetchResourcesResultsOnly },
      { service: 'DOCUMENT', identifier: 'like-1' }
    );

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
    expect(fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'DOCUMENT',
        identifier: 'like-1',
        limit: QDN_SEARCH_PAGE,
      })
    );

    finish([{ name: 'alice' }]);
    await expect(Promise.all([first, second])).resolves.toEqual([
      [{ name: 'alice' }],
      [{ name: 'alice' }],
    ]);
  });

  it('reuses cached results instead of searching again', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [{ name: 'bob' }]);
    const lists = { fetchResourcesResultsOnly };

    await searchQdnResources(lists, { service: 'DOCUMENT', identifier: 'like-2' });
    await searchQdnResources(lists, { service: 'DOCUMENT', identifier: 'like-2' });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
  });

  it('does not reuse an in-flight search when a refresh asks for fresh results', async () => {
    const pending: Array<(value: unknown[]) => void> = [];
    const fetchResourcesResultsOnly = vi.fn(
      () =>
        new Promise<unknown[]>((resolve) => {
          pending.push(resolve);
        })
    );
    const lists = { fetchResourcesResultsOnly };
    const params = { service: 'DOCUMENT', identifier: 'reply-live' };

    const first = searchQdnResources(lists, params);
    const fresh = searchQdnResources(lists, params, { fresh: true });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
    pending[0]([{ name: 'stale' }]);
    pending[1]([{ name: 'fresh' }]);

    await expect(first).resolves.toEqual([{ name: 'stale' }]);
    await expect(fresh).resolves.toEqual([{ name: 'fresh' }]);
  });

  it('searches again when a refresh asks for fresh results', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [{ name: 'carol' }]);
    const lists = { fetchResourcesResultsOnly };
    const params = { service: 'DOCUMENT', identifier: 'follow-1' };

    await searchQdnResources(lists, params);
    await searchQdnResources(lists, params, { fresh: true });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
  });

  it('passes limit 0 through so one search can return the full set', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    await searchQdnResources(
      { fetchResourcesResultsOnly },
      { service: 'DOCUMENT', identifier: 'like-3', limit: 0 }
    );
    expect(fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 0 })
    );
  });

  it('keeps only a few Core searches in flight', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchResourcesResultsOnly = vi.fn(() => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return Promise.resolve([]).finally(() => {
        inFlight -= 1;
      });
    });

    await Promise.all(
      [0, 1, 2, 3, 4, 5, 6, 7].map((index) =>
        searchQdnResources(
          { fetchResourcesResultsOnly },
          { service: 'DOCUMENT', identifier: `burst-${index}` }
        )
      )
    );

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(8);
    expect(maxInFlight).toBe(replyFetchConcurrency());
  });

  it('runs background searches one at a time while a thread search waits', async () => {
    const pending: Array<{ identifier: string; finish: () => void }> = [];
    const fetchResourcesResultsOnly = vi.fn(
      (params: { identifier?: unknown }) =>
        new Promise<unknown[]>((resolve) => {
          pending.push({
            identifier: String(params.identifier),
            finish: () => resolve([]),
          });
        })
    );
    const lists = { fetchResourcesResultsOnly };
    const thread = searchQdnResources(
      lists,
      { service: 'DOCUMENT', identifier: 'thread-root' },
      { priority: true }
    );
    const counts = [0, 1, 2, 3].map((index) =>
      searchQdnResources(lists, {
        service: 'DOCUMENT',
        identifier: `count-${index}`,
      })
    );
    await Promise.resolve();

    // The thread search plus a single count search.
    expect(pending.map((item) => item.identifier)).toEqual([
      'thread-root',
      'count-0',
    ]);

    pending[0].finish();
    await thread;
    await new Promise((resolve) => setTimeout(resolve, 0));
    // With the thread done, the other counts start together.
    expect(pending.map((item) => item.identifier)).toEqual([
      'thread-root',
      'count-0',
      'count-1',
      'count-2',
      'count-3',
    ]);
    pending.slice(1).forEach((item) => item.finish());
    await Promise.all(counts);
  });

  it('caches identifier hashes used on every visible post', async () => {
    const hashString = vi.fn(async (value: string) => `${value}-hash`);
    await expect(
      cachedHashString({ hashString }, 'like', 14)
    ).resolves.toBe('like-hash');
    await expect(
      cachedHashString({ hashString }, 'like', 14)
    ).resolves.toBe('like-hash');
    expect(hashString).toHaveBeenCalledTimes(1);
  });

  it('invalidates cached searches for one identifier', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [{ name: 'bob' }]);
    const lists = { fetchResourcesResultsOnly };

    await searchQdnResources(lists, { service: 'DOCUMENT', identifier: 'vote-1' });
    invalidateQdnSearchesForIdentifier('vote-1');
    await searchQdnResources(lists, { service: 'DOCUMENT', identifier: 'vote-1' });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
  });

  it('keeps searches over different time windows apart', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    const lists = { fetchResourcesResultsOnly };

    await searchQdnResources(lists, {
      service: 'DOCUMENT',
      identifier: 'rev-',
      after: 1000,
    });
    await searchQdnResources(lists, {
      service: 'DOCUMENT',
      identifier: 'rev-',
      after: 2000,
    });
    await searchQdnResources(lists, {
      service: 'DOCUMENT',
      identifier: 'rev-',
      after: 2000,
    });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
    expect(fetchResourcesResultsOnly).toHaveBeenLastCalledWith(
      expect.objectContaining({ after: 2000 })
    );
  });

  it('keeps an HTTP search as long as other searches, unless asked afresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const search = vi.fn(async () => ['row']);
      await rememberedHttpSearch('unfollows:alice', search);
      await rememberedHttpSearch('unfollows:alice', search);
      expect(search).toHaveBeenCalledTimes(1);

      await rememberedHttpSearch('unfollows:alice', search, true);
      expect(search).toHaveBeenCalledTimes(2);

      vi.setSystemTime(Date.now() + 10 * 60_000);
      await rememberedHttpSearch('unfollows:alice', search);
      expect(search).toHaveBeenCalledTimes(3);

      resetQdnResourceCaches();
      await rememberedHttpSearch('unfollows:alice', search);
      expect(search).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks again after a failed HTTP search', async () => {
    const search = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error('node away'))
      .mockResolvedValueOnce(['row']);

    await expect(rememberedHttpSearch('superlikes:a', search)).rejects.toThrow(
      'node away'
    );
    await expect(rememberedHttpSearch('superlikes:a', search)).resolves.toEqual(
      ['row']
    );
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('keeps primed searches apart, so a busy session does not drop them', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => ['searched']);
    const lists = { fetchResourcesResultsOnly };
    const likes = { service: 'DOCUMENT', identifier: 'like-p1', limit: 0 };
    primeQdnSearch(likes, ['primed']);

    // More searches than the shared cache keeps (1,500 on desktop).
    for (let i = 0; i < 1600; i += 1) {
      await searchQdnResources(lists, {
        service: 'DOCUMENT',
        identifier: `other-${i}`,
      });
    }
    fetchResourcesResultsOnly.mockClear();

    await expect(searchQdnResources(lists, likes)).resolves.toEqual(['primed']);
    expect(fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('lets a newer prime replace an older one, but not the search’s own answer', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => ['searched']);
    const lists = { fetchResourcesResultsOnly };
    const likes = { service: 'DOCUMENT', identifier: 'like-p1', limit: 0 };
    const reposts = { service: 'DOCUMENT', identifier: 'repost-p1', limit: 0 };

    primeQdnSearch(likes, ['alice']);
    primeQdnSearch(likes, ['alice', 'bob']);
    await expect(searchQdnResources(lists, likes)).resolves.toEqual([
      'alice',
      'bob',
    ]);

    await searchQdnResources(lists, reposts);
    primeQdnSearch(reposts, ['carol', 'dave']);
    await expect(searchQdnResources(lists, reposts)).resolves.toEqual([
      'searched',
    ]);
    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);

    // A refresh asks Core, whatever was primed.
    await expect(
      searchQdnResources(lists, likes, { fresh: true })
    ).resolves.toEqual(['searched']);
  });
});