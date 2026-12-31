import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedFetchPublish,
  fetchQdnResource,
  hostQortalRequest,
  installQdnFetchCache,
  invalidateLikeSnapshot,
  invalidateQdnResource,
  isMobileGoClient,
  peekLikeSnapshot,
  peekPollVotes,
  qdnBodyTtlMs,
  type LikeSnapshot,
  qdnMemoryLimit,
  qdnSnapshotTtlMs,
  QDN_BODY_TTL_MOBILE_MS,
  QDN_BODY_TTL_MS,
  QDN_MEMORY_LIMIT,
  QDN_MEMORY_LIMIT_MOBILE,
  QDN_SNAPSHOT_TTL_MOBILE_MS,
  QDN_SNAPSHOT_TTL_MS,
  resetQdnMemoryCache,
  writeLikeSnapshot,
  writePollVotes,
} from '../../utils/qdnMemoryCache';

describe('qdnMemoryCache', () => {
  beforeEach(() => {
    resetQdnMemoryCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reuses a FETCH_QDN_RESOURCE body instead of calling Core again', async () => {
    const fetchImpl = vi.fn(async () => ({ text: 'hello' }));
    const first = await fetchQdnResource(
      { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
      fetchImpl
    );
    const second = await fetchQdnResource(
      { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
      fetchImpl
    );
    expect(first).toEqual({ text: 'hello' });
    expect(second).toEqual({ text: 'hello' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('coalesces in-flight FETCH requests', async () => {
    let finish!: (value: unknown) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          finish = resolve;
        })
    );

    const first = fetchQdnResource(
      { name: 'bob', identifier: 'POST_2' },
      fetchImpl
    );
    const second = fetchQdnResource(
      { name: 'bob', identifier: 'POST_2' },
      fetchImpl
    );
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    finish({ text: 'shared' });
    await expect(Promise.all([first, second])).resolves.toEqual([
      { text: 'shared' },
      { text: 'shared' },
    ]);
  });

  it('reuses fetchPublish results for the same post', async () => {
    const fetchPublish = vi.fn(async () => ({
      hasResource: true,
      resource: { data: { text: 'cached post' } },
    }));
    const ref = { name: 'carol', service: 'DOCUMENT', identifier: 'POST_3' };
    await cachedFetchPublish(fetchPublish, ref);
    await cachedFetchPublish(fetchPublish, ref);
    expect(fetchPublish).toHaveBeenCalledTimes(1);
  });

  it('asks again soon for a post whose body did not come back', async () => {
    vi.useFakeTimers();
    const fetchPublish = vi
      .fn()
      .mockResolvedValueOnce({ hasResource: true, resource: null })
      .mockResolvedValueOnce({
        hasResource: true,
        resource: { data: { text: 'downloaded now' } },
      });
    const ref = { name: 'dan', service: 'DOCUMENT', identifier: 'POST_SLOW' };
    await cachedFetchPublish(fetchPublish, ref);
    vi.advanceTimersByTime(8_001);
    const second = await cachedFetchPublish(fetchPublish, ref);
    expect(fetchPublish).toHaveBeenCalledTimes(2);
    expect(second).toEqual({
      hasResource: true,
      resource: { data: { text: 'downloaded now' } },
    });
  });

  it('remembers likes and poll votes for a post', () => {
    writeLikeSnapshot('POST_4', {
      identifier: 'like-POST_4',
      resources: [{ name: 'alice' }] as LikeSnapshot['resources'],
    });
    writePollVotes('POST_4', [
      { userName: 'bob', optionId: 'opt_1', timestamp: 10 },
    ]);

    expect(peekLikeSnapshot('POST_4')).toEqual({
      identifier: 'like-POST_4',
      resources: [{ name: 'alice' }] as LikeSnapshot['resources'],
    });
    expect(peekPollVotes('POST_4')).toEqual([
      { userName: 'bob', optionId: 'opt_1', timestamp: 10 },
    ]);

    invalidateLikeSnapshot('POST_4');
    expect(peekLikeSnapshot('POST_4')).toBeNull();
  });

  it('drops a cached body after it is invalidated', async () => {
    const fetchImpl = vi.fn(async () => ({ text: 'v1' }));
    await fetchQdnResource(
      { name: 'alice', identifier: 'POST_5', service: 'DOCUMENT' },
      fetchImpl
    );
    invalidateQdnResource({
      name: 'alice',
      identifier: 'POST_5',
      service: 'DOCUMENT',
    });
    fetchImpl.mockResolvedValueOnce({ text: 'v2' });
    await expect(
      fetchQdnResource(
        { name: 'alice', identifier: 'POST_5', service: 'DOCUMENT' },
        fetchImpl
      )
    ).resolves.toEqual({ text: 'v2' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives Hub a large session cache so scrolling stays warm', () => {
    expect(isMobileGoClient()).toBe(false);
    expect(qdnBodyTtlMs()).toBe(QDN_BODY_TTL_MS);
    expect(qdnSnapshotTtlMs()).toBe(QDN_SNAPSHOT_TTL_MS);
    expect(qdnMemoryLimit()).toBe(QDN_MEMORY_LIMIT);
    expect(QDN_MEMORY_LIMIT).toBeGreaterThan(QDN_MEMORY_LIMIT_MOBILE);
  });

  it('keeps a recently read Hub post when the cache fills', async () => {
    const fetchImpl = vi.fn(async ({ identifier }: { identifier?: string }) => ({
      id: identifier,
    }));
    const limit = qdnMemoryLimit();

    await fetchQdnResource(
      { name: 'alice', identifier: 'keep-me', service: 'DOCUMENT' },
      fetchImpl
    );
    for (let index = 0; index < limit - 1; index += 1) {
      await fetchQdnResource(
        { name: 'alice', identifier: `fill-${index}`, service: 'DOCUMENT' },
        fetchImpl
      );
    }

    fetchImpl.mockClear();
    await expect(
      fetchQdnResource(
        { name: 'alice', identifier: 'keep-me', service: 'DOCUMENT' },
        fetchImpl
      )
    ).resolves.toEqual({ id: 'keep-me' });
    expect(fetchImpl).not.toHaveBeenCalled();

    await fetchQdnResource(
      { name: 'alice', identifier: 'newest', service: 'DOCUMENT' },
      fetchImpl
    );
    fetchImpl.mockClear();
    await expect(
      fetchQdnResource(
        { name: 'alice', identifier: 'keep-me', service: 'DOCUMENT' },
        fetchImpl
      )
    ).resolves.toEqual({ id: 'keep-me' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uses a longer TTL on mobile GO', () => {
    const previous = window.matchMedia;
    const matchMedia = vi.fn((query: string) => ({
      matches: query.includes('pointer: coarse'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    }));
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: matchMedia,
    });

    expect(isMobileGoClient()).toBe(true);
    expect(qdnBodyTtlMs()).toBe(QDN_BODY_TTL_MOBILE_MS);
    expect(qdnSnapshotTtlMs()).toBe(QDN_SNAPSHOT_TTL_MOBILE_MS);
    expect(qdnMemoryLimit()).toBe(QDN_MEMORY_LIMIT_MOBILE);

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: previous,
    });
  });

  it('wraps later-injected qortalRequest so Hub/GO FETCHes are cached', async () => {
    const original = vi.fn(async () => ({ text: 'from go' }));
    installQdnFetchCache();
    (window as Window & { qortalRequest?: typeof original }).qortalRequest =
      original;

    const request = (window as Window & { qortalRequest: typeof original })
      .qortalRequest;
    await request({
      action: 'FETCH_QDN_RESOURCE',
      name: 'dave',
      identifier: 'POST_6',
      service: 'DOCUMENT',
    });
    await request({
      action: 'FETCH_QDN_RESOURCE',
      name: 'dave',
      identifier: 'POST_6',
      service: 'DOCUMENT',
    });
    expect(original).toHaveBeenCalledTimes(1);
  });

  it('fetches through the host bridge underneath its own wrapper', async () => {
    const original = vi.fn(async () => ({ text: 'poll vote' }));
    installQdnFetchCache();
    (window as unknown as { qortalRequest?: typeof original }).qortalRequest =
      original;

    // Without a bridge argument, as poll votes and new-post bodies ask.
    const settled = await Promise.race([
      fetchQdnResource({
        name: 'erin',
        identifier: 'VOTE_1',
        service: 'DOCUMENT',
      }),
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 500)),
    ]);

    expect(settled).toEqual({ text: 'poll vote' });
    expect(original).toHaveBeenCalledTimes(1);
    expect(hostQortalRequest()).toBe(original);
  });
});
