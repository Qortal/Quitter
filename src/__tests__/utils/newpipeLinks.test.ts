import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));

import {
  findQTubeLinks,
  parseQTubeChannelLink,
  parseQTubeLink,
  qtubeVideoAppLink,
} from '../../utils/qtubeLinks';
import {
  findQTubeShareLinks,
  parseQTubeShareLink,
  qtubeShareSubject,
  readQTubeStartTime,
} from '../../utils/qtubeShareLinks';
import { readQTubePlaylist, playlistCount } from '../../utils/qtubeShareData';

const VIDEO = 'qtube_vid_autumn-walk_a1B2c3_metadata';
const EPISODE = '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-9IJTN3Ox2INfgJV-v1';
const ALBUM = 'qshare_file_live-set_CYaycl_metadata';

describe.each(['Q-Tube', 'NewPipe'] as const)('%s links', (app) => {
  const at = (path: string) => `qortal://APP/${app}/${path}`;

  it('reads a video on each page that shows it', () => {
    for (const page of [
      'video',
      'music/video',
      'podcasts/video',
      'music/song',
    ]) {
      const url = at(`${page}/Test%20Name/${VIDEO}?t=90`);
      const ref = parseQTubeLink(url);
      expect(ref).toEqual({
        name: 'Test Name',
        identifier: VIDEO,
        service: 'DOCUMENT',
      });
      expect(findQTubeLinks(`See ${url}`)).toHaveLength(1);
      expect(qtubeVideoAppLink(url, ref!)).toBe(url);
      expect(parseQTubeShareLink(url)).toBeNull();
    }
  });

  it('reads a moment typed after an &, and opens it as a query', () => {
    const url = at(`video/Test%20Name/${VIDEO}&t=90`);
    const ref = parseQTubeLink(url)!;
    expect(ref.identifier).toBe(VIDEO);
    expect(readQTubeStartTime(url)).toBe(90);
    expect(qtubeVideoAppLink(url, ref)).toBe(url.replace('&', '?'));
  });

  it('keeps the app when a web link is turned into one', () => {
    const url = `https://qortal.link/APP/${app}/video/Test%20Name/${VIDEO}?t=5`;
    expect(qtubeVideoAppLink(url, parseQTubeLink(url)!)).toBe(
      at(`video/Test%20Name/${VIDEO}?t=5`)
    );
  });

  it('reads titles, playlists, channels and people', () => {
    expect(parseQTubeShareLink(at(`title/DOCUMENT/a/${VIDEO}`))).toMatchObject({
      kind: 'film',
      app,
      identifier: VIDEO,
    });
    // A film named by its file goes by the document beside it.
    expect(
      parseQTubeShareLink(at(`title/VIDEO/a/${VIDEO.replace('_metadata', '')}`))
    ).toMatchObject({ kind: 'film', app, identifier: VIDEO });
    expect(
      parseQTubeShareLink(at('title/PLAYLIST/a/qtube_playlist_x?episode=2'))
    ).toMatchObject({ kind: 'series', app, episode: 2 });
    expect(
      parseQTubeShareLink(at('playlist/a/qtube_playlist_x?i=1'))
    ).toMatchObject({ kind: 'playlist', app, index: 1 });
    expect(parseQTubeShareLink(at('people/Jane%20Doe'))).toMatchObject({
      kind: 'person',
      app,
      person: 'Jane Doe',
    });
    expect(parseQTubeChannelLink(at('channel/Test%20Name'))?.name).toBe(
      'Test Name'
    );
    expect(
      parseQTubeShareLink(at('channel/Test%20Name/playlists'))
    ).toMatchObject({ kind: 'channel', app, tab: 'playlists' });
  });

  it('reads songs, and albums with the song they were shared at', () => {
    expect(
      parseQTubeShareLink(at('music/song/a/earbump_song_x_1'))
    ).toMatchObject({
      kind: 'song',
      app,
      name: 'a',
      identifier: 'earbump_song_x_1',
    });
    expect(parseQTubeLink(at('music/song/a/earbump_song_x_1'))).toBeNull();
    expect(
      parseQTubeShareLink(at(`music/album/a%20b/${ALBUM}/qshare_file_one`))
    ).toMatchObject({
      kind: 'album',
      app,
      name: 'a b',
      identifier: ALBUM,
      track: 'qshare_file_one',
    });
  });

  it('reads an episode of only sound, with SubWire’s thread', () => {
    const url = at(`podcasts/video/Test%20Name/${EPISODE}?t=30`);
    expect(parseQTubeLink(url)).toBeNull();
    const link = parseQTubeShareLink(url)!;
    expect(link).toMatchObject({ kind: 'episode', app, identifier: EPISODE });
    expect(qtubeShareSubject(link)).toEqual({
      subject: `DOCUMENT:test name\n${EPISODE}`,
      publisher: 'Test Name',
    });
  });

  it.each([
    ['music', 'Music'],
    ['music/new', 'New music'],
    ['music/genre/hiphop', 'Hip-Hop'],
    ['music/artist/jane%20doe', 'Jane Doe'],
    ['music/search/blue%20sky', '“blue sky”'],
    ['music/videos', 'Music videos'],
    ['music/videos/rock', 'Rock music videos'],
    ['music/videos/all/blue', '“blue”'],
    ['podcasts', 'Podcasts'],
    ['podcasts/all/interviews', 'Interviews'],
    ['podcasts/all/12', 'Science'],
    ['podcasts/all/2003', 'Crypto'],
    ['podcasts/shows', 'Shows'],
    ['podcasts/show/Test%20Name', 'Test Name'],
    ['podcasts/show/Test%20Name/night%20talk', 'Night Talk'],
  ])('says what the page %s is', (path, title) => {
    expect(parseQTubeShareLink(at(path))).toMatchObject({
      kind: 'page',
      app,
      page: { title },
    });
  });

  it('leaves the app and pages it doesn’t know to the app’s card', () => {
    for (const path of ['', 'search?q=x', 'music/unknown', 'music/genre/x']) {
      expect(parseQTubeShareLink(at(path))).toBeNull();
    }
  });
});

it('finds links under both names in one text', () => {
  expect(
    findQTubeShareLinks(
      'qortal://APP/NewPipe/music/new and qortal://APP/Q-Tube/music/new'
    ).map((link) => link.app)
  ).toEqual(['NewPipe', 'Q-Tube']);
});

describe('a playlist with songs', () => {
  it('keeps the songs that can be played, beside its videos', () => {
    const playlist = readQTubePlaylist({
      title: 'Mix',
      videos: [{ name: 'a', identifier: VIDEO }],
      songs: [
        {
          at: 0,
          service: 'AUDIO',
          name: 'a',
          identifier: 'earbump_song_x',
          title: 'One',
          artist: 'Jane',
          source: 'earbump',
        },
        { service: 'WEBSITE', name: 'a', identifier: 'x', title: 'No' },
        null,
      ],
    })!;
    expect(playlist.songs).toEqual([
      {
        name: 'a',
        service: 'AUDIO',
        identifier: 'earbump_song_x',
        title: 'One',
        artist: 'Jane',
        cover: '/arbitrary/THUMBNAIL/a/earbump_song_x',
      },
    ]);
    expect(playlistCount(playlist)).toBe('1 song · 1 video');
  });
});
