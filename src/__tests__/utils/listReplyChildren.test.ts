import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listReplyChildren,
  loadCachedReplyChildren,
} from '../../utils/listReplyChildren';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';

describe('listReplyChildren', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  it('searches one hop under the immediate parent and sorts oldest first', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(
        async (_entity: string, parentId: string) => `REPLY_${parentId}_`
      ),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        { name: 'bob', identifier: 'reply-b', created: 20 },
        { name: 'alice', identifier: 'reply-a', created: 5 },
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
      'reply-a',
      'reply-b',
    ]);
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
        { name: 'alice', identifier: 'reply-a', created: 5 },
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
            identifier: `reply-${index}`,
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
    expect(metas.map((item) => item.identifier)).toContain('reply-0');
    expect(metas.map((item) => item.identifier)).toContain('reply-24');
    expect(metas[0]?.identifier).toBe('reply-24');
    expect(metas[metas.length - 1]?.identifier).toBe('reply-0');
  });

  it('keeps every reply and the newest publish of one that was edited', async () => {
    const identifierOperations = {
      buildSearchPrefix: vi.fn(async () => 'REPLY_POST_1_'),
    };
    const lists = {
      fetchResourcesResultsOnly: vi.fn(async () => [
        { name: 'alice', identifier: 'reply-a', created: 5, updated: 8 },
        { name: 'alice', identifier: 'reply-a', created: 5, updated: 40 },
        { name: 'alice', identifier: 'reply-b', created: 12 },
      ]),
    };

    const metas = await listReplyChildren({
      identifierOperations,
      lists,
      parentId: 'POST_1',
    });

    expect(metas.map((item) => item.identifier)).toEqual([
      'reply-a',
      'reply-b',
    ]);
    expect(metas[0]?.updated).toBe(40);
  });
});
