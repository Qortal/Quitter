import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  findAttachmentRefsInText,
  isQdnAttachmentLink,
  resolveAttachmentInput,
} from '../../utils/qdnAttachments';
import {
  folderFilesFromIndex,
  hydrateWebBuilderThumbnail,
  matchesFolderFileId,
  parseWebBuilderFolderLink,
  webBuilderFileToAttachment,
  webBuilderThumbnailPreviewUrl,
} from '../../utils/webBuilderFolders';

const siteConfig = {
  version: 4,
  qwbExportedWebsite: true,
  blocks: [
    {
      type: 'shareFolders',
      title: 'Library',
      rootFolders: [
        {
          id: 'docs',
          title: 'Documents',
          defaultThumbnailHref: 'qortal://IMAGE/alice/cover',
          files: [
            {
              id: 'file-pdf',
              title: 'Pyramids',
              filename: 'pyramids.pdf',
              mimeType: 'application/pdf',
              size: 1200,
              publisherName: 'alice',
              fileIdentifier: 'qshare_file_aaa_bin',
              publishedAt: 1_700_000_000_000,
              publishedResourceService: 'FILE',
            },
            {
              id: 'draft',
              title: 'Unpublished',
              filename: 'draft.txt',
              mimeType: 'text/plain',
              publisherName: '',
              fileIdentifier: '',
              publishedAt: 0,
            },
          ],
          children: [
            {
              id: 'music',
              title: 'Music',
              files: [
                {
                  id: 'file-song',
                  title: 'Theme',
                  filename: 'theme.mp3',
                  mimeType: 'audio/mpeg',
                  size: 800,
                  publisherName: 'alice',
                  fileIdentifier: 'qshare_file_song_bin',
                  publishedAt: 1_700_000_000_001,
                  publishedResourceService: 'AUDIO',
                  thumbnailHref: 'qortal://THUMBNAIL/alice/song-art',
                },
              ],
              children: [],
            },
          ],
        },
      ],
    },
  ],
};

const index = {
  schema: 'qwb-qortal-web-index-v1',
  sitePublisher: 'alice',
  entries: [
    {
      id: 'block1:file:file-pdf',
      kind: 'library',
      title: 'Pyramids',
      href: 'qortal://FILE/alice/qshare_file_aaa_bin',
      publisher: 'alice',
      blockTitle: 'Library',
      thumbHref: 'qortal://IMAGE/alice/cover',
      meta: {
        fromShareFolders: true,
        filename: 'pyramids.pdf',
        mimeType: 'application/pdf',
        size: 1200,
        folderPath: ['Documents'],
        contentRef: 'file:file-pdf',
      },
    },
    {
      id: 'block1:file:file-song:folder-tab',
      kind: 'folder',
      title: 'Theme',
      href: 'qortal://AUDIO/alice/qshare_file_song_bin',
      publisher: 'alice',
      meta: {
        fromShareFolders: true,
        filename: 'theme.mp3',
        mimeType: 'audio/mpeg',
        folderTabMirror: true,
        contentRef: 'file:file-song',
      },
    },
    {
      id: 'block1:file:qtube',
      kind: 'video',
      title: 'Clip',
      href: 'qortal://APP/Q-Tube/video/alice/qtube_vid_clip',
      publisher: 'alice',
      meta: {
        fromShareFolders: true,
        filename: 'clip.mp4',
        mimeType: 'video/mp4',
        contentRef: 'file:qtube',
      },
    },
  ],
};

