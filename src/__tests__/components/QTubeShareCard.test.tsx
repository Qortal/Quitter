import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'Carol' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  hashWordWithoutPublicSalt: async () => 'ggyhmFrFgwxipY1YMKUd',
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
}));

import { QTubeShareCard } from '../../components/qtube/QTubeShareCard';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import { parseQTubeShareLink } from '../../utils/qtubeShareLinks';
import { resetQTubeShareData } from '../../utils/qtubeShareData';
import { resetFetchPublishJson } from '../../utils/fetchPublishJson';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';

const GENTLEMEN = 'qtube_vid_the-gentlemen_j8rWjB_metadata';
const SEVERANCE = 'qtube_playlist_severance_dewfcG_metadata';
const FUTURE_MAN = 'qtube_playlist_future-man-season-3_61KCnO';
const RATING = 'subscreen_rating_e1577d0560a236da';

// The node: documents by service/name/identifier, as the URL has them.
let docs: Record<string, unknown> = {};
let names: Record<string, Record<string, unknown>> = {};
let ratings: unknown[] = [];

const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith('/names/')) {
    const name = names[decodeURIComponent(url.slice(7)).toLowerCase()];
    return name ? Response.json(name) : new Response('', { status: 404 });
  }
  if (url.startsWith('/arbitrary/resources/search?')) {
    const params = new URLSearchParams(url.split('?')[1]);
    const identifier = params.get('identifier') || '';
    if (
      identifier === RATING &&
      params.get('mode') === 'ALL' &&
      !params.get('name')
    ) {
      return Response.json(ratings);
    }
    const held = Object.keys(docs).filter((key) =>
      key.endsWith(`/${identifier}`)
    );
    return Response.json(
      held.map((key) => ({
        name: decodeURIComponent(key.split('/')[1]),
        identifier,
        size: 500,
      }))
    );
  }
  const doc = docs[url.replace('/arbitrary/', '')];
  return doc === undefined
    ? new Response('', { status: 404 })
    : Response.json(doc);
});

const qortalRequest = vi.fn(async (request: { action: string }) =>
  request.action === 'SEARCH_QDN_RESOURCES' ? [] : true
);

function renderCard(url: string, onDismiss = vi.fn()) {
  const link = parseQTubeShareLink(url);
  if (!link) throw new Error(`not a share link: ${url}`);
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <QTubeShareCard link={link} onDismiss={onDismiss} />
      </ThemeProvider>
    </Wrapper>
  );
  return onDismiss;
}

