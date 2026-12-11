import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));

import {
  findQTubeShareLinks,
  formatStartTime,
  isQTubeSubject,
  parseFromRef,
  parseQTubeShareLink,
  qtubeShareSubject,
  readQTubeStartTime,
  subscreenTitleLink,
  titleRatingIdentifier,
  titleRatingRef,
} from '../../utils/qtubeShareLinks';
import { personProfileIdentifier } from '../../utils/qtubeShareData';

// The links from the brief, exactly as Q-Tube and Subscreen share them.
const FILM =
  'qortal://APP/Q-Tube/title/DOCUMENT/Simon%20James/qtube_vid_project-hail-mary-2026_ryTGo2_metadata';
const GENTLEMEN =
  'qortal://APP/Q-Tube/title/DOCUMENT/Stonecrow/qtube_vid_the-gentlemen_j8rWjB_metadata';
const SEVERANCE =
  'qortal://APP/Q-Tube/title/PLAYLIST/Q-Tube%20TV/qtube_playlist_severance_dewfcG_metadata?episode=3';
const OFFICE =
  'qortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_theoffice?episode=0&title=The%20Office&from=PLAYLIST%2FQ-Tube%20TV%2Fqtube_playlist_the-office-season-01_Wknd2W';
const SARITA =
  'qortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_stuckinconspiracywithsarita?episode=0&title=Stuck%20in%20Conspiracy%20with%20Sarita&from=DOCUMENT%2FABC-DEV%2Fqtube_vid_stuck-in-conspiracy-with-sarit_502a609d_metadata';
const OFFICE_BARE =
  'qortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_theoffice';
const FUTURE_MAN =
  'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_futureman?episode=0&title=Future%20Man&from=PLAYLIST%2FStonecrow%2Fqtube_playlist_future-man-season-3_61KCnO';
const PLAYLIST =
  'qortal://APP/Q-Tube/playlist/Stonecrow/qtube_playlist_future-man-season-3_61KCnO';
const CHANNEL = 'qortal://APP/Q-Tube/channel/Simon%20James';
const CHANNEL_PLAYLISTS =
  'qortal://APP/Q-Tube/channel/Simon%20James?tab=playlists';
const PERSON = 'qortal://APP/Q-Tube/people/Matt%20Damon';

