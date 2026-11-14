import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countQShareShares,
  parseQShareCollection,
  qshareCollectionPlace,
  qshareFolderLink,
  qshareItemCover,
  qshareShareLink,
  qshareTitleFromIdentifier,
} from '../../utils/qshareCollections';
import {
  loadQShareCollection,
  loadQShareSharePreview,
  parseRichQAppLink,
  qshareFileUrl,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';
import { averageColor, heroWash } from '../../utils/coverTint';

const cover = (identifier: string) => ({
  service: 'THUMBNAIL',
  name: 'Simon James',
  identifier,
});
const share = (identifier: string, name = 'Simon James') => ({
  name,
  identifier,
});

// Trimmed from "My Grand Music Collection" by Simon James, as published.
const music = {
  space: 'music',
  version: 1,
  title: 'My Grand Music Collection',
  description: 'Music and Podcasts that are the soundtrack of my life!',
  items: [],
  created: 1792622690407,
  updated: 1793728187223,
  cover: cover('qshare_cover_5wo4sb1m'),
  folders: [
    {
      id: '048lrb',
      title: 'Albums',
      description: '8 shares · 167 tracks',
      cover: cover('qshare_cover_2tqi8f2j'),
      items: [],
      folders: [
        {
          id: 'q0lesm',
          title: 'Arctic Monkeys',
          description: '3 shares · 36 tracks',
          cover: cover('qshare_cover_0bxk0ze2'),
          items: [
            share('qshare_file_arctic-monkeys-whatever-people_fGEkXw_metadata'),
            share('qshare_file_arctic-monkeys-favourite-worst_aUR759_metadata'),
            share('qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata'),
          ],
          folders: [],
        },
        {
          id: 'n2uxtq',
          title: 'Pink Floyd',
          description: '1 share · 10 tracks',
          cover: cover('qshare_cover_tf3lpdpf'),
          items: [
            share('qshare_file_pink-floyd-the-dark-side-of-th_PUycPR_metadata'),
            // The same album again, in the next folder: counted once.
            share('qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata'),
          ],
          folders: [],
        },
      ],
    },
    {
      id: 'jazz01',
      title: 'Jazz & Swing',
      description: '',
      items: [share('qshare_file_jazz_aaaaaa_metadata')],
      folders: [],
    },
  ],
};

describe('parseQShareCollection', () => {
  it('reads a collection with folders, covers and its look', () => {
    const collection = parseQShareCollection(JSON.stringify(music));
    expect(collection).toMatchObject({
      title: 'My Grand Music Collection',
      space: 'music',
      cover: { name: 'Simon James', identifier: 'qshare_cover_5wo4sb1m' },
      deleted: false,
      copiedFrom: null,
      updated: 1793728187223,
    });
    expect(collection?.folders.map((folder) => folder.title)).toEqual([
      'Albums',
      'Jazz & Swing',
    ]);
    expect(collection?.folders[0].folders[0].items).toHaveLength(3);
    expect(collection?.folders[1].cover).toBeNull();
  });

  it('drops what is not a collection, and bad entries inside one', () => {
    expect(parseQShareCollection('D')).toBeNull();
    expect(parseQShareCollection({ title: 'x', items: [] })).toBeNull();
    expect(parseQShareCollection({ version: 1, title: 'x' })).toBeNull();
    const collection = parseQShareCollection({
      version: 1,
      title: 'Mixed',
      items: [
        share('qshare_file_a_1_metadata'),
        share('qshare_file_a_1_metadata'),
        { name: '', identifier: 'x' },
        42,
      ],
      cover: { service: 'IMAGE', name: 'Simon James', identifier: 'x' },
      space: 'theatre',
      folders: [
        { id: 'a', title: 'One', items: [] },
        { id: 'a', title: 'Same id', items: [] },
        { title: 'No id', items: [] },
      ],
    });
    expect(collection?.items).toHaveLength(1);
    expect(collection?.cover).toBeNull();
    // A look from a later version shows as the standard card.
    expect(collection?.space).toBe('standard');
    expect(collection?.folders.map((folder) => folder.title)).toEqual(['One']);
  });

  it('reads item covers with their shape, deletes and copies', () => {
    const collection = parseQShareCollection({
      version: 1,
      title: 'Video test',
      items: [share('qshare_file_film_1_metadata', 'Stonecrow')],
      space: 'cinema',
      deleted: true,
      copiedFrom: {
        name: 'bob',
        identifier: 'qshare_collection_films_abc123',
        title: 'Films',
      },
      itemCovers: [
        {
          ...share('qshare_file_film_1_metadata', 'Stonecrow'),
          cover: cover('qshare_cover_poster01'),
          shape: 'portrait',
        },
        {
          ...share('qshare_file_film_2_metadata'),
          cover: cover('qshare_cover_still002'),
          shape: 'round',
        },
      ],
    });
    expect(collection).toMatchObject({
      deleted: true,
      copiedFrom: { name: 'bob', title: 'Films' },
    });
    expect(
      qshareItemCover(
        collection!,
        share('qshare_file_film_1_metadata', 'Stonecrow')
      )
    ).toMatchObject({
      cover: { identifier: 'qshare_cover_poster01' },
      shape: 'portrait',
    });
    // An unknown shape is dropped, the cover kept.
    expect(collection?.itemCovers[1]).not.toHaveProperty('shape');
  });
});

describe('qshareCollectionPlace', () => {
  const collection = parseQShareCollection(music)!;

  it('counts the shares of the collection and every folder once', () => {
    expect(qshareCollectionPlace(collection)).toMatchObject({
      folder: null,
      trail: [],
      title: 'My Grand Music Collection',
      shareCount: 5,
    });
    expect(countQShareShares(collection.folders[0])).toBe(4);
  });

  it('opens a folder deep in the tree, with the way to it', () => {
    expect(qshareCollectionPlace(collection, 'n2uxtq')).toMatchObject({
      title: 'Pink Floyd',
      trail: ['My Grand Music Collection', 'Albums'],
      cover: { identifier: 'qshare_cover_tf3lpdpf' },
      shareCount: 2,
    });
    expect(qshareCollectionPlace(collection, 'gone00')).toBeNull();
  });
});

describe('Q-Share links', () => {
  it('writes the app as linked, with names encoded', () => {
    expect(qshareShareLink('Q-Share+', share('qshare_file_x_1_metadata'))).toBe(
      'qortal://APP/Q-Share+/share/Simon%20James/qshare_file_x_1_metadata'
    );
    expect(
      qshareFolderLink(
        'Q-Share',
        share('qshare_collection_my-grand-music-collection_r6z7n6'),
        'n2uxtq'
      )
    ).toBe(
      'qortal://APP/Q-Share/collection/Simon%20James/qshare_collection_my-grand-music-collection_r6z7n6/folder/n2uxtq'
    );
  });

  it('reads collection and folder links of Q-Share, and old Q-Share+ ones as Q-Share', () => {
    const url =
      'qortal://APP/Q-Share+/collection/Simon%20James/qshare_collection_my-grand-music-collection_r6z7n6';
    const merged = url.replace('Q-Share+', 'Q-Share');
    expect(parseRichQAppLink(url)).toEqual({
      kind: 'qshare-collection',
      url: merged,
      app: 'Q-Share',
      name: 'Simon James',
      identifier: 'qshare_collection_my-grand-music-collection_r6z7n6',
      folderId: null,
    });
    expect(parseRichQAppLink(`${url}/folder/n2uxtq.`)).toMatchObject({
      folderId: 'n2uxtq',
    });
    expect(parseRichQAppLink(merged)).toMatchObject({
      kind: 'qshare-collection',
      url: merged,
      app: 'Q-Share',
    });
    // Hub never decodes %2B, but the link still names Q-Share+.
    expect(
      parseRichQAppLink(url.replace('Q-Share+', 'Q-Share%2B'))
    ).toMatchObject({ url: merged, app: 'Q-Share' });
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Share+/collection/Simon%20James/qtube_playlist_x'
      )
    ).toBeNull();
  });

  it('reads Q-Share+ share and channel links as Q-Share ones', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/Q-Share+/share/Simon%20James/qshare_file_x_1_metadata'
      )
    ).toMatchObject({
      kind: 'qshare-share',
      url: 'qortal://APP/Q-Share/share/Simon%20James/qshare_file_x_1_metadata',
      app: 'Q-Share',
    });
    expect(
      parseRichQAppLink('qortal://APP/Q-Share+/channel/Simon%20James')
    ).toMatchObject({
      kind: 'qshare-channel',
      url: 'qortal://APP/Q-Share/channel/Simon%20James',
      app: 'Q-Share',
    });
    expect(parseRichQAppLink('qortal://APP/qshare/channel/bob')).toMatchObject({
      app: 'Q-Share',
    });
  });

  it('makes a title from an identifier', () => {
    expect(
      qshareTitleFromIdentifier(
        'qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata'
      )
    ).toBe('arctic monkeys am 2013');
    expect(qshareTitleFromIdentifier('qshare_file__x_metadata')).toBe(
      'Shared file'
    );
  });
});

