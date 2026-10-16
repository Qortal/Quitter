import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listReplyChildren,
  loadCachedReplyChildren,
  primeReplyChildren,
  readCachedReplyChildren,
  repliesUnderPrefix,
} from '../../utils/listReplyChildren';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import { qdnSearchTtlMs } from '../../utils/qdnMemoryCache';

describe('listReplyChildren', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('searches one hop under the immediate parent and sorts oldest first', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(
        async (_entity: string, parentId: string) => `REPLY_${parentId}_`
      ),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        { name: 'bob', identifier: 'REPLY_POST_1_b', created: 20 },
        { name: 'alice', identifier: 'REPLY_POST_1_a', created: 5 },
      ]),
    };

    const metas = await listReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
    });

    expect(identifierOperations.buildSearchPrefix).toHaveBeenCalledWith(
      'REPLY',
      'POST_1'
    );
    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'REPLY_POST_1_',
        prefix: true,
        limit: 20,
        mode: 'ALL',
      })
    );
    expect(metas.map((item) => item.identifier)).toEqual([
      'REPLY_POST_1_a',
      'REPLY_POST_1_b',
    ]);
  });

  it('drops a reply to a reply that a fresh post search also returned', () => {
    const prefix = 'MhNiRYdzkaP9dz-Tj2WBN-D~5Sn6bDPJbUaW-';
    const direct = `${prefix}cLi6opeZ82HD9EV-v1`;
    const nested = 'MhNiRYdzkaP9dz-Tj2WBN-s9gLQFFBh0X7m0-Lqp5e1daQ8uMKt7-v1';

    expect(
      repliesUnderPrefix(
        [
          { name: 'Simon James', identifier: direct, created: 1 },
          { name: 'Simon James', identifier: nested, created: 2 },
        ],
        prefix
      ).map((item) => item.identifier)
    ).toEqual([direct]);
  });

  it('passes offset when loading a later page', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => []),
    };

    await listReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
      offset: 20,
    });

    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 20 })
    );
  });

  it('reuses one full reply search for the count and the open thread', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        { name: 'alice', identifier: 'REPLY_POST_1_a', created: 5 },
      ]),
    };
    const params = { identifierOperations, lists, parentId: 'POST_1' };

    const [first, second] = await Promise.all([
      loadCachedReplyChildren(params),
      loadCachedReplyChildren(params),
    ]);

    expect(first).toEqual(second);
    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);
    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 20, reverse: true, mode: 'ALL' })
    );
  });

  it('searches a parent again once its list is stale, so new replies show', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const rows = [{ name: 'Torq', identifier: 'REPLY_POST_1_a', created: 5 }];
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [...rows]),
    };
    const params = { identifierOperations, lists, parentId: 'POST_1' };

    await loadCachedReplyChildren(params);
    // Someone else replies while the session is open.
    rows.push({ name: 'Tribal', identifier: 'REPLY_POST_1_b', created: 9 });
    expect(await loadCachedReplyChildren(params)).toHaveLength(1);

    vi.setSystemTime(Date.now() + qdnSearchTtlMs() + 1);
    expect(readCachedReplyChildren('REPLY', 'POST_1')).toBeUndefined();
    const fresh = await loadCachedReplyChildren(params);

    expect(fresh.map((item) => item.identifier)).toEqual([
      'REPLY_POST_1_a',
      'REPLY_POST_1_b',
    ]);
  });

  it('keeps a fresh list of its own over a feed-wide one until it expires', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        { name: 'Torq', identifier: 'REPLY_POST_1_a', created: 5 },
      ]),
    };
    const feedWide = [
      { name: 'Torq', identifier: 'REPLY_POST_1_a', created: 5 },
      { name: 'Tribal', identifier: 'REPLY_POST_1_b', created: 9 },
    ];

    await loadCachedReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
    });
    primeReplyChildren('REPLY', 'POST_1', feedWide, Date.now() + 60_000);
    expect(readCachedReplyChildren('REPLY', 'POST_1')).toHaveLength(1);

    vi.setSystemTime(Date.now() + qdnSearchTtlMs() + 1);
    primeReplyChildren('REPLY', 'POST_1', feedWide, Date.now() + 60_000);
    expect(readCachedReplyChildren('REPLY', 'POST_1')).toHaveLength(2);
  });

  it('keeps paging until the newest replies on a long thread are included', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(
        async (params: { offset?: number; limit?: number }) => {
          const start = params.offset || 0;
          const size = params.limit || 20;
          return Array.from({ length: 25 }, (_, index) => ({
            name: 'alice',
            identifier: `REPLY_POST_1_${index}`,
            created: 1000 - index,
          })).slice(start, start + size);
        }
      ),
    };

    const metas = await loadCachedReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
    });

    expect(lists.fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
    expect(metas.map((item) => item.identifier)).toContain('REPLY_POST_1_0');
    expect(metas.map((item) => item.identifier)).toContain('REPLY_POST_1_24');
    expect(metas[0]?.identifier).toBe('REPLY_POST_1_24');
    expect(metas[metas.length - 1]?.identifier).toBe('REPLY_POST_1_0');
  });

  it('keeps every reply and the newest publish of one that was edited', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        {
          name: 'alice',
          identifier: 'REPLY_POST_1_a',
          created: 5,
          updated: 8,
        },
        {
          name: 'alice',
          identifier: 'REPLY_POST_1_a',
          created: 5,
          updated: 40,
        },
        { name: 'alice', identifier: 'REPLY_POST_1_b', created: 12 },
      ]),
    };

    const metas = await listReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
    });

    expect(metas.map((item) => item.identifier)).toEqual([
      'REPLY_POST_1_a',
      'REPLY_POST_1_b',
    ]);
    expect(metas[0]?.updated).toBe(40);
  });
});
