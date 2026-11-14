import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetRichQAppCache } from '../../utils/qappRichLinks';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const qortalRequest = vi.fn();
const fetchMock = vi.fn();
const resources = new Map<string, string>();

const OWNER = 'Simon%20James';
const cover = (identifier: string) => ({
  service: 'THUMBNAIL',
  name: 'Simon James',
  identifier,
});
const item = (identifier: string, name = 'Simon James') => ({
  name,
  identifier,
});

function publish(name: string, identifier: string, body: unknown) {
  resources.set(
    `/arbitrary/DOCUMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`,
    typeof body === 'string' ? body : JSON.stringify(body)
  );
}

function collectionLink(identifier: string, app = 'Q-Share+', folder = '') {
  return `qortal://APP/${app}/collection/${OWNER}/${identifier}${folder ? `/folder/${folder}` : ''}`;
}

function renderPost(text: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={text} />
    </ThemeProvider>
  );
}

const audio = (filename: string, identifier: string) => ({
  filename,
  identifier,
  name: 'Simon James',
  service: 'FILE',
  mimetype: 'audio/mpeg',
  size: 9_000_000,
});

beforeEach(() => {
  resetRichQAppCache();
  resources.clear();
  qortalRequest.mockReset();
  qortalRequest.mockResolvedValue(true);
  (
    globalThis as unknown as { qortalRequest: typeof qortalRequest }
  ).qortalRequest = qortalRequest;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const body = resources.get(url);
    return {
      ok: body !== undefined,
      text: async () => body ?? '{"error":401}',
      json: async () => JSON.parse(body ?? 'null'),
    };
  });
  vi.stubGlobal('fetch', fetchMock);

  publish('Simon James', 'qshare_collection_my-grand-music-collection_r6z7n6', {
    space: 'music',
    version: 1,
    title: 'My Grand Music Collection',
    description: 'Music and Podcasts that are the soundtrack of my life!',
    items: [],
    created: 1,
    updated: 2,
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
            description: '',
            cover: cover('qshare_cover_0bxk0ze2'),
            items: [
              item('qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata'),
              item(
                'qshare_file_arctic-monkeys-favourite-worst_aUR759_metadata'
              ),
            ],
            folders: [],
          },
        ],
      },
      { id: 'clas01', title: 'Classical Music', items: [], folders: [] },
      { id: 'elec01', title: 'Electronic', items: [], folders: [] },
    ],
  });
  publish('Simon James', 'qshare_file_arctic-monkeys-am-2013_ANHFh9_metadata', {
    title: 'Arctic Monkeys - AM (2013)',
    files: [
      audio('01 - Do I Wanna Know.mp3', 'qshare_file_am_1'),
      audio('02 - R U Mine.mp3', 'qshare_file_am_2'),
      audio('03 - One for the Road.mp3', 'qshare_file_am_3'),
      audio('04 - Arabella.mp3', 'qshare_file_am_4'),
    ],
    thumbnail: cover('qshare_thumb_am'),
  });
  publish(
    'Simon James',
    'qshare_file_arctic-monkeys-favourite-worst_aUR759_metadata',
    {
      title: 'Favourite Worst Nightmare',
      files: [
        audio('01 - Brianstorm.mp3', 'qshare_file_fwn_1'),
        audio('02 - Teddy Picker.mp3', 'qshare_file_fwn_2'),
        audio('03 - D Is for Dangerous.mp3', 'qshare_file_fwn_3'),
      ],
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Q-Share collection cards', () => {
  it('draws a Music collection with its albums as sleeves that open their folders', async () => {
    renderPost(
      `My music ${collectionLink('qshare_collection_my-grand-music-collection_r6z7n6')}`
    );
    const card = await screen.findByTestId('qshare-collection-card');
    await within(card).findByTestId('qshare-collection-music');
    // An old Q-Share+ link shows and opens as Q-Share, the app it became.
    expect(within(card).getByText('Q-Share')).toBeInTheDocument();
    expect(within(card).queryByText('Q-Share+')).not.toBeInTheDocument();
    expect(within(card).getByText('Music collection')).toBeInTheDocument();
    expect(
      within(card).getByText('My Grand Music Collection')
    ).toBeInTheDocument();
    // Said once, under the title: the footer leaves it to the look.
    expect(within(card).getAllByText('3 folders · 2 shares')).toHaveLength(1);
    const tiles = within(card).getByTestId('qshare-collection-tiles');
    expect(
      within(tiles)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['Albums', 'Classical Music', 'Electronic']);
    // A folder's own cover is its sleeve, asked for without holding the node.
    expect(
      tiles
        .querySelector('img[src*="qshare_cover_2tqi8f2j"]')
        ?.getAttribute('src')
    ).toBe(
      '/arbitrary/THUMBNAIL/Simon%20James/qshare_cover_2tqi8f2j?async=true'
    );

    fireEvent.click(within(tiles).getByRole('button', { name: 'Albums' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink:
        'qortal://APP/Q-Share/collection/Simon%20James/qshare_collection_my-grand-music-collection_r6z7n6/folder/048lrb',
    });
    // The root holds folders only: there is nothing to play here.
    expect(
      within(card).queryByTestId('qshare-collection-player')
    ).not.toBeInTheDocument();
    // Nothing but the collection itself was read.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("plays a folder's first tracks right in the post", async () => {
    renderPost(
      collectionLink(
        'qshare_collection_my-grand-music-collection_r6z7n6',
        'Q-Share+',
        'q0lesm'
      )
    );
    const card = await screen.findByTestId('qshare-collection-card');
    expect(within(card).getByText('Music folder')).toBeInTheDocument();
    expect(
      await within(card).findByText('My Grand Music Collection › Albums')
    ).toBeInTheDocument();
    const player = await within(card).findByTestId('qshare-collection-player');
    // Five of the seven tracks, the rest left to Q-Share.
    expect(
      within(player).getAllByText('Do I Wanna Know').length
    ).toBeGreaterThan(0);
    expect(within(player).getByText('Brianstorm')).toBeInTheDocument();
    expect(within(player).queryByText('Teddy Picker')).not.toBeInTheDocument();
    expect(
      within(player).getByText('+2 more tracks in Q-Share')
    ).toBeInTheDocument();
    expect(
      within(card).getByRole('button', { name: /Open folder/ })
    ).toBeInTheDocument();
  });

  it('opens the collection in Q-Share once Q-Share+ is merged into it', async () => {
    const url = collectionLink(
      'qshare_collection_my-grand-music-collection_r6z7n6',
      'Q-Share'
    );
    renderPost(url);
    const card = await screen.findByTestId('qshare-collection-card');
    await within(card).findByTestId('qshare-collection-music');
    expect(within(card).getByText('Q-Share')).toBeInTheDocument();
    fireEvent.click(
      within(card).getByRole('button', { name: /Open collection/ })
    );
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: url,
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Electronic' }));
    expect(qortalRequest).toHaveBeenLastCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink:
        'qortal://APP/Q-Share/collection/Simon%20James/qshare_collection_my-grand-music-collection_r6z7n6/folder/elec01',
    });
  });

  it('draws Cinema as posters, a vertical cover whole on a blur of itself', async () => {
    publish('Simon James', 'qshare_collection_video-test_uayfdc', {
      version: 1,
      title: 'Video test',
      description: 'Video collection test',
      items: [
        item('qshare_file_roswell-the-rising-sun_OBCrZ3_metadata', 'Stonecrow'),
        item('qshare_file_prophecy-watchers_2OEoWh_metadata', 'PixelMage'),
      ],
      cover: cover('qshare_cover_b51asgxq'),
      space: 'cinema',
      itemCovers: [
        {
          ...item(
            'qshare_file_roswell-the-rising-sun_OBCrZ3_metadata',
            'Stonecrow'
          ),
          cover: cover('qshare_cover_poster01'),
          shape: 'portrait',
        },
      ],
    });
    publish('Stonecrow', 'qshare_file_roswell-the-rising-sun_OBCrZ3_metadata', {
      title: 'Roswell & the Rising Sun',
      files: [{ filename: 'roswell.mp4', mimetype: 'video/mp4', size: 3 }],
    });
    renderPost(collectionLink('qshare_collection_video-test_uayfdc'));
    const card = await screen.findByTestId('qshare-collection-card');
    await within(card).findByTestId('qshare-collection-cinema');
    expect(within(card).getByText('Now showing')).toBeInTheDocument();
    const tiles = within(card).getByTestId('qshare-collection-tiles');
    const roswell = await within(tiles).findByRole('button', {
      name: 'Roswell & the Rising Sun',
    });
    expect(
      roswell.querySelectorAll('img[src*="qshare_cover_poster01"]')
    ).toHaveLength(2);
    // The node can't serve this one: its poster says what it is from its id.
    expect(
      await within(tiles).findByRole('button', { name: 'prophecy watchers' })
    ).toBeInTheDocument();
  });

  it('shelves Library books in the covers their owner chose', async () => {
    publish('Simon James', 'qshare_collection_library-test_5djcnv', {
      version: 1,
      title: "Simon's Library",
      description: 'My Library Collection',
      items: [item('qshare_file_disaster-cycle-commentary_1bUN9E_metadata')],
      space: 'library',
      itemCovers: [
        {
          ...item('qshare_file_disaster-cycle-commentary_1bUN9E_metadata'),
          cover: cover('qshare_cover_r2du0qrz'),
        },
      ],
    });
    publish(
      'Simon James',
      'qshare_file_disaster-cycle-commentary_1bUN9E_metadata',
      {
        title: 'Disaster Cycle Commentary',
        files: [
          { filename: 'commentary.pdf', mimetype: 'application/pdf', size: 3 },
        ],
      }
    );
    renderPost(collectionLink('qshare_collection_library-test_5djcnv'));
    const card = await screen.findByTestId('qshare-collection-card');
    await within(card).findByTestId('qshare-collection-library');
    expect(within(card).getByText('Library')).toBeInTheDocument();
    const book = await within(card).findByRole('button', {
      name: 'Disaster Cycle Commentary',
    });
    expect(book.querySelector('img')?.getAttribute('src')).toBe(
      '/arbitrary/THUMBNAIL/Simon%20James/qshare_cover_r2du0qrz?async=true'
    );
    // The cloth under the cover carries the title, for while it loads.
    expect(
      within(book).getByText('Disaster Cycle Commentary')
    ).toBeInTheDocument();
  });

  it('hangs Album pictures small enough for a card, and mounts for the rest', async () => {
    publish('Simon James', 'qshare_collection_gallery-test_x7zv7u', {
      version: 1,
      title: 'Gallery Test',
      description: 'Photo gallery test',
      items: [
        item('qshare_file_sticker_2Cpi3z_metadata', 'ThanksToZen'),
        item('qshare_file_10-commandments_DHK2d3_metadata'),
        item('qshare_file_qr-sticker_a284eb_metadata'),
        item('qshare_file_plain-pdf_bbbbbb_metadata'),
      ],
      cover: cover('qshare_cover_zbpuivln'),
      space: 'album',
      itemCovers: [
        {
          ...item('qshare_file_qr-sticker_a284eb_metadata'),
          cover: cover('qshare_cover_qrcover1'),
        },
      ],
    });
    publish('ThanksToZen', 'qshare_file_sticker_2Cpi3z_metadata', {
      title: 'Censorship sticker',
      files: [
        {
          filename: 'sticker.png',
          identifier: 'qshare_file_sticker_png',
          name: 'ThanksToZen',
          service: 'FILE',
          mimetype: 'image/png',
          size: 194858,
        },
      ],
    });
    publish('Simon James', 'qshare_file_10-commandments_DHK2d3_metadata', {
      title: '10 Commandments of Health',
      files: [
        {
          filename: 'booklist.jpg',
          identifier: 'qshare_file_big',
          name: 'Simon James',
          service: 'FILE',
          mimetype: 'image/jpeg',
          size: 5_309_863,
        },
      ],
    });
    publish('Simon James', 'qshare_file_qr-sticker_a284eb_metadata', {
      title: 'QR Sticker',
      files: [
        { filename: 'sticker.pdf', mimetype: 'application/pdf', size: 3 },
      ],
    });
    publish('Simon James', 'qshare_file_plain-pdf_bbbbbb_metadata', {
      title: 'A plain PDF',
      files: [{ filename: 'plain.pdf', mimetype: 'application/pdf', size: 3 }],
    });
    renderPost(collectionLink('qshare_collection_gallery-test_x7zv7u'));
    const card = await screen.findByTestId('qshare-collection-card');
    await within(card).findByTestId('qshare-collection-album');
    const wall = within(card).getByTestId('qshare-collection-tiles');
    await waitFor(() =>
      expect(within(wall).getAllByRole('button')).toHaveLength(3)
    );
    const sticker = within(wall).getByRole('button', {
      name: 'Censorship sticker',
    });
    expect(sticker.querySelector('img')?.getAttribute('src')).toBe(
      '/arbitrary/FILE/ThanksToZen/qshare_file_sticker_png?async=true'
    );
    // 5 MB is too much for a card: its mount waits for Q-Share+.
    expect(
      within(wall)
        .getByRole('button', { name: '10 Commandments of Health' })
        .querySelector('img')
    ).toBeNull();
    // A PDF with a cover hangs among the photos, saying what it is.
    const pdf = within(wall).getByRole('button', { name: 'QR Sticker' });
    expect(within(pdf).getByText('PDF')).toBeInTheDocument();
    expect(
      within(wall).queryByRole('button', { name: 'A plain PDF' })
    ).not.toBeInTheDocument();
  });

  it('draws a collection without a look as the standard card', async () => {
    publish('Simon James', 'qshare_collection_q-apps_nf1gk1', {
      version: 1,
      title: 'Q-Apps',
      description: 'My Qapps',
      items: [],
      folders: [
        { id: 'f1', title: 'Tools', items: [item('qshare_file_t_1_metadata')] },
      ],
      copiedFrom: {
        name: 'bob',
        identifier: 'qshare_collection_apps_aaaaaa',
        title: 'Apps',
      },
    });
    renderPost(collectionLink('qshare_collection_q-apps_nf1gk1'));
    const card = await screen.findByTestId('qshare-collection-card');
    expect(await within(card).findByText('Q-Apps')).toBeInTheDocument();
    expect(within(card).getByText('Collection')).toBeInTheDocument();
    expect(within(card).getByText('copied from bob')).toBeInTheDocument();
    expect(
      within(within(card).getByTestId('qshare-collection-tiles')).getByRole(
        'button',
        { name: 'Tools' }
      )
    ).toBeInTheDocument();
  });

  it('says when a collection was deleted, or a folder is gone', async () => {
    publish('Simon James', 'qshare_collection_radio-zote-przeboje_7fqvgy', {
      version: 1,
      title: 'Radio Złote Przeboje',
      items: [],
      deleted: true,
    });
    const { unmount } = renderPost(
      collectionLink('qshare_collection_radio-zote-przeboje_7fqvgy')
    );
    expect(
      await screen.findByText(
        '“Radio Złote Przeboje” was deleted. Its shares are still on QDN.'
      )
    ).toBeInTheDocument();
    unmount();
    renderPost(
      collectionLink(
        'qshare_collection_my-grand-music-collection_r6z7n6',
        'Q-Share+',
        'gone00'
      )
    );
    expect(
      await screen.findByText(
        'This folder is no longer in “My Grand Music Collection”.'
      )
    ).toBeInTheDocument();
  });
});
