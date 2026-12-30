import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  attachmentKind,
  attachmentServiceForFile,
  buildAttachmentEmbed,
  createQshareMetadataIdentifier,
  createTorqFileIdentifier,
  buildQshareDescription,
  defaultAttachmentTitle,
  humanizeAttachmentFilename,
  humanizeAttachmentLabel,
  fileWithName,
  filterPublishableFiles,
  normalizeAttachmentFilename,
  findAttachmentRefsInText,
  parseAttachmentEmbed,
  parseQdnResourceLink,
  attachmentQshareLink,
  collectPostAttachments,
  createLinkedAttachmentMedia,
  findQTubeAlbumRefs,
  parseQTubeAlbumLink,
  parseQshareMetadata,
  parseQshareShareLink,
  resolveAttachmentInput,
  waitForQdnResource,
  typedQdnBlob,
  blobHasPdfMagic,
} from '../../utils/qdnAttachments';

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

describe('qdnAttachments', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
  });

  it('treats Q-Share metadata as a catalog, not the binary', () => {
    const files = parseQshareMetadata(
      {
        title: 'Pyramids of Giza Hidden Depths',
        files: [
          {
            filename: 'Brighteon_Books_835_pyramids-of-giza-hidden-depths.pdf',
            identifier: 'qshare_file_brighteon-books-835-pyramids-o_7gJUg3',
            name: 'PixelMage',
            service: 'FILE',
            mimetype: 'application/pdf',
            size: 3222286,
          },
        ],
      },
      'PixelMage',
      {
        name: 'PixelMage',
        identifier:
          'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
      }
    );

    expect(files).toEqual([
      expect.objectContaining({
        name: 'PixelMage',
        service: 'FILE',
        identifier: 'qshare_file_brighteon-books-835-pyramids-o_7gJUg3',
        filename: 'Brighteon_Books_835_pyramids-of-giza-hidden-depths.pdf',
        mimeType: 'application/pdf',
        source: 'qshare',
        shareIdentifier:
          'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
      }),
    ]);
    expect(files[0].identifier).not.toContain('_metadata');
    expect(attachmentQshareLink(files[0])).toBe(
      'qortal://APP/Q-Share/share/PixelMage/qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata'
    );
  });

  it('parses Q-Share app links, FILE links, and embed URLs', () => {
    expect(
      parseQshareShareLink(
        'qortal://APP/Q-Share/share/PixelMage/qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata'
      )
    ).toEqual({
      name: 'PixelMage',
      identifier: 'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
    });
    expect(
      parseQdnResourceLink('qortal://FILE/PixelMage/qshare_file_abc')
    ).toEqual({
      name: 'PixelMage',
      service: 'FILE',
      identifier: 'qshare_file_abc',
    });

    const embed = buildAttachmentEmbed({
      name: 'alice',
      service: 'AUDIO',
      identifier: 'torq_file_song_abc',
      filename: 'song.mp3',
      mimeType: 'audio/mpeg',
      title: 'Song',
      shareIdentifier: 'qshare_file_song_meta_metadata',
      shareName: 'alice',
    });
    expect(embed).toContain('qortal://use-embed/ATTACHMENT?');
    expect(parseAttachmentEmbed(embed)).toEqual(
      expect.objectContaining({
        name: 'alice',
        service: 'AUDIO',
        identifier: 'torq_file_song_abc',
        filename: 'song.mp3',
        shareIdentifier: 'qshare_file_song_meta_metadata',
      })
    );
  });

  it('finds bare Q-Share identifiers in composer text', () => {
    const refs = findAttachmentRefsInText(
      'see qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata'
    );
    expect(refs[0]).toEqual(
      expect.objectContaining({
        identifier: 'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
        kind: 'identifier',
      })
    );
  });

  describe('an album from Q-Tube Music', () => {
    const SHARE = 'qshare_file_dj-sets-oliver-heldens_CYaycl_metadata';
    const SONG = 'qshare_file_dj-sets-oliver-heldens_d9ldEA';
    const LINK = `qortal://APP/NewPipe/music/album/Simon%20James/${SHARE}/${SONG}`;
    const TRACKS = [
      'Heldeep Radio #634 - Oliver Heldens',
      'Live @ Ultra Music Festival Miami 2015 - Oliver Heldens',
      'Live at A State of Trance 2026 (Saturday, Area 1) - Armin van Buuren, Oliver Heldens & Maddix',
      'Live at The Edge NYC - 2-Hour Set from Marquee Skydeck - Oliver Heldens',
    ];
    const album = {
      title: 'DJ Sets - Oliver Heldens',
      files: TRACKS.map((track, index) => ({
        filename: `${track}.m4a`,
        identifier: `qshare_file_dj-sets-oliver-heldens_${index}`,
        name: 'Simon James',
        service: 'FILE',
        mimetype: 'audio/mp4',
      })),
    };

    it('reads the album, with or without the song it was copied from', () => {
      const share = { name: 'Simon James', identifier: SHARE };
      expect(parseQTubeAlbumLink(LINK)).toEqual(share);
      expect(
        parseQTubeAlbumLink(
          `qortal://APP/Q-Tube/music/album/Simon%20James/${SHARE}`
        )
      ).toEqual(share);
      expect(
        parseQTubeAlbumLink('qortal://APP/NewPipe/music/album/a/other')
      ).toBeNull();
    });

    it('finds one whole link in the text, not the ids inside it', () => {
      expect(findAttachmentRefsInText(`listen ${LINK}`)).toEqual([]);
      expect(
        findQTubeAlbumRefs(`listen ${LINK}, and ${LINK}`).map((ref) => ref.url)
      ).toEqual([LINK]);
    });

    it('gives every song its own name, as it was written', async () => {
      qortalRequestMock.mockImplementation(
        async (request: Record<string, unknown>) =>
          request.action === 'FETCH_QDN_RESOURCE' ? album : null
      );
      const files = await resolveAttachmentInput(LINK);
      expect(
        files.map((file) => createLinkedAttachmentMedia(file).attachmentTitle)
      ).toEqual(TRACKS);
      expect(files[0].shareIdentifier).toBe(SHARE);
    });

    it('names the songs of an older post that has the album title on each', () => {
      const old = parseQshareMetadata(album, 'Simon James', {
        name: 'Simon James',
        identifier: SHARE,
      }).map((file) => ({ ...file, title: album.title }));
      expect(collectPostAttachments(old).map((file) => file.title)).toEqual(
        TRACKS.map(() => undefined)
      );
      expect(collectPostAttachments(old.slice(0, 1))[0].title).toBe(
        album.title
      );
    });
  });

  it('picks AUDIO for music and FILE for documents', () => {
    expect(
      attachmentServiceForFile({ name: 'track.mp3', type: 'audio/mpeg' })
    ).toBe('AUDIO');
    expect(
      attachmentServiceForFile({ name: 'notes.pdf', type: 'application/pdf' })
    ).toBe('FILE');
    expect(
      attachmentKind({
        mimeType: 'application/pdf',
        filename: 'book.pdf',
      })
    ).toBe('pdf');
    expect(
      attachmentKind({
        mimeType: 'text/markdown',
        filename: 'notes.md',
      })
    ).toBe('text');
    expect(
      attachmentServiceForFile({ name: 'notes.txt', type: 'text/plain' })
    ).toBe('FILE');
    expect(
      attachmentServiceForFile({
        name: 'essay.docx',
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
    ).toBe('FILE');
    expect(createTorqFileIdentifier('Hello World!', 'abc123')).toBe(
      'torq_file_hello-world_abc123'
    );
    expect(createQshareMetadataIdentifier('Hello World!', 'cvf4xO')).toBe(
      'qshare_file_hello-world_cvf4xO_metadata'
    );
    expect(defaultAttachmentTitle('notes.pdf')).toBe('notes');
    expect(defaultAttachmentTitle('bundle.zip')).toBe('bundle.zip');
    expect(humanizeAttachmentLabel('subscreen_trailervid_ddb3e3e1af3bb53e')).toBe(
      'Trailer'
    );
    expect(
      humanizeAttachmentLabel(
        'qshare_file_brighteon-books-835-pyramids-o_7gJUg3'
      )
    ).toBe('Brighteon Books 835 Pyramids');
    expect(
      humanizeAttachmentFilename('Bugonia - Official Trailer  IMDb.mp4')
    ).toBe('Bugonia - Official Trailer IMDb.mp4');
    expect(humanizeAttachmentFilename('meeting-notes.pdf')).toBe(
      'Meeting Notes.pdf'
    );
    expect(humanizeAttachmentFilename('notes.pdf')).toBe('notes.pdf');
    expect(humanizeAttachmentLabel('Meeting Notes')).toBe('Meeting Notes');
    expect(defaultAttachmentTitle('GO 3.0 v0.0.19')).toBe('GO 3.0 v0.0.19');
    expect(defaultAttachmentTitle('GO 3.0')).toBe('GO 3.0');
    expect(humanizeAttachmentFilename('go-3.0-v0.0.19.apk')).toBe(
      'Go 3.0 v0.0.19.apk'
    );
    const described = buildQshareDescription({
      title: 'Notes',
      postText: 'Here is a file',
      postLink: 'qortal://APP/Torq/post/alice/POST_1',
    });
    expect(described.body).toBe(
      'Here is a file\n\nqortal://APP/Torq/post/alice/POST_1'
    );
    const long = buildQshareDescription({
      title: 'Notes',
      postText: 'word '.repeat(80),
      postLink: 'qortal://APP/Torq/post/alice/POST_1',
    });
    expect(long.body.length).toBeGreaterThan(240);
    expect(long.resource.length).toBeLessThanOrEqual(240);
    expect(long.resource.endsWith('qortal://APP/Torq/post/alice/POST_1')).toBe(
      true
    );
    expect(normalizeAttachmentFilename('meeting-notes', 'notes.pdf')).toBe(
      'meeting-notes.pdf'
    );
    expect(normalizeAttachmentFilename('report.txt', 'notes.pdf')).toBe(
      'report.txt'
    );
    expect(normalizeAttachmentFilename('bad/name?.md', 'notes.md')).toBe(
      'badname.md'
    );
    expect(fileWithName(new File(['x'], 'old.pdf'), 'new-name').name).toBe(
      'new-name.pdf'
    );
    expect(
      filterPublishableFiles([
        new File(['# hi'], 'notes.md', { type: '' }),
        new File(['x'], 'clip.mp4', { type: 'video/mp4' }),
      ]).accepted.map((file) => file.name)
    ).toEqual(['notes.md']);
  });

  it('resolves a metadata identifier through SEARCH + FETCH', async () => {
    qortalRequestMock.mockImplementation(async (request: { action: string }) => {
      if (request.action === 'SEARCH_QDN_RESOURCES') {
        return [
          {
            name: 'PixelMage',
            identifier:
              'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
            service: 'DOCUMENT',
            created: 2,
          },
        ];
      }
      if (request.action === 'FETCH_QDN_RESOURCE') {
        return {
          title: 'Pyramids',
          files: [
            {
              filename: 'book.pdf',
              identifier: 'qshare_file_brighteon-books-835-pyramids-o_7gJUg3',
              name: 'PixelMage',
              service: 'FILE',
              mimetype: 'application/pdf',
            },
          ],
        };
      }
      return [];
    });

    await expect(
      resolveAttachmentInput(
        'qortal://APP/Q-Share/share/PixelMage/qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata'
      )
    ).resolves.toEqual([
      expect.objectContaining({
        identifier: 'qshare_file_brighteon-books-835-pyramids-o_7gJUg3',
        shareIdentifier:
          'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata',
        service: 'FILE',
        filename: 'book.pdf',
      }),
    ]);
  });

  it('resolves a bare identifier on any QDN service', async () => {
    const searches: Array<Record<string, unknown>> = [];
    qortalRequestMock.mockImplementation(async (request: Record<string, unknown>) => {
      if (request.action === 'SEARCH_QDN_RESOURCES') {
        searches.push(request);
        return [
          {
            name: 'Simon James',
            service: 'DOCUMENT',
            identifier: 'subscreen_trailer_ddb3e3e1af3bb53e',
            created: 9,
          },
          {
            name: 'Simon James',
            service: 'VIDEO',
            identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
            created: 4,
            size: 100,
          },
        ];
      }
      if (request.action === 'GET_QDN_RESOURCE_PROPERTIES') {
        return {
          filename: 'Bugonia - Official Trailer  IMDb.mp4',
          mimeType: 'video/mp4',
          size: 27849392,
          title: 'Bugonia 2025 trailer',
        };
      }
      return [];
    });

    await expect(
      resolveAttachmentInput('subscreen_trailervid_ddb3e3e1af3bb53e')
    ).resolves.toEqual([
      expect.objectContaining({
        name: 'Simon James',
        service: 'VIDEO',
        identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
        filename: 'Bugonia - Official Trailer  IMDb.mp4',
        mimeType: 'video/mp4',
        title: 'Bugonia 2025 trailer',
        size: 27849392,
      }),
    ]);
    expect(searches[0]?.service).toBeUndefined();

    await expect(resolveAttachmentInput('subscreen_trailer')).resolves.toEqual([]);
  });
});