describe('parseQTubeShareLink', () => {
  it('reads films', () => {
    expect(parseQTubeShareLink(FILM)).toEqual({
      kind: 'film',
      app: 'Q-Tube',
      url: FILM,
      name: 'Simon James',
      identifier: 'qtube_vid_project-hail-mary-2026_ryTGo2_metadata',
    });
    expect(parseQTubeShareLink(GENTLEMEN)).toMatchObject({
      kind: 'film',
      name: 'Stonecrow',
    });
  });

  it('reads a series with the episode it was shared at', () => {
    expect(parseQTubeShareLink(SEVERANCE)).toEqual({
      kind: 'series',
      app: 'Q-Tube',
      url: SEVERANCE,
      name: 'Q-Tube TV',
      identifier: 'qtube_playlist_severance_dewfcG_metadata',
      episode: 3,
    });
  });

  it('reads a TV series with its name and the publication that has its poster', () => {
    expect(parseQTubeShareLink(OFFICE)).toEqual({
      kind: 'tv-series',
      app: 'Q-Tube',
      url: OFFICE,
      identifier: 'subscreen_series_theoffice',
      episode: 0,
      title: 'The Office',
      from: {
        service: 'PLAYLIST',
        name: 'Q-Tube TV',
        identifier: 'qtube_playlist_the-office-season-01_Wknd2W',
      },
    });
    expect(parseQTubeShareLink(SARITA)).toMatchObject({
      kind: 'tv-series',
      title: 'Stuck in Conspiracy with Sarita',
      from: {
        service: 'DOCUMENT',
        name: 'ABC-DEV',
        identifier:
          'qtube_vid_stuck-in-conspiracy-with-sarit_502a609d_metadata',
      },
    });
    // Neither name nor poster: the card says what it is.
    expect(parseQTubeShareLink(OFFICE_BARE)).toEqual({
      kind: 'tv-series',
      app: 'Q-Tube',
      url: OFFICE_BARE,
      identifier: 'subscreen_series_theoffice',
    });
  });

  it('reads Subscreen’s /title/ links as the same titles, Subscreen’s', () => {
    expect(parseQTubeShareLink(FUTURE_MAN)).toMatchObject({
      kind: 'tv-series',
      app: 'Subscreen',
      title: 'Future Man',
      from: { service: 'PLAYLIST', name: 'Stonecrow' },
    });
  });

  it('reads playlists, channels and people', () => {
    expect(parseQTubeShareLink(PLAYLIST)).toEqual({
      kind: 'playlist',
      app: 'Q-Tube',
      url: PLAYLIST,
      name: 'Stonecrow',
      identifier: 'qtube_playlist_future-man-season-3_61KCnO',
    });
    expect(parseQTubeShareLink(`${PLAYLIST}?i=2`)).toMatchObject({ index: 2 });
    expect(parseQTubeShareLink(CHANNEL)).toEqual({
      kind: 'channel',
      app: 'Q-Tube',
      url: CHANNEL,
      name: 'Simon James',
    });
    expect(parseQTubeShareLink(CHANNEL_PLAYLISTS)).toMatchObject({
      kind: 'channel',
      tab: 'playlists',
    });
    expect(
      parseQTubeShareLink('qortal://APP/Q-Tube/channel/Qoota')
    ).toMatchObject({ kind: 'channel', name: 'Qoota' });
    expect(parseQTubeShareLink(PERSON)).toEqual({
      kind: 'person',
      app: 'Q-Tube',
      url: PERSON,
      person: 'Matt Damon',
    });
    expect(
      parseQTubeShareLink('qortal://APP/Q-Tube/person/Simon%20James/person_1')
    ).toMatchObject({
      kind: 'person',
      doc: { name: 'Simon James', identifier: 'person_1' },
    });
  });

  it('leaves videos, the app itself and its other pages to other cards', () => {
    expect(
      parseQTubeShareLink(
        'qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_x_metadata?t=90'
      )
    ).toBeNull();
    expect(parseQTubeShareLink('qortal://APP/Q-Tube')).toBeNull();
    expect(parseQTubeShareLink('qortal://APP/Q-Tube/search?q=x')).toBeNull();
    expect(parseQTubeShareLink('qortal://APP/Subscreen/channel/x')).toBeNull();
    expect(
      parseQTubeShareLink('qortal://APP/Q-Tube/title/VIDEO/a/b')
    ).toBeNull();
  });

  it('only takes a poster from Q-Tube’s own playlists and videos', () => {
    expect(parseFromRef('PLAYLIST/Stonecrow/qtube_playlist_x')).toEqual({
      service: 'PLAYLIST',
      name: 'Stonecrow',
      identifier: 'qtube_playlist_x',
    });
    expect(parseFromRef('PLAYLIST/Stonecrow/other_playlist')).toBeUndefined();
    expect(parseFromRef('IMAGE/Stonecrow/qtube_x')).toBeUndefined();
    expect(parseFromRef('PLAYLIST/Stonecrow')).toBeUndefined();
    expect(parseFromRef(null)).toBeUndefined();
  });

  it('finds each link once, at the end of a sentence too', () => {
    expect(
      findQTubeShareLinks(
        `Watch ${PLAYLIST}. And ${CHANNEL}, and ${PLAYLIST} again`
      ).map((link) => link.kind)
    ).toEqual(['playlist', 'channel']);
  });
});

describe('start times', () => {
  it('reads ?t= in every way it is written', () => {
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=90')).toBe(90);
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=1:30')).toBe(90);
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=1:02:03')).toBe(
      3723
    );
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=1m30s')).toBe(
      90
    );
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?x=1&t=45s')).toBe(
      45
    );
    expect(readQTubeStartTime('qortal://APP/Q-Tube/video/a/b')).toBeUndefined();
    expect(
      readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=0')
    ).toBeUndefined();
    expect(
      readQTubeStartTime('qortal://APP/Q-Tube/video/a/b?t=soon')
    ).toBeUndefined();
    expect(readQTubeStartTime(undefined)).toBeUndefined();
  });

  it('writes them as a clock', () => {
    expect(formatStartTime(90)).toBe('1:30');
    expect(formatStartTime(5)).toBe('0:05');
    expect(formatStartTime(3725)).toBe('1:02:05');
  });
});

