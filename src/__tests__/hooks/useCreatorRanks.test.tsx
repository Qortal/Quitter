import { describe, expect, it, vi, beforeEach } from 'vitest';
import { EnumCollisionStrength } from 'qapp-core';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import {
  loadCreatorRanks,
  resetCreatorRankCache,
} from '../../hooks/useCreatorRanks';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14 },
  useGlobal: vi.fn(),
}));

const hashes: Record<string, string> = {
  like: 'LIKEHASH123456',
  follow: 'FOLLOWHASH1234',
  'post-a': 'PARENTAAAAAAA1',
  alice: 'NAMEALICE12345',
};

const ops = {
  hashString: vi.fn(async (value: string) => hashes[value] || null),
  buildSearchPrefix: vi.fn(async (entity: string) => `${entity}-prefix`),
};

describe('loadCreatorRanks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetQdnResourceCaches();
    resetCreatorRankCache();
  });

  it('ranks creators from post, like, and follow searches', async () => {
    const fetcher = vi.fn(async (url: string) => {
      const text = String(url);
      if (text.includes('identifier=POST-prefix')) {
        return {
          ok: true,
          json: async () => [{ name: 'alice', identifier: 'post-a' }],
        };
      }
      if (text.includes('identifier=REPLY-prefix')) {
        return {
          ok: true,
          json: async () => [
            {
              name: 'bob',
              identifier: 'app-reply-PARENTAAAAAAA1-uid-v1',
            },
          ],
        };
      }
      if (text.includes('identifier=LIKEHASH123456')) {
        return {
          ok: true,
          json: async () => [
            { name: 'carol', identifier: 'LIKEHASH123456PARENTAAAAAAA1' },
          ],
        };
      }
      if (text.includes('identifier=FOLLOWHASH1234')) {
        return {
          ok: true,
          json: async () => [
            { name: 'dave', identifier: 'FOLLOWHASH1234NAMEALICE12345' },
          ],
        };
      }
      return { ok: true, json: async () => [] };
    });

    const creators = await loadCreatorRanks(
      ops,
      fetcher as unknown as typeof fetch
    );
    expect(ops.hashString).toHaveBeenCalledWith(
      'like',
      EnumCollisionStrength.HIGH
    );
    expect(creators.find((creator) => creator.name === 'alice')).toMatchObject({
      posts: 1,
      likes: 1,
      follows: 1,
      replies: 1,
    });
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining('identifier=FOLLOWHASH1234')
    );
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('prefix=true'));
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('limit=0'));
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('mode=ALL'));
  });
});