describe('webBuilderFolders', () => {
  it('parses website folder and folderdir deep links', () => {
    expect(
      parseWebBuilderFolderLink(
        'qortal://WEBSITE/Simon%20James/library#folder-file-pdf'
      )
    ).toEqual({
      name: 'Simon James',
      fileId: 'file-pdf',
      url: 'qortal://WEBSITE/Simon%20James/library#folder-file-pdf',
    });
    expect(
      parseWebBuilderFolderLink(
        '/render/WEBSITE/alice/docs#folderdir-music'
      )
    ).toEqual({
      name: 'alice',
      folderId: 'music',
      url: '/render/WEBSITE/alice/docs#folderdir-music',
    });
    expect(parseWebBuilderFolderLink('qortal://WEBSITE/alice')).toBeNull();
    expect(
      parseWebBuilderFolderLink(
        'qortal://WEBSITE/Simon%20James/files#folder-xkupgimgamp61z8rx'
      )
    ).toEqual({
      name: 'Simon James',
      fileId: 'xkupgimgamp61z8rx',
      url: 'qortal://WEBSITE/Simon%20James/files#folder-xkupgimgamp61z8rx',
    });
  });

  it('reads published Folders files from the Qortal Web index', () => {
    const files = folderFilesFromIndex(index);
    expect(files).toHaveLength(1);
    expect(files[0]).toEqual(
      expect.objectContaining({
        id: 'file-pdf',
        filename: 'pyramids.pdf',
        identifier: 'qshare_file_aaa_bin',
        service: 'FILE',
        publisher: 'alice',
      })
    );
    expect(matchesFolderFileId(files[0], 'file-pdf')).toBe(true);
  });

  it('builds a preview URL for a Web Builder thumbnail before publish', () => {
    expect(
      webBuilderThumbnailPreviewUrl({
        thumbnailHref: 'qortal://IMAGE/alice/cover',
        publisher: 'alice',
        sitePublisher: 'alice',
      })
    ).toBe('/arbitrary/IMAGE/alice/cover?async=true');
    expect(
      webBuilderThumbnailPreviewUrl({
        thumbnailHref: 'covers/art.png',
        publisher: 'alice',
        sitePublisher: 'alice',
      })
    ).toBe(
      '/arbitrary/WEBSITE/alice/default?filepath=covers%2Fart.png'
    );
  });

  it('maps a Folders row onto a Torq attachment', () => {
    expect(
      webBuilderFileToAttachment({
        id: 'file-song',
        title: 'Theme',
        filename: 'theme.mp3',
        mimeType: 'audio/mpeg',
        size: 800,
        folderPath: ['Documents', 'Music'],
        publisher: 'alice',
        service: 'AUDIO',
        identifier: 'qshare_file_song_bin',
        thumbnailHref: 'qortal://THUMBNAIL/alice/song-art',
      })
    ).toEqual({
      name: 'alice',
      service: 'AUDIO',
      identifier: 'qshare_file_song_bin',
      filename: 'theme.mp3',
      mimeType: 'audio/mpeg',
      size: 800,
      title: 'Theme',
      source: 'qshare',
      thumbnail: {
        name: 'alice',
        service: 'THUMBNAIL',
        identifier: 'song-art',
      },
    });
  });

  it('finds website folder links in composer text', () => {
    const refs = findAttachmentRefsInText(
      'see qortal://WEBSITE/alice/library#folder-file-pdf please'
    );
    expect(refs[0]).toEqual(
      expect.objectContaining({
        kind: 'webbuilder',
        name: 'alice',
        identifier: 'file-pdf',
        service: 'folder',
      })
    );
    expect(
      isQdnAttachmentLink('qortal://WEBSITE/alice/library#folder-file-pdf')
    ).toBe(true);
    expect(isQdnAttachmentLink('qortal://WEBSITE/alice/library')).toBe(false);
  });
});

describe('resolveAttachmentInput Web Builder', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves a #folder- link from published site config', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('qwb-site-config.json')) {
        const body = JSON.stringify(siteConfig);
        return {
          ok: true,
          text: async () => body,
          arrayBuffer: async () => new TextEncoder().encode(body).buffer,
        };
      }
      return {
        ok: false,
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    });

    await expect(
      resolveAttachmentInput(
        'qortal://WEBSITE/Simon%20James/files#folder-file-pdf'
      )
    ).resolves.toEqual([
      expect.objectContaining({
        identifier: 'qshare_file_aaa_bin',
        filename: 'pyramids.pdf',
        service: 'FILE',
        source: 'qshare',
        thumbnail: {
          name: 'alice',
          service: 'IMAGE',
          identifier: 'cover',
        },
      }),
    ]);
    expect(
      fetchMock.mock.calls.some((call) => {
        const url = String(call[0]);
        return /\/WEBSITE\/[^?]+\/default$/.test(url);
      })
    ).toBe(false);
  });

  it('resolves a #folderdir- link to published files in that folder', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('qwb-site-config.json')) {
        const body = JSON.stringify(siteConfig);
        return {
          ok: true,
          text: async () => body,
          arrayBuffer: async () => new TextEncoder().encode(body).buffer,
        };
      }
      return {
        ok: false,
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    });

    await expect(
      resolveAttachmentInput('qortal://WEBSITE/alice#folderdir-music')
    ).resolves.toEqual([
      expect.objectContaining({
        identifier: 'qshare_file_song_bin',
        service: 'AUDIO',
        filename: 'theme.mp3',
      }),
    ]);
  });
});

describe('hydrateWebBuilderThumbnail', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns a website cover into a local preview file before publish', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    fetchMock.mockResolvedValue({
      ok: true,
      blob: async () => new Blob([bytes], { type: 'image/png' }),
    });

    const result = await hydrateWebBuilderThumbnail({
      thumbnailHref: 'covers/art.png',
      publisher: 'alice',
      sitePublisher: 'alice',
    });

    expect(result?.thumbnailFile?.type).toBe('image/png');
    expect(result?.preview).toMatch(/^blob:/);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      'filepath=covers%2Fart.png'
    );
  });

  it('waits for a QDN cover that is still building, then previews it', async () => {
    const bytes = new Uint8Array(32).fill(7);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/resource/status/')) {
        return {
          ok: true,
          json: async () => ({ status: 'READY', percentLoaded: 100 }),
        };
      }
      if (url.includes('async=true')) {
        return {
          ok: true,
          blob: async () => new Blob([new Uint8Array(8)], { type: 'text/html' }),
        };
      }
      return {
        ok: true,
        blob: async () => new Blob([bytes], { type: 'image/jpeg' }),
      };
    });

    const result = await hydrateWebBuilderThumbnail({
      thumbnailHref: 'qortal://IMAGE/alice/cover',
      publisher: 'alice',
    });

    expect(result?.thumbnailFile?.type).toBe('image/jpeg');
    expect(result?.thumbnail).toEqual({
      name: 'alice',
      service: 'IMAGE',
      identifier: 'cover',
    });
    expect(result?.preview).toMatch(/^blob:/);
  });
});