describe('ratings and comments', () => {
  it('names a title’s ratings as Subscreen does', () => {
    expect(
      titleRatingIdentifier({
        service: 'DOCUMENT',
        name: 'Stonecrow',
        identifier: 'qtube_vid_the-gentlemen_j8rWjB_metadata',
      })
    ).toBe('subscreen_rating_e1577d0560a236da');
    const gentlemen = parseQTubeShareLink(GENTLEMEN);
    if (gentlemen?.kind !== 'film') throw new Error('not a film');
    expect(titleRatingIdentifier(titleRatingRef(gentlemen))).toBe(
      'subscreen_rating_e1577d0560a236da'
    );
    // A TV series is rated under the name `subscreen`.
    const office = parseQTubeShareLink(OFFICE);
    if (office?.kind !== 'tv-series') throw new Error('not a TV series');
    expect(titleRatingRef(office)).toEqual({
      service: 'PLAYLIST',
      name: 'subscreen',
      identifier: 'subscreen_series_theoffice',
    });
  });

  it('names a person’s page as Subscreen does', () => {
    expect(personProfileIdentifier('Matt Damon')).toBe(
      'subscreen_person_profile_5fdc61b07a34dc4f'
    );
    expect(personProfileIdentifier('  matt   DAMON ')).toBe(
      'subscreen_person_profile_5fdc61b07a34dc4f'
    );
  });

  it('gives each item the Torq Standard subject its app uses', () => {
    expect(qtubeShareSubject(parseQTubeShareLink(GENTLEMEN)!)).toEqual({
      subject: 'DOCUMENT:stonecrow\nqtube_vid_the-gentlemen_j8rWjB_metadata',
      publisher: 'Stonecrow',
    });
    expect(qtubeShareSubject(parseQTubeShareLink(SEVERANCE)!)).toEqual({
      subject: 'PLAYLIST:q-tube tv\nqtube_playlist_severance_dewfcG_metadata',
      publisher: 'Q-Tube TV',
    });
    expect(qtubeShareSubject(parseQTubeShareLink(PLAYLIST)!)).toEqual({
      subject: 'PLAYLIST:stonecrow\nqtube_playlist_future-man-season-3_61KCnO',
      publisher: 'Stonecrow',
    });
    // No publisher: nobody hides or closes its comments.
    expect(qtubeShareSubject(parseQTubeShareLink(OFFICE)!)).toEqual({
      subject: 'app:subscreen:subscreen_series_theoffice',
      publisher: null,
    });
    expect(qtubeShareSubject(parseQTubeShareLink(FUTURE_MAN)!)).toEqual({
      subject: 'app:subscreen:subscreen_series_futureman',
      publisher: null,
    });
    // Channels and people have no comments.
    expect(qtubeShareSubject(parseQTubeShareLink(CHANNEL)!)).toBeNull();
    expect(qtubeShareSubject(parseQTubeShareLink(PERSON)!)).toBeNull();
  });

  it('tells Q-Tube’s subjects from Torq posts', () => {
    expect(
      isQTubeSubject(
        'DOCUMENT:stonecrow\nqtube_vid_the-gentlemen_j8rWjB_metadata'
      )
    ).toBe(true);
    expect(isQTubeSubject('PLAYLIST:q-tube tv\nqtube_playlist_x')).toBe(true);
    expect(isQTubeSubject('app:subscreen:subscreen_series_theoffice')).toBe(
      true
    );
    expect(isQTubeSubject('DOCUMENT:alice\nq-post-abc')).toBe(false);
    expect(isQTubeSubject('app:q-mintership:Qabc')).toBe(false);
    expect(isQTubeSubject(null)).toBe(false);
  });
});

describe('subscreenTitleLink', () => {
  it('reads an older post’s Subscreen link, keeping it as written', () => {
    const watch =
      'qortal://APP/Subscreen/watch/PLAYLIST/Stonecrow/qtube_playlist_x?episode=2';
    expect(subscreenTitleLink(watch)).toEqual({
      kind: 'series',
      app: 'Subscreen',
      url: watch,
      name: 'Stonecrow',
      identifier: 'qtube_playlist_x',
      episode: 2,
    });
    expect(
      subscreenTitleLink('qortal://APP/Subscreen/title/VIDEO/a/b')
    ).toBeNull();
    expect(subscreenTitleLink(PLAYLIST)).toBeNull();
  });
});
