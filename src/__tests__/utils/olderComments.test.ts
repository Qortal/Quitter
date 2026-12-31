import { afterEach, describe, expect, it, vi } from 'vitest';

// qapp-core's unsalted hash: SHA-256, base64 with + / _ swapped, no padding.
vi.mock('qapp-core', () => ({
  hashWordWithoutPublicSalt: async (word: string, length: number) => {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(word)
    );
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '.')
      .replace(/\//g, '~')
      .replace(/_/g, '!')
      .replace(/=+$/, '')
      .slice(0, length);
  },
}));

import {
  countOlderComments,
  fetchOlderTexts,
  flattenOlder,
  olderCommentText,
  qtubeCommentPrefix,
  resetOlderCommentsCache,
  superLikeTail,
  threadQTubeRows,
} from '../../utils/olderComments';

const P = 'qc_v1_qtube_PTe7ZRf2~3QqUuJDGnvG_';

afterEach(() => {
  vi.unstubAllGlobals();
  resetOlderCommentsCache();
});

describe('Q-Tube comments', () => {
  it('names a thread as Q-Tube does', async () => {
    await expect(
      qtubeCommentPrefix(
        'qtube_vid_jason-crowe-mike-winner-presen_ts0H58_metadata'
      )
    ).resolves.toBe(P);
  });

  it('puts answers under their comment and keeps answers to SuperLikes apart', () => {
    const { comments: top, toSuperLikes } = threadQTubeRows(
      [
        { name: 'Mugician', identifier: `${P}base_w4g1L0M`, created: 1 },
        { name: 'igorcoin', identifier: `${P}base_0UTQrlA`, created: 2 },
        // An answer to a SuperLike: no comment ends in xfxqY6.
        { name: 'WINNER', identifier: `${P}reply_xfxqY6_A3tnylh`, created: 3 },
        // An answer to that answer goes under it.
        { name: 'Dan', identifier: `${P}reply_3tnylh_Qq1Ww2E`, created: 7 },
        { name: 'Bob', identifier: `${P}reply_UTQrlA_abcdefg`, created: 4 },
        // An answer to Bob's answer, which Q-Tube itself never shows.
        { name: 'Ann', identifier: `${P}reply_bcdefg_zzzzzzz`, created: 5 },
        // Another video's thread whose key differs only in case.
        {
          name: 'Eve',
          identifier: `${P.toLowerCase()}base_1234567`,
          created: 6,
        },
      ],
      P
    );
    expect(top.map((c) => c.name)).toEqual(['Mugician', 'igorcoin']);
    expect(top[1].replies.map((c) => c.name)).toEqual(['Bob']);
    expect(top[1].replies[0].replies.map((c) => c.name)).toEqual(['Ann']);
    expect(flattenOlder(top)).toHaveLength(4);
    expect([...toSuperLikes.keys()]).toEqual(['xfxqY6']);
    const [answer] = toSuperLikes.get('xfxqY6') ?? [];
    expect(answer.name).toBe('WINNER');
    expect(answer.replies.map((c) => c.name)).toEqual(['Dan']);
  });

  it('names a SuperLike by its last 6 characters, as its answers do', () => {
    expect(superLikeTail('qtube_superlike_PTe7ZRf2~3QqUuJDGnvG_AxfxqY6')).toBe(
      'xfxqY6'
    );
  });

  it('never puts an answer under a later comment', () => {
    const { comments: top, toSuperLikes } = threadQTubeRows(
      [
        { name: 'A', identifier: `${P}reply_bbbbbb_aaaaaa`, created: 1 },
        { name: 'B', identifier: `${P}reply_aaaaaa_bbbbbb`, created: 2 },
      ],
      P
    );
    expect(flattenOlder(top)).toHaveLength(0);
    expect(toSuperLikes.size).toBe(0);
  });

  it('counts a thread from one search, answers to SuperLikes too', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain('service=BLOG_COMMENT');
      expect(url).toContain('prefix=true');
      return new Response(
        JSON.stringify([
          { name: 'Mugician', identifier: `${P}base_w4g1L0M`, created: 1 },
          { name: 'Bob', identifier: `${P}reply_4g1L0M_abcdefg`, created: 2 },
          {
            name: 'WINNER',
            identifier: `${P}reply_xfxqY6_A3tnylh`,
            created: 3,
          },
        ])
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      countOlderComments({
        app: 'Q-Tube',
        metadataIdentifier:
          'qtube_vid_jason-crowe-mike-winner-presen_ts0H58_metadata',
      })
    ).resolves.toBe(3);
  });

  it('reads plain text and JSON bodies', async () => {
    expect(olderCommentText(' Great stuff! \n')).toBe('Great stuff!');
    expect(olderCommentText('{"comment":"Thanks"}')).toBe('Thanks');
    expect(olderCommentText('{not json')).toBe('{not json');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('missing')
          ? new Response('', { status: 404 })
          : new Response('Hello')
      )
    );
    const comment = (identifier: string) => ({
      app: 'Q-Tube',
      service: 'BLOG_COMMENT',
      name: 'Bob',
      identifier,
      created: 1,
      updated: null,
      replies: [],
    });
    const texts = await fetchOlderTexts([comment('one'), comment('missing')]);
    expect([...texts]).toEqual([['Bob|one', 'Hello']]);
  });
});
