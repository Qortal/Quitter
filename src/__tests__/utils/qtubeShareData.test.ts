import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));

import {
  channelSuperLikeSearch,
  descriptionOf,
  loadChannelInfo,
  loadChannelSuperLikes,
  loadChannelVideos,
  loadPersonByName,
  loadTitleRating,
  newestRatingRows,
  plainText,
  ratingFromBody,
  ratingFromRow,
  resetQTubeShareData,
  summarizeRatings,
  type SearchRow,
} from '../../utils/qtubeShareData';
import { resetFetchPublishJson } from '../../utils/fetchPublishJson';

const SIG =
  '3Xod1QPKeL41ZzsnS6PtszrdN7UdMJNFE9KN8prqTSn19gzjuqqZLWWbiarsgwj5zeWUk6r2xdBCU8cuqrJXWxJg';
const SIG_2 =
  '22KvBDwQT9s55HqrdCvozUwwY1T2K4xnQBxHG9kEd7t92xf2dHvsrsKC9xmnpBu3ezBQfNhzCLSA9BUZ9rMuKwxh';

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetQTubeShareData();
  resetFetchPublishJson();
  fetchMock = vi.fn(async () => new Response('', { status: 404 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('plain text from QDN', () => {
  it('reads HTML as text, never as markup', () => {
    expect(
      plainText(
        '<p>One <b>bold</b> line</p><p>Two &amp; <script>x()</script></p>'
      )
    ).toBe('One bold line\nTwo & x()');
    expect(plainText('A<br>B')).toBe('A\nB');
  });

  it('takes the longer of the description and its HTML', () => {
    expect(
      descriptionOf({
        description: 'Short',
        htmlDescription: '<p>Short, and the rest of it</p>',
      })
    ).toBe('Short, and the rest of it');
    expect(descriptionOf({ fullDescription: 'Full text' })).toBe('Full text');
  });
});

describe('Subscreen ratings', () => {
  const ID = 'subscreen_rating_e1577d0560a236da';
  const row = (
    name: string,
    created: number,
    description?: string,
    size = 120
  ): SearchRow => ({
    name,
    identifier: ID,
    created,
    size,
    metadata: description === undefined ? null : { title: 'x', description },
  });

  it('reads a score, a withdrawn one, and one only its body has', () => {
    expect(ratingFromRow(row('a', 1, 'The Gentlemen score:8'))).toBe(8);
    expect(ratingFromRow(row('a', 1, 'The Gentlemen score:0'))).toBe('cleared');
    expect(ratingFromRow(row('a', 1, 'The Gentlemen score:7 cleared'))).toBe(
      'cleared'
    );
    expect(ratingFromRow(row('a', 1, 'x', 20))).toBe('cleared');
    expect(ratingFromRow(row('a', 1))).toBeUndefined();
    expect(ratingFromRow(row('a', 1, 'score:11'))).toBeUndefined();
    expect(ratingFromBody({ score: 6 })).toBe(6);
    expect(ratingFromBody({ score: 0 })).toBe('cleared');
    expect(ratingFromBody('D')).toBe('cleared');
  });

  it('counts each name once, by its newest rating', () => {
    const rows = [
      row('Ann', 1, 'score:2'),
      row('ann', 5, 'score:9'),
      row('Bo', 3, 'score:6'),
      { ...row('Cy', 4, 'score:4'), identifier: `${ID}x` },
    ];
    expect(
      newestRatingRows(rows, ID).map((item) => item.metadata?.description)
    ).toEqual(['score:9', 'score:6']);
    expect(summarizeRatings([9, 6])).toEqual({ average: 7.5, count: 2 });
  });

  it('loads a title’s rating: withdrawn ones out, bodies read when needed', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('identifier') === ID && params.get('mode') === 'ALL') {
          return json([
            row('Ann', 10, 'The Gentlemen score:9'),
            row('Ann', 5, 'The Gentlemen score:1'),
            row('Bo', 9, 'The Gentlemen score:0'),
            row('Cy', 8),
            row('Dee', 7, 'x', 20),
          ]);
        }
        // fetchPublishJson's own lookup before it downloads a body.
        return json([{ name: params.get('name'), identifier: ID, size: 120 }]);
      }
      if (url === `/arbitrary/DOCUMENT/Cy/${ID}`) return json({ score: 6 });
      return new Response('', { status: 404 });
    });

    await expect(
      loadTitleRating({
        service: 'DOCUMENT',
        name: 'Stonecrow',
        identifier: 'qtube_vid_the-gentlemen_j8rWjB_metadata',
      })
    ).resolves.toEqual({ average: 7.5, count: 2 });
  });

  it('has nothing to show when nobody rated', async () => {
    fetchMock.mockResolvedValue(json([]));
    await expect(
      loadTitleRating({ service: 'PLAYLIST', name: 'a', identifier: 'b' })
    ).resolves.toEqual({ average: 0, count: 0 });
  });
});

