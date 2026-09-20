import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QDN_SEARCH_PAGE,
  cachedHashString,
  invalidateQdnSearchesForIdentifier,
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

  it('turns limit 0 into a Core page size', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    await searchQdnResources(
      { fetchResourcesResultsOnly },
      { service: 'DOCUMENT', identifier: 'like-3', limit: 0 }
    );
    expect(fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ limit: QDN_SEARCH_PAGE })
    );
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
});