describe('typedQdnBlob', () => {
  it('retypes octet-stream bytes as application/pdf', () => {
    const raw = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
      type: 'application/octet-stream',
    });
    const typed = typedQdnBlob(raw, 'application/pdf');
    expect(typed.type).toBe('application/pdf');
  });
});

describe('blobHasPdfMagic', () => {
  it('detects a %PDF header', async () => {
    const pdf = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])]);
    await expect(blobHasPdfMagic(pdf)).resolves.toBe(true);
    await expect(
      blobHasPdfMagic(new Blob([new Uint8Array([0x00, 0x01, 0x02, 0x03])]))
    ).resolves.toBe(false);
  });
});

describe('waitForQdnResource', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports fetch progress until the resource is ready', async () => {
    let tick = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        tick += 1;
        if (tick < 2) {
          return {
            ok: true,
            json: async () => ({ status: 'DOWNLOADING', percentLoaded: 40 }),
          };
        }
        return {
          ok: true,
          json: async () => ({ status: 'READY', percentLoaded: 100 }),
        };
      }
      return { ok: true };
    });

    const progress: Array<{ percent: number; ready: boolean; status: string }> =
      [];
    await expect(
      waitForQdnResource('alice', 'AUDIO', 'song', {
        onProgress: (item) =>
          progress.push({
            percent: item.percent,
            ready: item.ready,
            status: item.status,
          }),
      })
    ).resolves.toBe(true);
    expect(progress.some((item) => item.percent === 40 && !item.ready)).toBe(
      true
    );
    expect(progress.at(-1)).toEqual({
      percent: 100,
      ready: true,
      status: 'READY',
    });
  });

  it('waits out DOWNLOADED and BUILDING, which the node cannot serve yet', async () => {
    vi.useFakeTimers();
    const statuses = [
      { status: 'DOWNLOADED', percentLoaded: 100 },
      { status: 'BUILDING', percentLoaded: 100 },
      { status: 'READY', percentLoaded: 100 },
    ];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        const next = statuses.shift() ?? { status: 'READY' };
        return { ok: true, json: async () => next };
      }
      return { ok: false };
    });
    const seen: string[] = [];
    let done = false;
    const wait = waitForQdnResource('alice', 'IMAGE', 'photo', {
      onProgress: ({ status, ready }) => seen.push(`${status} ${ready}`),
    }).then((ready) => {
      done = true;
      return ready;
    });

    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(false);
      // Unpacking takes moments: it looks again long before the usual 800ms.
      await vi.advanceTimersByTimeAsync(400);
      expect(done).toBe(true);
      await expect(wait).resolves.toBe(true);
      expect(seen).toEqual([
        ' false',
        'DOWNLOADED false',
        'BUILDING false',
        'READY true',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nudges the node with HEAD so a ready file is not downloaded', async () => {
    const methods: string[] = [];
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes('/resource/status/')) {
          return { ok: true, json: async () => ({ status: 'READY' }) };
        }
        methods.push(init?.method || 'GET');
        return { ok: true };
      }
    );

    await expect(waitForQdnResource('alice', 'AUDIO', 'song')).resolves.toBe(
      true
    );
    expect(methods).toEqual(['HEAD']);
  });

  it('stops at a status the caller says will not change', async () => {
    const statusUrls: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        statusUrls.push(String(input));
        return { ok: true, json: async () => ({ status: 'NOT_PUBLISHED' }) };
      }
      return { ok: false };
    });

    await expect(
      waitForQdnResource('alice', 'THUMBNAIL', 'qortal_group_avatar_7', {
        giveUpOn: ['NOT_PUBLISHED'],
      })
    ).resolves.toBe(false);
    expect(statusUrls).toHaveLength(1);
  });

  it('asks a caller’s test whether a status is final', async () => {
    const statuses = ['NOT_PUBLISHED', 'BLOCKED'];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        return { ok: true, json: async () => ({ status: statuses.shift() }) };
      }
      return { ok: true };
    });
    const seen: string[] = [];

    await expect(
      waitForQdnResource('alice', 'IMAGE', 'meme', {
        giveUpOn: (status) => {
          seen.push(status);
          return status === 'BLOCKED';
        },
        pollDelayMs: () => 0,
      })
    ).resolves.toBe(false);
    expect(seen).toEqual(['NOT_PUBLISHED', 'BLOCKED']);
  });

  it('checks again after the pause the caller asks for', async () => {
    vi.useFakeTimers();
    const checks: number[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        checks.push(Date.now());
        return { ok: true, json: async () => ({ status: 'DOWNLOADING' }) };
      }
      return { ok: true };
    });

    try {
      void waitForQdnResource('alice', 'IMAGE', 'meme', {
        pollDelayMs: (check) => (check + 1) * 1_000,
        timeoutMs: 60_000,
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(checks).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(999);
      expect(checks).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(checks).toHaveLength(2);
      // The second pause is longer.
      await vi.advanceTimersByTimeAsync(1_999);
      expect(checks).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(checks).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops checking once its signal aborts', async () => {
    vi.useFakeTimers();
    let checks = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        checks += 1;
        return { ok: true, json: async () => ({ status: 'DOWNLOADING' }) };
      }
      return { ok: true };
    });
    const controller = new AbortController();
    const progress: string[] = [];

    try {
      const wait = waitForQdnResource('alice', 'IMAGE', 'meme', {
        signal: controller.signal,
        onProgress: (item) => progress.push(item.status),
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(checks).toBe(1);
      controller.abort();
      await expect(wait).resolves.toBe(false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(checks).toBe(1);
      // Called off, not timed out.
      expect(progress).not.toContain('TIMEOUT');
    } finally {
      vi.useRealTimers();
    }
  });

  it('cuts a slow status check short when its signal aborts', async () => {
    vi.useFakeTimers();
    const signals: Array<AbortSignal | null | undefined> = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal);
      if (!String(input).includes('/resource/status/')) {
        return Promise.resolve({ ok: true });
      }
      // A node that never answers: only the abort ends the request.
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('The user aborted a request.', 'AbortError'))
        );
      });
    });
    const controller = new AbortController();
    const progress: string[] = [];

    try {
      let result: boolean | undefined;
      void waitForQdnResource('alice', 'IMAGE', 'meme', {
        signal: controller.signal,
        onProgress: (item) => progress.push(item.status),
      }).then((ready) => {
        result = ready;
      });
      await vi.advanceTimersByTimeAsync(0);
      controller.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(result).toBe(false);
      // Both the HEAD nudge and the status check heard the abort.
      expect(signals).toEqual([controller.signal, controller.signal]);
      // An abort is the caller stopping, not a failure.
      expect(progress).not.toContain('TIMEOUT');
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips the pause when aborted while a check was answering', async () => {
    vi.useFakeTimers();
    let checks = 0;
    // A slow answer that arrives even after the abort.
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/resource/status/')) {
        checks += 1;
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        return { ok: true, json: async () => ({ status: 'DOWNLOADING' }) };
      }
      return { ok: true };
    });
    const controller = new AbortController();

    try {
      let result: boolean | undefined;
      void waitForQdnResource('alice', 'IMAGE', 'meme', {
        signal: controller.signal,
        pollDelayMs: () => 8_000,
      }).then((ready) => {
        result = ready;
      });
      await vi.advanceTimersByTimeAsync(500);
      controller.abort();
      await vi.advanceTimersByTimeAsync(500);
      expect(result).toBe(false);
      expect(checks).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