describe('channels', () => {
  it('reads when the name was registered and its description', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/names/simon%20james') {
        return json({ name: 'Simon James', registered: 1_620_000_000_000 });
      }
      if (url.startsWith('/arbitrary/resources/search?')) {
        return json([{ name: 'Simon James', size: 300 }]);
      }
      if (
        url === '/arbitrary/DOCUMENT/simon%20james/qtube_channel_description'
      ) {
        return json({ htmlDescription: '<p>Films <i>and</i> more</p>' });
      }
      return new Response('', { status: 404 });
    });
    await expect(loadChannelInfo('simon james')).resolves.toEqual({
      status: 'ok',
      data: {
        name: 'Simon James',
        registered: 1_620_000_000_000,
        description: 'Films and more',
      },
    });
  });

  it('says a name nobody registered is missing', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));
    await expect(loadChannelInfo('Nobody')).resolves.toEqual({
      status: 'missing',
    });
  });

  it('counts videos of that exact name, with something in them', async () => {
    fetchMock.mockResolvedValue(
      json([
        {
          name: 'Qoota',
          identifier: 'qtube_vid_a_1_metadata',
          size: 900,
          created: 3,
        },
        {
          name: 'Qoota',
          identifier: 'qtube_vid_b_2_metadata',
          size: 900,
          created: 9,
        },
        {
          name: 'Qoota',
          identifier: 'qtube_vid_b_2',
          size: 9_000_000,
          created: 9,
        },
        {
          name: 'Qoota',
          identifier: 'qtube_vid_c_3_metadata',
          size: 40,
          created: 7,
        },
        {
          name: 'Qootax',
          identifier: 'qtube_vid_d_4_metadata',
          size: 900,
          created: 8,
        },
      ])
    );
    await expect(loadChannelVideos('Qoota')).resolves.toEqual({
      count: 2,
      newest: [
        { name: 'Qoota', identifier: 'qtube_vid_b_2_metadata', created: 9 },
        { name: 'Qoota', identifier: 'qtube_vid_a_1_metadata', created: 3 },
      ],
    });
    const params = new URLSearchParams(
      String(fetchMock.mock.calls[0][0]).split('?')[1]
    );
    expect(params.get('service')).toBe('DOCUMENT');
    expect(params.get('identifier')).toBe('qtube_vid_');
    expect(params.get('exactmatchnames')).toBe('true');
    expect(params.get('mode')).toBe('ALL');
  });

  it('searches a channel’s SuperLikes without prefix, and checks each payment', async () => {
    expect(channelSuperLikeSearch('Simon James')).toEqual({
      service: 'BLOG_COMMENT',
      identifier: 'qtube_superlike_',
      description: 'FOR096:Simon James_qtube_sl',
      mode: 'ALL',
      includemetadata: 'true',
      limit: '0',
      reverse: 'true',
    });
    expect(channelSuperLikeSearch('x')).not.toHaveProperty('prefix');

    const description = (sig: string) => ({
      description: `**sig:${sig};FOR096:Simon James_qtube_sl;nm:Simon James**`,
    });
    fetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search?')) {
        return json([
          {
            name: 'a',
            identifier: 'qtube_superlike_1',
            created: 1000,
            metadata: description(SIG),
          },
          // The same payment twice counts once.
          {
            name: 'a',
            identifier: 'qtube_superlike_2',
            created: 1000,
            metadata: description(SIG),
          },
          {
            name: 'b',
            identifier: 'qtube_superlike_3',
            created: 1000,
            metadata: description(SIG_2),
          },
        ]);
      }
      if (url === '/names/Simon%20James') return json({ owner: 'QOwner' });
      if (url === `/transactions/signature/${SIG}`) {
        return json({
          type: 'PAYMENT',
          recipient: 'QOwner',
          amount: '4',
          timestamp: 1000,
        });
      }
      if (url === `/transactions/signature/${SIG_2}`) {
        // Too little to count.
        return json({
          type: 'PAYMENT',
          recipient: 'QOwner',
          amount: '0.5',
          timestamp: 1000,
        });
      }
      return new Response('', { status: 404 });
    });
    await expect(loadChannelSuperLikes('Simon James')).resolves.toEqual({
      count: 1,
      qort: 4,
    });
  });
});

describe('people', () => {
  const ID = 'subscreen_person_profile_5fdc61b07a34dc4f';

  it('prefers the page the person’s own name published, and its photo', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/names/Matt%20Damon') return json({ name: 'Matt Damon' });
      if (url.startsWith('/arbitrary/resources/search?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('name')) {
          return json([
            { name: params.get('name'), identifier: ID, size: 300 },
          ]);
        }
        return json([
          { name: 'Fan', identifier: ID, size: 300, updated: 9 },
          { name: 'Matt Damon', identifier: ID, size: 300, updated: 2 },
        ]);
      }
      if (url === `/arbitrary/DOCUMENT/Matt%20Damon/${ID}`) {
        return json({ displayName: 'Matt Damon', bio: '<p>Actor.</p>' });
      }
      if (url === `/arbitrary/DOCUMENT/Fan/${ID}`) {
        return json({ displayName: 'Matt D', bio: 'From a fan' });
      }
      return new Response('', { status: 404 });
    });
    await expect(loadPersonByName('Matt Damon')).resolves.toEqual({
      status: 'ok',
      data: {
        displayName: 'Matt Damon',
        bio: 'Actor.',
        avatarName: 'Matt Damon',
      },
    });
  });

  it('still names a person nobody wrote a page for', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith('/arbitrary/resources/search?')
        ? json([])
        : new Response('', { status: 404 })
    );
    await expect(loadPersonByName('  Jane   Doe ')).resolves.toEqual({
      status: 'ok',
      data: { displayName: 'Jane Doe', bio: '' },
    });
  });
});