describe('collection loaders', () => {
  const fetchMock = vi.fn();
  const reply = (body: string, ok = true) => ({
    ok,
    text: async () => body,
    json: async () => JSON.parse(body),
  });

  beforeEach(() => {
    resetRichQAppCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a collection once for every card that shows it', async () => {
    fetchMock.mockResolvedValue(reply(JSON.stringify(music)));
    const [first, second] = await Promise.all([
      loadQShareCollection(
        'Simon James',
        'qshare_collection_my-grand-music-collection_r6z7n6'
      ),
      loadQShareCollection(
        'Simon James',
        'qshare_collection_my-grand-music-collection_r6z7n6'
      ),
    ]);
    expect(first?.space).toBe('music');
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/arbitrary/DOCUMENT/Simon%20James/qshare_collection_my-grand-music-collection_r6z7n6'
    );
  });

  it("reads a share's title, files and Q-Share+ thumbnail in one request", async () => {
    fetchMock.mockResolvedValue(
      reply(
        JSON.stringify({
          title: 'Arctic Monkeys - AM (2013)',
          category: '3',
          subcategory: '301',
          files: [
            {
              filename: '01 - Do I Wanna Know.mp3',
              identifier: 'qshare_file_am_Ubvgxw',
              name: 'Simon James',
              service: 'FILE',
              mimetype: 'audio/mpeg',
              size: 10953877,
            },
            {
              filename: 'cover.png',
              identifier: 'secret',
              name: 'Simon James',
              service: 'DOCUMENT_PRIVATE',
              mimetype: 'image/png',
              size: 10,
            },
          ],
          thumbnail: {
            service: 'THUMBNAIL',
            name: 'Simon James',
            identifier: 'qshare_thumb_am_Acdu1K',
          },
        })
      )
    );
    const preview = await loadQShareSharePreview(
      'Simon James',
      'qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata'
    );
    expect(preview).toMatchObject({
      title: 'Arctic Monkeys - AM (2013)',
      category: 'Audio › Music',
      thumbnail: '/arbitrary/THUMBNAIL/Simon%20James/qshare_thumb_am_Acdu1K',
    });
    expect(qshareFileUrl(preview!.files[0])).toBe(
      '/arbitrary/FILE/Simon%20James/qshare_file_am_Ubvgxw'
    );
    // A file that names another service gets no link.
    expect(qshareFileUrl(preview!.files[1])).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('leaves out a share removed from QDN', async () => {
    fetchMock.mockResolvedValue(reply('D'));
    await expect(
      loadQShareSharePreview('Simon James', 'qshare_file_gone_1_metadata')
    ).resolves.toBeNull();
    fetchMock.mockResolvedValue(
      reply(JSON.stringify({ title: 'deleted', files: [] }))
    );
    await expect(
      loadQShareSharePreview('Simon James', 'qshare_file_gone_2_metadata')
    ).resolves.toBeNull();
  });
});

describe('cover tint', () => {
  it('averages the opaque pixels', () => {
    expect(averageColor([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0])).toBe(
      'rgb(128, 0, 128)'
    );
    expect(averageColor([1, 2, 3, 0])).toBeNull();
  });

  it('washes as strongly as the text still reads', () => {
    const wash = heroWash('rgb(200, 30, 30)', '#ffffff', [
      'rgba(0, 0, 0, 0.87)',
      'rgba(0, 0, 0, 0.6)',
    ]);
    expect(wash).toMatch(/^rgb\(/);
    expect(wash).not.toBe('rgb(255, 255, 255)');
    expect(heroWash('var(--x)', '#ffffff', ['#000000'])).toBeNull();
  });
});
