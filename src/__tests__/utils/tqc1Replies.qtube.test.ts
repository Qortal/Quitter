import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));

import {
  buildDescription,
  commentIdentifier,
  nameKey,
  subjectIdentifier,
  threadKey,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  fetchTqc1ReplyPublish,
  resetTqc1Replies,
  tqc1CommentAbout,
} from '../../utils/tqc1Replies';
import { resetQTubeShareData } from '../../utils/qtubeShareData';
import { resetFetchPublishJson } from '../../utils/fetchPublishJson';
import { qtubeSubjectItem } from '../../utils/qtubeSubjects';

const FILM = 'qtube_vid_the-gentlemen_j8rWjB_metadata';
const SERIES = 'qtube_playlist_severance_dewfcG_metadata';
const PLAYLIST = 'qtube_playlist_road-trip_Ab12Cd';

let rows: Tqc1Row[] = [];
const qortalRequest = vi.fn(async (request: Record<string, unknown>) => {
  if (request.action === 'SEARCH_QDN_RESOURCES') {
    const prefix = String(request.identifier);
    return rows.filter((row) => row.identifier.startsWith(prefix));
  }
  throw new Error(`unexpected ${String(request.action)}`);
});

// What the node holds: names as registered, and the items' documents.
const NAMES: Record<string, string> = {
  stonecrow: 'Stonecrow',
  'q-tube tv': 'Q-Tube TV',
};
const DOCS: Record<string, unknown> = {
  [`DOCUMENT/Stonecrow/${FILM}`]: { title: 'The Gentlemen', category: 1 },
  [`PLAYLIST/Q-Tube%20TV/${SERIES}`]: {
    title: 'Severance',
    category: 2,
    videos: [],
  },
  [`PLAYLIST/Stonecrow/${PLAYLIST}`]: { title: 'Road trip', videos: [] },
};

const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith('/names/')) {
    const name = NAMES[decodeURIComponent(url.slice(7)).toLowerCase()];
    return name ? Response.json({ name }) : new Response('', { status: 404 });
  }
  if (url.startsWith('/arbitrary/resources/search?')) {
    const identifier = new URLSearchParams(url.split('?')[1]).get('identifier');
    const held = Object.keys(DOCS).some((key) =>
      key.endsWith(`/${identifier}`)
    );
    return Response.json(held ? [{ size: 500 }] : []);
  }
  const doc = DOCS[url.replace('/arbitrary/', '')];
  return doc ? Response.json(doc) : new Response('', { status: 404 });
});

/** A comment by cy that answers the publisher, on a thread about `subject`. */
async function commentOn(subject: string) {
  const S = await threadKey(subject);
  const identifier = commentIdentifier(S, '0', 'comment00000');
  rows = [
    {
      name: 'cy',
      identifier,
      created: 3000,
      size: 120,
      metadata: {
        description: buildDescription({
          answersKey: await nameKey('stonecrow'),
          text: 'Thanks @{Tester GO}',
        }),
      },
    },
    {
      name: 'cy',
      identifier: subjectIdentifier(S),
      created: 2999,
      size: 120,
      metadata: { description: `~tqc1~~s~\n${subject}` },
    },
  ];
  return identifier;
}

beforeEach(() => {
  rows = [];
  qortalRequest.mockClear();
  fetchMock.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  vi.stubGlobal('fetch', fetchMock);
  resetTqc1Cache();
  resetTqc1Replies();
  resetQTubeShareData();
  resetFetchPublishJson();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('comments on Q-Tube items, as Hub alerts open them', () => {
  it('a video: says which, and shows it with its player', async () => {
    const identifier = await commentOn(`DOCUMENT:stonecrow\n${FILM}`);
    const read = await fetchTqc1ReplyPublish({ name: 'cy', identifier });
    const link = `qortal://APP/Q-Tube/video/Stonecrow/${FILM}`;
    expect(read.resource?.data).toEqual({
      text: `Thanks @{Tester GO}\n\n${link}`,
      timestamp: 3000,
      name: 'cy',
      videos: [
        {
          name: 'Stonecrow',
          identifier: FILM,
          service: 'DOCUMENT',
          display: 'card',
        },
      ],
    });
    await expect(tqc1CommentAbout({ name: 'cy', identifier })).resolves.toBe(
      'On “The Gentlemen” on Q-Tube'
    );
  });

  it('a series: says which, and opens its title card', async () => {
    const identifier = await commentOn(`PLAYLIST:q-tube tv\n${SERIES}`);
    const read = await fetchTqc1ReplyPublish({ name: 'cy', identifier });
    expect(read.resource?.data.text).toBe(
      `Thanks @{Tester GO}\n\nqortal://APP/Q-Tube/title/PLAYLIST/Q-Tube%20TV/${SERIES}`
    );
    expect(read.resource?.data).not.toHaveProperty('videos');
    await expect(tqc1CommentAbout({ name: 'cy', identifier })).resolves.toBe(
      'On “Severance” on Q-Tube'
    );
  });

  it('a playlist: says which, and opens its playlist card', async () => {
    const identifier = await commentOn(`PLAYLIST:stonecrow\n${PLAYLIST}`);
    const read = await fetchTqc1ReplyPublish({ name: 'cy', identifier });
    expect(read.resource?.data.text).toBe(
      `Thanks @{Tester GO}\n\nqortal://APP/Q-Tube/playlist/Stonecrow/${PLAYLIST}`
    );
    await expect(tqc1CommentAbout({ name: 'cy', identifier })).resolves.toBe(
      'On “Road trip” on Q-Tube'
    );
  });

  it('a TV series: says what kind, and opens its card', async () => {
    const identifier = await commentOn(
      'app:subscreen:subscreen_series_theoffice'
    );
    const read = await fetchTqc1ReplyPublish({ name: 'cy', identifier });
    expect(read.resource?.data.text).toBe(
      'Thanks @{Tester GO}\n\nqortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_theoffice'
    );
    await expect(tqc1CommentAbout({ name: 'cy', identifier })).resolves.toBe(
      'On a TV series on Q-Tube'
    );
  });

  it('still says what kind when the item has gone', async () => {
    await expect(
      qtubeSubjectItem('DOCUMENT:stonecrow\nqtube_vid_gone_x_metadata')
    ).resolves.toEqual({
      kind: 'video',
      link: 'qortal://APP/Q-Tube/video/Stonecrow/qtube_vid_gone_x_metadata',
      title: '',
      video: { name: 'Stonecrow', identifier: 'qtube_vid_gone_x_metadata' },
    });
    await expect(
      qtubeSubjectItem('DOCUMENT:alice\nq-post-1')
    ).resolves.toBeNull();
  });

  it('says nothing for a comment on a Torq post', async () => {
    const identifier = await commentOn('DOCUMENT:alice\nq-post-abc-v1');
    await expect(
      tqc1CommentAbout({ name: 'cy', identifier })
    ).resolves.toBeNull();
    await expect(
      tqc1CommentAbout({ name: 'cy', identifier: 'q-post-1' })
    ).resolves.toBeNull();
  });
});
