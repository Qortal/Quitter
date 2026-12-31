import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchSubwireArticle,
  fetchSubwireArticleBody,
  findSubwireArticleLinks,
  parseSubwireArticleLink,
  resetSubwirePreviewCache,
  resolveSubwireArticleMedia,
  resolveSubwireCoverImage,
  subwireArticleExcerpt,
} from '../../utils/subwireLinks';

const publicationLink =
  'qortal://APP/SubWire/publication/JonahQ/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

describe('parseSubwireArticleLink', () => {
  it('parses a SubWire publication link', () => {
    expect(parseSubwireArticleLink(publicationLink)).toEqual({
      name: 'JonahQ',
      identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
      url: publicationLink,
      app: 'SubWire',
    });
  });

  it('parses the article route and encoded author names', () => {
    expect(
      parseSubwireArticleLink(
        'qortal://APP/SubWire/article/Simon%20James/article-id-1'
      )
    ).toEqual({
      name: 'Simon James',
      identifier: 'article-id-1',
      url: 'qortal://APP/SubWire/article/Simon%20James/article-id-1',
      app: 'SubWire',
    });
  });

  it('keeps the app name a live link uses, in any case', () => {
    const link =
      'qortal://use-embed/APP/subwire/article/Alice/7l1NGsWiY0SgPb-FJVWQM-a1';
    expect(parseSubwireArticleLink(link)).toEqual({
      name: 'Alice',
      identifier: '7l1NGsWiY0SgPb-FJVWQM-a1',
      url: link,
      app: 'subwire',
    });
    // Only the test copies need SubWire's identifier prefix.
    expect(
      parseSubwireArticleLink('qortal://APP/SubWire/article/Alice/notes')?.app
    ).toBe('SubWire');
  });

  it('ignores author profile links', () => {
    expect(
      parseSubwireArticleLink('qortal://APP/SubWire/author/JonahQ')
    ).toBeNull();
  });
});

describe("links from SubWire's test copy", () => {
  const identifier = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-AbCdEfGhIjKlMnO-v1';

  it.each([
    `qortal://APP/GsB/article/Alice/${identifier}`,
    `qortal://APP/GsB/publication/Alice/${identifier}`,
    `qortal://use-embed/APP/GsB/article/Alice/${identifier}`,
    `qortal://use-embed/APP/GsB/publication/Alice/${identifier}`,
    `qortal://app/gsb/ARTICLE/Alice/${identifier}`,
    `QORTAL://APP/GSB/Publication/Alice/${identifier}`,
  ])('parses %s with the link kept as written', (link) => {
    const parsed = parseSubwireArticleLink(link);
    expect(parsed).toEqual({
      name: 'Alice',
      identifier,
      url: link,
      app: link.match(/APP\/([^/]+)/i)![1],
    });
    expect(parsed!.app.toLowerCase()).toBe('gsb');
  });

  it('keeps a comment link as its article, with the link as written', () => {
    const link = `qortal://APP/GsB/article/Simon%20James/${identifier}?comment=abc123`;
    expect(parseSubwireArticleLink(link)).toEqual({
      name: 'Simon James',
      identifier,
      url: link,
      app: 'GsB',
    });
  });

  it('leaves other content under the copy’s name alone', () => {
    expect(
      parseSubwireArticleLink('qortal://APP/GsB/article/Alice/notes-1')
    ).toBeNull();
    // The prefix is case-sensitive, like every QDN identifier.
    expect(
      parseSubwireArticleLink(
        `qortal://APP/GsB/article/Alice/${identifier.toLowerCase()}`
      )
    ).toBeNull();
    expect(parseSubwireArticleLink('qortal://APP/GsB')).toBeNull();
    expect(parseSubwireArticleLink('qortal://APP/GsB/author/Alice')).toBeNull();
    expect(
      parseSubwireArticleLink(`qortal://APP/GsBx/article/Alice/${identifier}`)
    ).toBeNull();
  });
});

