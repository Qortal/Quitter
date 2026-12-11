import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fetchSubscreenPlayable,
  findSubscreenLinks,
  formatSubscreenRuntime,
  parseSubscreenLink,
  subscreenCardForVideo,
  subscreenKindLabel,
  subscreenVideoLinks,
} from '../../utils/subscreenLinks';

const qortalRequestMock = vi.fn();

describe('parseSubscreenLink', () => {
  it('parses a title link with a Q-Tube metadata id', () => {
    expect(
      parseSubscreenLink(
        'qortal://APP/Subscreen/title/DOCUMENT/Simon%20James/qtube_vid_hello_abc_metadata'
      )
    ).toEqual({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_hello_abc_metadata',
      episode: undefined,
    });
  });

  it('parses a watch link and an episode query', () => {
    expect(
      parseSubscreenLink(
        'qortal://APP/Subscreen/watch/PLAYLIST/Alice/qtube_playlist_show?episode=2'
      )
    ).toEqual({
      service: 'PLAYLIST',
      name: 'Alice',
      identifier: 'qtube_playlist_show',
      episode: 2,
    });
  });

  it('ignores publisher and person links', () => {
    expect(
      parseSubscreenLink('qortal://APP/Subscreen/publisher/Alice')
    ).toBeNull();
    expect(
      parseSubscreenLink('qortal://APP/Subscreen/person/Alice')
    ).toBeNull();
  });
});

describe('findSubscreenLinks', () => {
  it('finds a complete Subscreen title link in surrounding text', () => {
    const found = findSubscreenLinks(
      'Watch qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata tonight'
    );
    expect(found).toHaveLength(1);
    expect(found[0].ref.name).toBe('Alice');
  });
});

describe('fetchSubscreenPlayable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('resolves a movie document with videoReference', async () => {
    qortalRequestMock.mockResolvedValue({
      videoReference: {
        name: 'Alice',
        identifier: 'qtube_vid_hello_abc',
        service: 'VIDEO',
      },
      title: 'Hello',
    });

    await expect(
      fetchSubscreenPlayable({
        name: 'Alice',
        identifier: 'qtube_vid_hello_abc_metadata',
        service: 'DOCUMENT',
      })
    ).resolves.toEqual({
      name: 'Alice',
      identifier: 'qtube_vid_hello_abc_metadata',
      service: 'DOCUMENT',
    });
  });

  it('resolves the requested playlist episode', async () => {
    qortalRequestMock
      .mockResolvedValueOnce({
        title: 'A show',
        videos: [
          {
            name: 'Alice',
            identifier: 'qtube_vid_ep1',
            service: 'VIDEO',
          },
          {
            name: 'Alice',
            identifier: 'qtube_vid_ep2',
            service: 'VIDEO',
          },
        ],
      })
      .mockResolvedValueOnce({
        videoReference: {
          name: 'Alice',
          identifier: 'qtube_vid_ep2',
          service: 'VIDEO',
        },
        title: 'Episode 2',
      });

    await expect(
      fetchSubscreenPlayable({
        name: 'Alice',
        identifier: 'qtube_playlist_show',
        service: 'DOCUMENT',
        episode: 1,
      })
    ).resolves.toEqual({
      name: 'Alice',
      identifier: 'qtube_vid_ep2_metadata',
      service: 'DOCUMENT',
    });

    expect(qortalRequestMock).toHaveBeenNthCalledWith(2, {
      action: 'FETCH_QDN_RESOURCE',
      name: 'Alice',
      service: 'DOCUMENT',
      identifier: 'qtube_vid_ep2_metadata',
    });
  });
});

describe('subscreen card matching', () => {
  const url =
    'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders';

  it('matches a playlist link when the post has one resolved video', () => {
    expect(
      subscreenCardForVideo(
        `Watch ${url}`,
        { name: 'Alice', identifier: 'qtube_vid_ep1_metadata' },
        { videoCount: 1 }
      )?.url
    ).toBe(url);
  });

  it('leaves a playlist link alone when another video is in the post', () => {
    expect(
      subscreenCardForVideo(
        `Watch ${url}`,
        { name: 'Alice', identifier: 'qtube_vid_ep1_metadata' },
        { videoCount: 2 }
      )
    ).toBeNull();
  });

  it('matches the title whose identifier is the video metadata', () => {
    const direct =
      'qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata';
    expect(
      subscreenCardForVideo(
        direct,
        { name: 'Alice', identifier: 'qtube_vid_hello_abc_metadata' },
        { videoCount: 2 }
      )?.url
    ).toBe(direct);
  });

  it('keeps a title beside a Q-Tube link of its video as a card of its own', () => {
    expect(
      subscreenCardForVideo(
        `Watch ${url} and qortal://APP/Q-Tube/video/Alice/qtube_vid_ep1_metadata`,
        { name: 'Alice', identifier: 'qtube_vid_ep1_metadata' },
        { videoCount: 1 }
      )
    ).toBeNull();
  });

  it('lists the Subscreen links an older post attached as its videos', () => {
    const video = { name: 'Alice', identifier: 'qtube_vid_ep1_metadata' };
    expect(subscreenVideoLinks(`Watch ${url}`, [video])).toEqual([url]);
    // A Rev is never one.
    expect(
      subscreenVideoLinks(`Watch ${url}`, [{ ...video, source: 'rev' }])
    ).toEqual([]);
    // Written as plain text: a card of its own.
    expect(
      subscreenVideoLinks(`Watch ${url}`, [video], { plainLinks: [url] })
    ).toEqual([]);
    expect(subscreenVideoLinks('No links here', [video])).toEqual([]);
    expect(subscreenVideoLinks(`Watch ${url}`, [])).toEqual([]);
    expect(subscreenVideoLinks(`Watch ${url}`, null)).toEqual([]);
  });

  it('labels a movie and formats runtime', () => {
    expect(subscreenKindLabel(1, 102)).toBe('Movies · Comedy');
    expect(formatSubscreenRuntime(7320)).toBe('2h 2m');
    expect(formatSubscreenRuntime(7_320_000)).toBe('2h 2m');
  });
});
