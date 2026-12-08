import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchReadyNewPosts } from '../../utils/readyNewPosts';
import { resetQdnMemoryCache } from '../../utils/qdnMemoryCache';

describe('fetchReadyNewPosts', () => {
  afterEach(() => {
    resetQdnMemoryCache();
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('keeps only posts whose bodies have already loaded', async () => {
    const qortalRequest = vi.fn(async (params: { identifier?: string; name?: string }) => {
      if (params.identifier === 'slow') throw new Error('still fetching');
      return { text: 'ready', name: params.name };
    });
    (globalThis as { qortalRequest?: unknown }).qortalRequest = qortalRequest;

    const ready = await fetchReadyNewPosts([
      { name: 'alice', service: 'DOCUMENT', identifier: 'ok', size: 120 },
      { name: 'bob', service: 'DOCUMENT', identifier: 'slow', size: 80 },
      { name: 'carol', service: 'DOCUMENT', identifier: 'gone', size: 32 },
    ]);

    expect(ready.map((post) => post.qortalMetadata.identifier)).toEqual(['ok']);
    expect(ready[0].data).toEqual({ text: 'ready', name: 'alice' });
    expect(qortalRequest).toHaveBeenCalledTimes(2);
  });
});