/** No card ever shows these, whatever is missing. */
function expectClean() {
  const text = document.body.textContent || '';
  expect(text).not.toMatch(/undefined|null|NaN|\[object/);
}

beforeEach(() => {
  docs = {};
  names = {};
  ratings = [];
  fetchMock.mockClear();
  qortalRequest.mockClear();
  resetQTubeShareData();
  resetFetchPublishJson();
  resetTqc1Cache();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('qortalRequest', qortalRequest);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('film card', () => {
  const URL = `qortal://APP/Q-Tube/title/DOCUMENT/Stonecrow/${GENTLEMEN}`;

  it('shows the film, its rating, and its description as plain text', async () => {
    docs[`DOCUMENT/Stonecrow/${GENTLEMEN}`] = {
      title: 'The Gentlemen',
      category: 1,
      subcategory: 102,
      duration: 6780,
      quality: 1080,
      htmlDescription:
        '<p>An <b>American</b> expat <img src=x onerror="alert(1)">builds an empire.</p>',
    };
    ratings = [
      {
        name: 'a',
        identifier: RATING,
        created: 2,
        size: 90,
        metadata: { description: 'score:8' },
      },
      {
        name: 'b',
        identifier: RATING,
        created: 3,
        size: 90,
        metadata: { description: 'score:7' },
      },
    ];
    renderCard(URL);

    const card = await screen.findByTestId('qtube-film-card');
    expect(await screen.findByText('The Gentlemen')).toBeInTheDocument();
    expect(card).toHaveTextContent('Film');
    const meta = screen.getByTestId('qtube-title-meta');
    for (const part of ['Stonecrow', 'Comedy', '1h 53m', '1080p']) {
      expect(meta).toHaveTextContent(part);
    }
    // The space before "/" is drawn, not written.
    expect(await screen.findByTestId('qtube-rating')).toHaveTextContent(
      /^7\.5\s?\/ 10 · 2 ratings$/
    );
    expect(card).toHaveTextContent('An American expat builds an empire.');
    expect(card.querySelector('b, img[src="x"]')).toBeNull();
    expectClean();

    fireEvent.click(screen.getByRole('button', { name: 'Watch on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: URL,
    });
  });

  it('leaves out a rating nobody gave, and lines it has no data for', async () => {
    docs[`DOCUMENT/Stonecrow/${GENTLEMEN}`] = {
      title: 'The Gentlemen',
      category: 1,
    };
    renderCard(URL);
    expect(await screen.findByText('The Gentlemen')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(RATING))
    );
    expect(screen.queryByTestId('qtube-rating')).toBeNull();
    // Only the channel: no genre, length or quality to show.
    expect(screen.getByTestId('qtube-title-meta')).toHaveTextContent(
      /^Stonecrow$/
    );
    expect(screen.queryByTestId('qtube-episode')).toBeNull();
    expect(screen.queryByTestId('qtube-start')).toBeNull();
    expectClean();
  });

  it('says so when the film is gone, and still opens it', async () => {
    renderCard(URL);
    expect(
      await screen.findByText('This film was removed, or it isn’t on QDN.')
    ).toBeInTheDocument();
    expect(screen.queryByText(GENTLEMEN)).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Watch on Q-Tube' })
    ).toBeEnabled();
    expectClean();
  });

  it('loads nothing until it is near the screen', async () => {
    const observer = fakeIntersectionObserver();
    try {
      docs[`DOCUMENT/Stonecrow/${GENTLEMEN}`] = {
        title: 'The Gentlemen',
        category: 1,
      };
      renderCard(URL);
      const root = screen.getByTestId('qtube-title-card');
      expect(screen.getByTestId('qtube-film-card')).toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(observer.optionsFor(root)[0]?.rootMargin).toBe('300px');
      observer.report(root, true);
      expect(await screen.findByText('The Gentlemen')).toBeInTheDocument();
    } finally {
      observer.restore();
    }
  });
});

describe('series and TV series cards', () => {
  it('shows a series at the episode it was shared at', async () => {
    const url = `qortal://APP/Q-Tube/title/PLAYLIST/Q-Tube%20TV/${SEVERANCE}?episode=3`;
    docs[`PLAYLIST/Q-Tube%20TV/${SEVERANCE}`] = {
      title: 'Severance',
      category: 2,
      videos: [
        { name: 'Q-Tube TV', identifier: 'qtube_vid_e1_metadata' },
        { name: 'Q-Tube TV', identifier: 'qtube_vid_e2_metadata' },
        { name: 'Q-Tube TV', identifier: 'qtube_vid_e3_metadata' },
        { name: 'Q-Tube TV', identifier: 'qtube_vid_e4_metadata' },
      ],
    };
    docs['DOCUMENT/Q-Tube%20TV/qtube_vid_e4_metadata'] = {
      title: 'The We We Are',
    };
    renderCard(url);
    const card = await screen.findByTestId('qtube-series-card');
    expect(await screen.findByText('Severance')).toBeInTheDocument();
    expect(card).toHaveTextContent('Series');
    expect(card).toHaveTextContent('4 episodes');
    const episode = await screen.findByTestId('qtube-episode');
    await waitFor(() => expect(episode).toHaveTextContent('The We We Are'));
    expect(episode).toHaveTextContent('Shared at episode 4');
    fireEvent.click(screen.getByRole('button', { name: 'Watch on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: url,
    });
    expectClean();
  });

  it('names a TV series from its link, with no ID and no empty box', async () => {
    renderCard(
      'qortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_theoffice'
    );
    const card = await screen.findByTestId('qtube-tv-series-card');
    expect(card).toHaveTextContent('TV series on Q-Tube');
    expect(card).not.toHaveTextContent('subscreen_series_theoffice');
    expect(card).not.toHaveTextContent('theoffice');
    expectClean();
  });

  it('shows a Subscreen link as Subscreen’s, opening Subscreen', async () => {
    const url =
      'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_futureman?episode=0&title=Future%20Man&from=PLAYLIST%2FStonecrow%2Fqtube_playlist_future-man-season-3_61KCnO';
    docs[`PLAYLIST/Stonecrow/${FUTURE_MAN}`] = {
      title: 'Future Man – Season 3',
      image: 'data:image/png;base64,AAAA',
      videos: [],
    };
    renderCard(url);
    expect(await screen.findByText('Future Man')).toBeInTheDocument();
    // The poster from the playlist named in `from`.
    await waitFor(() =>
      expect(
        screen.getByTestId('qtube-poster').querySelector('img')
      ).toHaveAttribute('src', expect.stringMatching(/^(blob|data):/))
    );
    fireEvent.click(screen.getByRole('button', { name: 'Watch in Subscreen' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: url,
    });
    expectClean();
  });
});

describe('playlist card', () => {
  const URL = `qortal://APP/Q-Tube/playlist/Stonecrow/${FUTURE_MAN}`;

  it('shows the playlist with its first videos', async () => {
    docs[`PLAYLIST/Stonecrow/${FUTURE_MAN}`] = {
      title: 'Future Man – Season 3',
      videos: [1, 2, 3, 4].map((n) => ({
        name: 'Stonecrow',
        identifier: `qtube_vid_fm${n}_metadata`,
      })),
    };
    for (const n of [1, 2, 3, 4]) {
      docs[`DOCUMENT/Stonecrow/qtube_vid_fm${n}_metadata`] = {
        title: `Episode ${n}`,
        duration: 1500,
      };
    }
    renderCard(URL);
    const card = await screen.findByTestId('qtube-playlist-card');
    expect(
      await screen.findByText('Future Man – Season 3')
    ).toBeInTheDocument();
    expect(card).toHaveTextContent('Stonecrow');
    expect(card).toHaveTextContent('4 videos');
    await waitFor(() =>
      expect(screen.getAllByTestId('qtube-playlist-row')).toHaveLength(3)
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: URL,
    });
    expectClean();
  });

  it('says so when the playlist is gone', async () => {
    renderCard(URL);
    expect(
      await screen.findByText('This playlist was removed, or it isn’t on QDN.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open on Q-Tube' })
    ).toBeEnabled();
    expectClean();
  });
});

describe('channel card', () => {
  it('shows the channel with its counts', async () => {
    names['simon james'] = {
      name: 'Simon James',
      registered: 1_620_000_000_000,
    };
    docs['DOCUMENT/Simon%20James/qtube_channel_description'] = {
      description: 'Films and <b>more</b>',
    };
    renderCard('qortal://APP/Q-Tube/channel/Simon%20James');
    const card = await screen.findByTestId('qtube-channel-card');
    expect(card).toHaveTextContent('Simon James');
    expect(await screen.findByText('On Qortal since 2021')).toBeInTheDocument();
    expect(await screen.findByText('Films and more')).toBeInTheDocument();
    expectClean();
  });

  it('says so when nobody registered the name', async () => {
    const onDismiss = renderCard('qortal://APP/Q-Tube/channel/Nobody%20Here');
    expect(
      await screen.findByText('This channel’s name isn’t registered on Qortal.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open channel on Q-Tube' })
    ).toBeEnabled();
    expectClean();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe('person card', () => {
  it('shows a person nobody wrote a page for by name, with initials', async () => {
    renderCard('qortal://APP/Q-Tube/people/Matt%20Damon');
    const card = await screen.findByTestId('qtube-person-card');
    expect(card).toHaveTextContent('Matt Damon');
    expect(card).toHaveTextContent('In films and series on Q-Tube');
    await waitFor(() => expect(card).toHaveTextContent('MD'));
    fireEvent.click(
      screen.getByRole('button', { name: 'See films and series on Q-Tube' })
    );
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Q-Tube/people/Matt%20Damon',
    });
    expectClean();
  });
});

describe('the new Q-Tube’s cards', () => {
  const ALBUM = 'qshare_file_live-set_CYaycl_metadata';
  const file = (id: string, filename: string, mimetype: string) => ({
    name: 'Test Name',
    service: 'FILE',
    identifier: id,
    filename,
    mimetype,
    size: 1024 * 1024,
  });

  it('shows an album at the song it was shared at, without its other files', async () => {
    docs[`DOCUMENT/Test%20Name/${ALBUM}`] = {
      title: 'Live Set',
      files: [
        file('qshare_file_1', 'First Song.mp3', 'audio/mpeg'),
        file('qshare_file_2', 'Second Song.mp3', 'audio/mpeg'),
        file('qshare_file_3', 'cover.jpg', 'image/jpeg'),
      ],
    };
    const url = `qortal://APP/NewPipe/music/album/Test%20Name/${ALBUM}/qshare_file_2`;
    renderCard(url);
    const card = await screen.findByTestId('qtube-album-card');
    expect(await screen.findByText('Live Set')).toBeInTheDocument();
    expect(card).toHaveTextContent('2 songs');
    expect(card).not.toHaveTextContent('cover');
    expect(screen.getByTestId('qtube-shared-at')).toHaveTextContent(
      'Shared at Second Song'
    );
    // It opens in the app its link names.
    fireEvent.click(screen.getByRole('button', { name: 'Listen on NewPipe' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: url,
    });
    expectClean();
  });

  it('says so when an album or a song is gone', async () => {
    renderCard(`qortal://APP/NewPipe/music/album/a/${ALBUM}`);
    expect(await screen.findByTestId('qtube-missing')).toHaveTextContent(
      'This album was removed'
    );
    expectClean();
  });

  it('shows a SubWire episode of only sound, with its show notes', async () => {
    const id = '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-abc-v1';
    const episode = {
      type: 'episode',
      title: 'Night Talk 1',
      name: 'a',
      content: '**Hello** and welcome.',
      media: [{ name: 'a', identifier: 'sound', mimeType: 'audio/mpeg' }],
    };
    const sound = {
      title: 'Night Talk 1',
      audioReference: { name: 'a', service: 'AUDIO', identifier: 'file' },
    };
    qortalRequest.mockImplementation((async (request: {
      action: string;
      identifier?: string;
    }) =>
      request.action === 'FETCH_QDN_RESOURCE'
        ? request.identifier === id
          ? episode
          : sound
        : []) as never);
    renderCard(`qortal://APP/NewPipe/podcasts/video/a/${id}?t=65`);
    const card = await screen.findByTestId('qtube-episode-card');
    await waitFor(() => expect(card).toHaveTextContent('Night Talk 1'));
    expect(card).toHaveTextContent('Hello and welcome.');
    expect(card).toHaveTextContent('Shared at 1:05');
    expect(card.querySelector('audio')).toBeTruthy();
    expectClean();
  });

  it('plays the songs a playlist has, and counts them', async () => {
    docs['PLAYLIST/a/qtube_playlist_mix'] = {
      title: 'My mix',
      videos: [],
      songs: [1, 2].map((n) => ({
        at: 0,
        service: 'AUDIO',
        name: 'a',
        identifier: `earbump_song_${n}`,
        title: `Tune ${n}`,
        artist: 'Jane',
        source: 'earbump',
      })),
    };
    renderCard('qortal://APP/NewPipe/playlist/a/qtube_playlist_mix');
    const card = await screen.findByTestId('qtube-playlist-card');
    expect(await screen.findByText('My mix')).toBeInTheDocument();
    expect(card).toHaveTextContent('2 songs');
    expect(card).toHaveTextContent('Tune 2 · Jane');
    expectClean();
  });

  it('says what a page of Music is', () => {
    renderCard('qortal://APP/Q-Tube/music/artist/jane%20doe');
    const card = screen.getByTestId('qtube-page-card');
    expect(card).toHaveTextContent('Jane Doe');
    expect(card).toHaveTextContent('Songs and albums by this artist');
    expect(
      screen.getByRole('button', { name: 'Open on Q-Tube' })
    ).toBeInTheDocument();
  });
});