describe('findSubwireArticleLinks', () => {
  it('finds a complete publication link in surrounding text', () => {
    const found = findSubwireArticleLinks(`Read this ${publicationLink} later`);
    expect(found).toHaveLength(1);
    expect(found[0].name).toBe('JonahQ');
  });

  it("finds a link from SubWire's test copy in text", () => {
    const link =
      'qortal://APP/GsB/article/Bob/7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-b2-v1';
    const found = findSubwireArticleLinks(`Testing this: ${link} today`);
    expect(found).toEqual([
      {
        name: 'Bob',
        identifier: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-b2-v1',
        url: link,
        app: 'GsB',
      },
    ]);
    expect(
      findSubwireArticleLinks('See qortal://APP/GsB/article/Bob/notes-1')
    ).toEqual([]);
  });

  it('shows one card for an article linked through both apps', () => {
    const id = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-b2-v1';
    const found = findSubwireArticleLinks(
      `qortal://APP/GsB/article/Bob/${id} and qortal://APP/SubWire/article/Bob/${id}`
    );
    expect(found).toHaveLength(1);
    expect(found[0].app).toBe('GsB');
  });
});

describe('subwireArticleExcerpt and cover images', () => {
  it('prefers the subtitle over markdown content', () => {
    expect(
      subwireArticleExcerpt({
        subtitle: 'A short deck',
        content: '# Long markdown body\n\nMore words',
      })
    ).toBe('A short deck');
  });

  it('uses an embedded WebP cover payload', () => {
    expect(
      resolveSubwireCoverImage(
        { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
        'JonahQ',
        'article-id'
      )
    ).toBe('data:image/webp;base64,UklGRmVtYmVkZGVkLXdlYnA=');
  });
});

describe('fetchSubwireArticle', () => {
  const qortalRequestMock = vi.fn();

  beforeEach(() => {
    resetSubwirePreviewCache();
    qortalRequestMock.mockReset();
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('reads the publication document from QDN', async () => {
    qortalRequestMock.mockResolvedValue({
      title: 'Why Qortal Matters',
      subtitle: 'A short deck',
      name: 'JonahQ',
      timestamp: 1_700_000_000_000,
      coverImage: { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
    });

    const ref = parseSubwireArticleLink(publicationLink);
    await expect(fetchSubwireArticle(ref!)).resolves.toEqual({
      author: 'JonahQ',
      title: 'Why Qortal Matters',
      excerpt: 'A short deck',
      coverImage: 'data:image/webp;base64,UklGRmVtYmVkZGVkLXdlYnA=',
      createdAt: 1_700_000_000_000,
      url: publicationLink,
      groupId: null,
    });
    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'FETCH_QDN_RESOURCE',
      name: 'JonahQ',
      service: 'DOCUMENT',
      identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
    });
  });

  it('unlocks a group episode so its video can play in Torq', async () => {
    qortalRequestMock.mockImplementation(
      async (params: { action?: string }) => {
        if (params.action === 'DECRYPT_QORTAL_GROUP_DATA') {
          return {
            content: 'Private notes',
            media: [
              {
                name: 'JonahQ',
                identifier: 'group-video',
                service: 'DOCUMENT',
                mimeType: 'video/mp4',
                key: 'file-key',
                iv: 'file-iv',
              },
            ],
          };
        }
        return {
          title: 'Members',
          name: 'JonahQ',
          groupId: 9,
          encryptedContent: 'cipher',
        };
      }
    );
    const ref = parseSubwireArticleLink(publicationLink);
    // The card knows it is a group article, unlocked or not.
    expect((await fetchSubwireArticle(ref!))?.groupId).toBe(9);
    const body = await fetchSubwireArticleBody(ref!);
    expect(body?.locked).toBe(false);
    expect(body?.groupId).toBe(9);
    expect(body?.html).toContain('Private notes');
    expect(body?.media).toEqual([
      {
        name: 'JonahQ',
        identifier: 'group-video',
        service: 'DOCUMENT',
        mimeType: 'video/mp4',
        key: 'file-key',
        iv: 'file-iv',
      },
    ]);
  });

  it('keeps episode video and audio on the article body', async () => {
    qortalRequestMock.mockResolvedValue({
      title: 'Episode',
      content: 'Show notes',
      name: 'JonahQ',
      media: [
        {
          name: 'JonahQ',
          identifier: 'video-meta',
          service: 'DOCUMENT',
          mimeType: 'video/mp4',
        },
        {
          name: 'JonahQ',
          identifier: 'notes.pdf',
          service: 'DOCUMENT',
          mimeType: 'application/pdf',
        },
      ],
    });
    const ref = parseSubwireArticleLink(publicationLink);
    const body = await fetchSubwireArticleBody(ref!);
    expect(body?.media).toEqual([
      {
        name: 'JonahQ',
        identifier: 'video-meta',
        service: 'DOCUMENT',
        mimeType: 'video/mp4',
      },
    ]);
  });
});

describe('resolveSubwireArticleMedia', () => {
  const qortalRequestMock = vi.fn();

  beforeEach(() => {
    qortalRequestMock.mockReset();
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('plays public video and audio from their metadata documents', async () => {
    qortalRequestMock.mockImplementation(
      async (params: { identifier?: string }) => {
        if (params.identifier === 'video-meta') {
          return {
            title: 'Episode',
            filename: 'ep.mp4',
            videoType: 'video/mp4',
            videoImage: 'UklGRmVt',
            videoReference: {
              name: 'JonahQ',
              service: 'VIDEO',
              identifier: 'qtube1',
            },
          };
        }
        if (params.identifier === 'audio-meta') {
          return {
            title: 'Talk',
            filename: 'talk.mp3',
            mimeType: 'audio/mpeg',
            fileSize: 12,
            audioReference: {
              name: 'JonahQ',
              service: 'AUDIO',
              identifier: 'audio1',
            },
          };
        }
        return null;
      }
    );

    const result = await resolveSubwireArticleMedia(
      [
        {
          name: 'JonahQ',
          identifier: 'video-meta',
          service: 'DOCUMENT',
          mimeType: 'video/mp4',
        },
        {
          name: 'JonahQ',
          identifier: 'audio-meta',
          service: 'DOCUMENT',
          mimeType: 'audio/mpeg',
          key: 'secret-key',
          iv: 'secret-iv',
        },
      ],
      4
    );

    expect(result.videos[0]).toMatchObject({
      title: 'Episode',
      filename: 'ep.mp4',
      poster: 'data:image/webp;base64,UklGRmVt',
      resource: { name: 'JonahQ', service: 'VIDEO', identifier: 'qtube1' },
    });
    expect(result.videos[0].encryption).toBeUndefined();
    expect(result.audios[0]).toMatchObject({
      title: 'Talk',
      name: 'JonahQ',
      service: 'AUDIO',
      identifier: 'audio1',
      mimeType: 'audio/mpeg',
      key: 'secret-key',
      iv: 'secret-iv',
    });
  });

  it('decrypts group media metadata before playing the file', async () => {
    qortalRequestMock.mockImplementation(
      async (params: { action?: string; identifier?: string }) => {
        if (params.action === 'DECRYPT_QORTAL_GROUP_DATA') {
          return {
            title: 'Private episode',
            videoType: 'video/mp4',
            filename: 'private.mp4',
            videoReference: {
              name: 'JonahQ',
              service: 'FILE',
              identifier: 'group-video',
            },
          };
        }
        if (params.identifier === 'group-video') return 'encrypted-metadata';
        return null;
      }
    );

    const result = await resolveSubwireArticleMedia(
      [
        {
          name: 'JonahQ',
          identifier: 'group-video',
          service: 'DOCUMENT',
          mimeType: 'video/mp4',
          key: 'file-key',
          iv: 'file-iv',
        },
      ],
      9
    );

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'DECRYPT_QORTAL_GROUP_DATA',
      groupId: 9,
      base64: 'encrypted-metadata',
    });
    expect(result.videos[0]).toMatchObject({
      title: 'Private episode',
      resource: { name: 'JonahQ', service: 'FILE', identifier: 'group-video' },
      encryption: {
        encryptionType: 'streamed-v1',
        key: 'file-key',
        iv: 'file-iv',
        mimeType: 'video/mp4',
      },
    });
  });
});
