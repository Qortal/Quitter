import { describe, expect, it, vi } from 'vitest';
import { createAnonVoteKey } from '../../utils/anonPoll';
import { publishPost, publishReply, updatePost } from '../../utils/postQdn';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

describe('publishPost attachments', () => {
  it('publishes a FILE resource and stores a reference, not the bytes', async () => {
    const file = new File(['hello-bytes'], 'notes.pdf', {
      type: 'application/pdf',
    });
    const publishMultipleResources = vi.fn(async () => undefined);
    const addNewResources = vi.fn();
    const updateNewResources = vi.fn();

    await publishPost({
      text: 'Here is a file',
      media: [
        {
          type: 'file',
          file,
          preview: '',
          attachmentTitle: 'Notes',
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_1',
        hashString: async () => 'hash',
      },
      addNewResources,
      userName: 'alice',
      publishMultipleResources,
      updateNewResources,
    });

    expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    const resources = publishMultipleResources.mock.calls[0][0];
    const fileResource = resources.find(
      (item: { service?: string }) => item.service === 'FILE'
    );
    const postResource = resources.find(
      (item: { identifier?: string }) => item.identifier === 'POST_1'
    );
    expect(fileResource).toEqual(
      expect.objectContaining({
        service: 'FILE',
        file,
        name: 'alice',
        filename: 'notes.pdf',
      })
    );
    expect(fileResource.identifier).toMatch(/^qshare_file_notes_/);
    expect(fileResource.identifier).not.toContain('_metadata');
    expect(fileResource.tag1).toBe('qshare_file_');
    expect(fileResource.description).toContain('Here is a file');
    expect(fileResource.description).toContain(
      'qortal://APP/Torq/post/alice/POST_1'
    );

    const catalog = resources.find(
      (item: { identifier?: string; service?: string }) =>
        item.service === 'DOCUMENT' &&
        String(item.identifier || '').endsWith('_metadata')
    );
    expect(catalog).toEqual(
      expect.objectContaining({
        service: 'DOCUMENT',
        filename: 'video_metadata.json',
        tag1: 'qshare_file_',
        description: expect.stringContaining('Here is a file'),
      })
    );
    const catalogJson = JSON.parse(atob(catalog.base64));
    expect(catalogJson.fullDescription).toBe(
      'Here is a file\n\nqortal://APP/Torq/post/alice/POST_1'
    );
    expect(catalogJson.htmlDescription).toBe(catalogJson.fullDescription);

    const post = JSON.parse(atob(postResource.base64));
    expect(post.attachments[0]).toEqual(
      expect.objectContaining({
        name: 'alice',
        service: 'FILE',
        filename: 'notes.pdf',
        title: 'Notes',
        source: 'upload',
        shareIdentifier: catalog.identifier,
      })
    );
    expect(post.attachments[0].identifier).not.toContain('_metadata');
    expect(JSON.stringify(post)).not.toContain('hello-bytes');
    expect(post.text).toContain('qortal://use-embed/ATTACHMENT?');
  });

  it('publishes the edited filename', async () => {
    const file = new File(['hello-bytes'], 'notes.pdf', {
      type: 'application/pdf',
    });
    const publishMultipleResources = vi.fn(async () => undefined);

    await publishPost({
      text: 'Renamed file',
      media: [
        {
          type: 'file',
          file,
          preview: '',
          attachmentTitle: 'Notes',
          attachmentFilename: 'agenda.pdf',
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_RENAME',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    const resources = publishMultipleResources.mock.calls[0][0];
    const fileResource = resources.find(
      (item: { service?: string }) => item.service === 'FILE'
    );
    expect(fileResource.filename).toBe('agenda.pdf');
    expect(fileResource.file.name).toBe('agenda.pdf');

    const post = JSON.parse(
      atob(
        resources.find(
          (item: { identifier?: string }) => item.identifier === 'POST_RENAME'
        ).base64
      )
    );
    expect(post.attachments[0].filename).toBe('agenda.pdf');
    expect(post.attachments[0].title).toBe('Notes');
  });

  it('publishes one shared thumbnail for many files', async () => {
    const thumb = new File(['cover'], 'cover.png', { type: 'image/png' });
    const publishMultipleResources = vi.fn(async () => undefined);

    await publishPost({
      text: 'Album',
      media: [
        {
          type: 'file',
          file: new File(['a'], 'one.mp3', { type: 'audio/mpeg' }),
          preview: '',
          attachmentTitle: 'One',
          thumbnailFile: thumb,
          sharedThumbnailId: 'abc123',
        },
        {
          type: 'file',
          file: new File(['b'], 'two.mp3', { type: 'audio/mpeg' }),
          preview: '',
          attachmentTitle: 'Two',
          thumbnailFile: thumb,
          sharedThumbnailId: 'abc123',
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_2',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    const resources = publishMultipleResources.mock.calls[0][0];
    const covers = resources.filter(
      (item: { service?: string }) =>
        item.service === 'IMAGE' || item.service === 'THUMBNAIL'
    );
    const files = resources.filter(
      (item: { service?: string; file?: unknown }) =>
        item.service === 'FILE' && item.file
    );
    expect(files).toHaveLength(2);
    expect(covers).toHaveLength(1);
    expect(covers[0].identifier).toBe('torq_thumb_abc123');
    expect(covers[0].service).toBe('IMAGE');
    expect(covers[0].filename).toMatch(/cover\.(png|jpg|jpeg|webp)$/i);

    const post = JSON.parse(
      atob(
        resources.find(
          (item: { identifier?: string }) => item.identifier === 'POST_2'
        ).base64
      )
    );
    expect(post.attachments[0].thumbnail.identifier).toBe('torq_thumb_abc123');
    expect(post.attachments[1].thumbnail.identifier).toBe('torq_thumb_abc123');
    expect(post.attachments[0].shareIdentifier).toMatch(/_metadata$/);

    const catalog = resources.find(
      (item: { identifier?: string; service?: string }) =>
        item.service === 'DOCUMENT' &&
        String(item.identifier || '').endsWith('_metadata')
    );
    const catalogDoc = JSON.parse(atob(catalog.base64));
    expect(catalogDoc.videoImage).toContain('torq_thumb_abc123');
  });

  it('keeps attachment embeds on text only, not in published richText', async () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=alice&identifier=song-1&service=AUDIO&fileName=night.mp3';
    const publishMultipleResources = vi.fn(async () => undefined);

    await publishPost({
      text: `Night drive\n\n${embed}`,
      richText: `<b>Night drive</b><p>${embed}</p>`,
      media: [
        {
          type: 'file',
          file: new File(['a'], 'night.mp3', { type: 'audio/mpeg' }),
          preview: '',
          attachmentTitle: 'Night drive',
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_RICH',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    const post = JSON.parse(
      atob(
        publishMultipleResources.mock.calls[0][0].find(
          (item: { identifier?: string }) => item.identifier === 'POST_RICH'
        ).base64
      )
    );
    expect(post.text).toContain('qortal://use-embed/ATTACHMENT?');
    expect(post.richText).toBe('<b>Night drive</b>');
    expect(post.richText).not.toContain('qortal://');
  });

  it('keeps a linked QDN video on the post without uploading a new file', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const sourceUrl =
      'qortal://use-embed/ATTACHMENT?name=Simon+James&service=VIDEO&identifier=subscreen_trailervid_ddb3e3e1af3bb53e&mimeType=video%2Fmp4&fileName=trailer.mp4';

    await publishPost({
      text: 'Bugonia Trailer',
      media: [
        {
          type: 'file',
          file: new File([], 'Bugonia Official Trailer IMDb.mp4', {
            type: 'video/mp4',
          }),
          preview: '',
          sourceUrl,
          attachmentTitle: 'Bugonia Official Trailer',
          attachmentFilename: 'Bugonia Official Trailer IMDb.mp4',
          existingAttachment: {
            name: 'Simon James',
            service: 'VIDEO',
            identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
            filename: 'Bugonia Official Trailer IMDb.mp4',
            mimeType: 'video/mp4',
            size: 27929256,
            source: 'qdn',
            title: 'Bugonia Official Trailer',
          },
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_VIDEO',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'Simon James',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    const resources = publishMultipleResources.mock.calls[0][0];
    expect(
      resources.some((item: { service?: string }) => item.service === 'FILE')
    ).toBe(false);
    const post = JSON.parse(
      atob(
        resources.find(
          (item: { identifier?: string }) => item.identifier === 'POST_VIDEO'
        ).base64
      )
    );
    expect(post.attachments).toEqual([
      expect.objectContaining({
        name: 'Simon James',
        service: 'VIDEO',
        identifier: 'subscreen_trailervid_ddb3e3e1af3bb53e',
        mimeType: 'video/mp4',
        filename: 'Bugonia Official Trailer IMDb.mp4',
      }),
    ]);
    expect(post.text.match(/use-embed\/ATTACHMENT/g)).toHaveLength(1);
    expect(post.text).toContain('subscreen_trailervid_ddb3e3e1af3bb53e');
  });
});

describe('updatePost removed media', () => {
  it('drops a removed picture and a removed file link', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const fileUrl =
      'qortal://use-embed/ATTACHMENT?name=alice&service=FILE&identifier=file-1&mimeType=application%2Fpdf&fileName=notes.pdf';

    await updatePost(
      'alice',
      'POST_1',
      `Updated caption\n\n${fileUrl}`,
      { hashString: async () => 'hash' },
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
        },
        data: {
          text: `Old caption\n\n${fileUrl}`,
          timestamp: 1,
          name: 'alice',
          images: [{ src: 'old-picture' }],
          attachments: [
            {
              name: 'alice',
              service: 'FILE',
              identifier: 'file-1',
              filename: 'notes.pdf',
              mimeType: 'application/pdf',
            },
          ],
        },
      },
      publishMultipleResources,
      []
    );

    const resources = publishMultipleResources.mock.calls[0][0];
    const post = JSON.parse(
      atob(
        resources.find(
          (item: { identifier?: string }) => item.identifier === 'POST_1'
        ).data64
      )
    );
    expect(post.text).toBe('Updated caption');
    expect(post.images).toBeUndefined();
    expect(post.attachments).toBeUndefined();
    expect(post.text).not.toContain('file-1');
    expect(post.revisions).toBeUndefined();
  });
});

describe('updatePost attachment thumbnails', () => {
  it('publishes a new cover for an attachment already on the post', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const audio = {
      name: 'alice',
      service: 'FILE',
      identifier: 'qshare_file_song_abc123',
      filename: 'song.m4a',
      mimeType: 'audio/mp4',
      title: 'Song',
    };
    const cover = new File([new Uint8Array(16)], 'cover.jpg', {
      type: 'image/jpeg',
    });

    await updatePost(
      'alice',
      'POST_1',
      'My vibe',
      { hashString: async () => 'hash' },
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
        },
        data: {
          text: 'My vibe',
          timestamp: 1,
          name: 'alice',
          attachments: [audio],
        },
      },
      publishMultipleResources,
      [
        {
          type: 'file',
          file: new File([], 'song.m4a', { type: 'audio/mp4' }),
          preview: 'blob:cover',
          existingAttachment: audio,
          attachmentTitle: 'Song',
          attachmentFilename: 'song.m4a',
          thumbnailFile: cover,
          thumbnailPreview: 'blob:cover',
        },
      ]
    );

    const resources = publishMultipleResources.mock.calls[0][0];
    // The audio itself is not uploaded again; only its new cover is.
    expect(
      resources.some((item: { service?: string }) => item.service === 'FILE')
    ).toBe(false);
    const thumb = resources.find(
      (item: { service?: string }) => item.service === 'IMAGE'
    );
    expect(thumb).toEqual(
      expect.objectContaining({
        identifier: 'qshare_file_song_abc123_thumb',
        name: 'alice',
      })
    );
    const post = JSON.parse(
      atob(
        resources.find(
          (item: { identifier?: string }) => item.identifier === 'POST_1'
        ).data64
      )
    );
    expect(post.attachments[0]).toEqual(
      expect.objectContaining({
        identifier: 'qshare_file_song_abc123',
        thumbnail: {
          name: 'alice',
          service: 'IMAGE',
          identifier: 'qshare_file_song_abc123_thumb',
        },
      })
    );
  });
});

describe('updatePost replaced attachment cover', () => {
  it('gives a replaced cover a new identifier so feeds do not keep the old one', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const audio = {
      name: 'alice',
      service: 'FILE',
      identifier: 'qshare_file_song_abc123',
      filename: 'song.m4a',
      mimeType: 'audio/mp4',
      thumbnail: {
        name: 'alice',
        service: 'IMAGE' as const,
        identifier: 'qshare_file_song_abc123_thumb',
      },
    };
    await updatePost(
      'alice',
      'POST_1',
      'My vibe',
      { hashString: async () => 'hash' },
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
        },
        data: {
          text: 'My vibe',
          timestamp: 1,
          name: 'alice',
          attachments: [audio],
        },
      },
      publishMultipleResources,
      [
        {
          type: 'file',
          file: new File([], 'song.m4a', { type: 'audio/mp4' }),
          preview: 'blob:cover',
          existingAttachment: audio,
          thumbnailFile: new File([new Uint8Array(16)], 'cover.jpg', {
            type: 'image/jpeg',
          }),
          thumbnailPreview: 'blob:cover',
        },
      ]
    );
    const resources = publishMultipleResources.mock.calls[0][0];
    const thumb = resources.find(
      (item: { service?: string }) => item.service === 'IMAGE'
    );
    expect(thumb.identifier).toMatch(/^qshare_file_song_abc123_t[a-z0-9]+$/);
    expect(thumb.identifier).not.toBe('qshare_file_song_abc123_thumb');
    expect(thumb.identifier.length).toBeLessThanOrEqual(64);
  });
});

describe('formatting under a card embed', () => {
  const LINK = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
  const text = `Above the card\n\n${LINK}\n\nUnder the card`;

  function storedPost(
    publish: ReturnType<typeof vi.fn>,
    identifier: string
  ): Record<string, unknown> {
    const resource = publish.mock.calls[0][0].find(
      (item: { identifier?: string }) => item.identifier === identifier
    );
    return JSON.parse(atob(resource.base64 || resource.data64));
  }

  it('publishes the continuation formatting beside the lead', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    await publishPost({
      text,
      richTextAfter: 'Under the <i>card</i>',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'POST_AFTER',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    const post = storedPost(publishMultipleResources, 'POST_AFTER');
    expect(post.richTextAfter).toBe('Under the <i>card</i>');
    // Quitter keeps reading the plain text, in order, with the link.
    expect(post.text).toContain('Under the card');
    expect(post.text).toContain(LINK);
  });

  it('does not store the field when nothing under the card is formatted', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    await publishPost({
      text,
      richTextAfter: 'Under the card',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'POST_PLAIN',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    expect(
      'richTextAfter' in storedPost(publishMultipleResources, 'POST_PLAIN')
    ).toBe(false);
  });

  it('keeps a group post\'s words, file names and covers out of its public metadata', async () => {
    const encrypted: string[] = [];
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
      async (params: { action: string; base64?: string }) => {
        if (params.action === 'ENCRYPT_QORTAL_GROUP_DATA') {
          encrypted.push(params.base64 || '');
          return 'cipher-text';
        }
        return true;
      }
    );
    const file = new File(['minutes'], 'Board minutes.pdf', {
      type: 'application/pdf',
    });
    const identifierOperations = {
      buildIdentifier: async () => 'GROUP_POST',
      hashString: async () => 'hash',
    };
    type Resources = Array<Record<string, unknown>>;
    const publishPostResources = vi.fn(
      async (_resources: Resources) => undefined
    );
    await publishPost({
      text: 'Meeting moved #secretplan @bob',
      media: [
        {
          type: 'file',
          file,
          preview: '',
          attachmentTitle: 'Board minutes',
          thumbnailFile: new File(['cover'], 'cover.jpg', { type: 'image/jpeg' }),
        },
      ],
      identifierOperations,
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources: publishPostResources,
      updateNewResources: vi.fn(),
      groupId: 7,
    });

    const resources = publishPostResources.mock.calls[0][0];
    const post = resources.find((item) => item.identifier === 'GROUP_POST');
    const fileResource = resources.find((item) => item.service === 'FILE');
    // Hashtags and mentions would say what the encrypted post says.
    expect(post?.description).toBeUndefined();
    expect(fileResource).not.toHaveProperty('title');
    expect(fileResource).not.toHaveProperty('description');
    expect(fileResource?.filename).toBe('file.pdf');
    expect(String(fileResource?.identifier)).toMatch(/^qshare_file_file_/);
    // No cover: it would be a plain picture anyone can open.
    expect(resources.some((item) => item.service === 'IMAGE')).toBe(false);
    // The real names travel inside the encrypted post.
    const inside = JSON.parse(atob(encrypted[0]));
    expect(inside.attachments[0]).toMatchObject({
      title: 'Board minutes',
      filename: 'Board minutes.pdf',
    });

    const publishReplyResources = vi.fn(
      async (_resources: Resources) => undefined
    );
    await publishReply({
      text: 'Agreed #secretplan @carol',
      media: [],
      identifierOperations,
      addNewResources: vi.fn(),
      userName: 'alice',
      replyToPostIdentifier: 'GROUP_POST',
      replyToPostName: 'bob',
      publishMultipleResources: publishReplyResources,
      groupId: 7,
    });
    const replyResources = publishReplyResources.mock.calls[0][0];
    // Only the mark that tells the post's author of the reply.
    expect(replyResources[replyResources.length - 1]?.description).toBe(
      '~rplyhash~'
    );
  });

  it('encrypts the continuation formatting with a group post and reply', async () => {
    const encrypted: string[] = [];
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
      async (params: { action: string; base64?: string }) => {
        if (params.action === 'ENCRYPT_QORTAL_GROUP_DATA') {
          encrypted.push(params.base64 || '');
          return 'cipher-text';
        }
        return true;
      }
    );
    const identifierOperations = {
      buildIdentifier: async () => 'GROUP_POST',
      hashString: async () => 'hash',
    };

    await publishPost({
      text,
      richTextAfter: 'Under the <i>card</i>',
      media: [],
      identifierOperations,
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources: vi.fn(async () => undefined),
      updateNewResources: vi.fn(),
      groupId: 7,
    });
    await publishReply({
      text,
      richTextAfter: 'Under the <b>card</b>',
      media: [],
      identifierOperations,
      addNewResources: vi.fn(),
      userName: 'alice',
      replyToPostIdentifier: 'GROUP_POST',
      replyToPostName: 'bob',
      publishMultipleResources: vi.fn(async () => undefined),
      groupId: 7,
    });

    // Group members decrypt this; it is the only copy of the formatting.
    const [post, reply] = encrypted.map((b64) => JSON.parse(atob(b64)));
    expect(post.richTextAfter).toBe('Under the <i>card</i>');
    expect(reply.richTextAfter).toBe('Under the <b>card</b>');
  });

  it('encrypts a group post with its anon poll, voting held to another group', async () => {
    const encrypted: string[] = [];
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
      async (params: { action: string; base64?: string }) => {
        if (params.action === 'ENCRYPT_QORTAL_GROUP_DATA') {
          encrypted.push(params.base64 || '');
          return 'cipher-text';
        }
        return true;
      }
    );
    type Resources = Array<Record<string, unknown>>;
    const publishMultipleResources = vi.fn(
      async (_resources: Resources) => undefined
    );
    const poll = {
      options: [
        { id: 'opt_1', text: 'Yes' },
        { id: 'opt_2', text: 'No' },
      ],
      anonymous: true,
      voteKey: createAnonVoteKey(),
      voterRules: { groupId: 9, groupName: 'Voters' },
    };

    await publishPost({
      text: 'Ship it?',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'GROUP_POST',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
      groupId: 7,
      poll,
    });

    // The poll travels inside the encryption, the post outside holds none.
    const inside = JSON.parse(atob(encrypted[0]));
    expect(inside.poll).toEqual(poll);
    expect(inside.text).toContain('Ship it?');
    const postResource = publishMultipleResources.mock.calls[0][0].find(
      (item) => item.identifier === 'GROUP_POST'
    );
    const post = JSON.parse(atob(String(postResource?.base64)));
    expect(post).toMatchObject({ groupId: 7, text: '' });
    expect(post).not.toHaveProperty('poll');
  });

  it('re-encrypts the continuation formatting when a group post is edited', async () => {
    const encrypted: string[] = [];
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
      async (params: { action: string; base64?: string }) => {
        if (params.action === 'ENCRYPT_QORTAL_GROUP_DATA') {
          encrypted.push(params.base64 || '');
          return 'cipher-text';
        }
        return true;
      }
    );
    const existing = {
      qortalMetadata: {
        name: 'alice',
        identifier: 'GROUP_EDIT',
        service: 'DOCUMENT',
      },
      data: {
        text: '',
        timestamp: 1,
        name: 'alice',
        groupId: 7,
        encryptedContent: 'old-cipher',
      },
    };
    const decrypted = { text, richTextAfter: 'Under the <i>card</i>' };
    const edit = async (after?: string) => {
      const publish = vi.fn(async () => undefined);
      const result = await updatePost(
        'alice',
        'GROUP_EDIT',
        text,
        { hashString: async () => 'hash' },
        vi.fn(),
        existing as never,
        publish,
        [],
        decrypted,
        undefined,
        undefined,
        undefined,
        after
      );
      return { ...result, publish };
    };

    const { published, display, publish } = await edit('Under the <b>card</b>');

    expect(JSON.parse(atob(encrypted[0])).richTextAfter).toBe(
      'Under the <b>card</b>'
    );
    // Group formatting must never sit outside the encryption.
    expect(published.richTextAfter).toBeUndefined();
    expect(storedPost(publish, 'GROUP_EDIT').richTextAfter).toBeUndefined();
    // The card the author sees straight after saving shows it.
    expect(display.richTextAfter).toBe('Under the <b>card</b>');

    // Removing the formatting removes it, rather than falling back to the
    // copy that was decrypted when the editor opened.
    encrypted.length = 0;
    const cleared = await edit();
    expect('richTextAfter' in JSON.parse(atob(encrypted[0]))).toBe(false);
    expect(cleared.display.richTextAfter).toBeUndefined();
  });

  it('keeps it through an edit and drops it once the formatting is removed', async () => {
    const existing = {
      qortalMetadata: {
        name: 'alice',
        identifier: 'POST_EDIT',
        service: 'DOCUMENT',
      },
      data: {
        text,
        timestamp: 1,
        name: 'alice',
        richTextAfter: 'Under the <i>card</i>',
      },
    };

    const kept = vi.fn(async () => undefined);
    await updatePost(
      'alice',
      'POST_EDIT',
      text,
      { hashString: async () => 'hash' },
      vi.fn(),
      existing as never,
      kept,
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      'Under the <b>card</b>'
    );
    expect(storedPost(kept, 'POST_EDIT').richTextAfter).toBe(
      'Under the <b>card</b>'
    );

    const dropped = vi.fn(async () => undefined);
    await updatePost(
      'alice',
      'POST_EDIT',
      text,
      { hashString: async () => 'hash' },
      vi.fn(),
      existing as never,
      dropped,
      []
    );
    // A stale field would keep rendering the old formatting under the card.
    expect('richTextAfter' in storedPost(dropped, 'POST_EDIT')).toBe(false);
  });
});

describe('publishPost uploaded video display', () => {
  async function publishUpload(videoDisplay?: 'card') {
    const publishMultipleResources = vi.fn(async () => undefined);
    await publishPost({
      text: 'My trip',
      media: [
        {
          type: 'video',
          file: new File(['mp4-bytes'], 'sea.mp4', { type: 'video/mp4' }),
          preview: 'blob:sea',
          videoMetadata: {
            title: 'By the sea',
            description: '<p>A walk</p>',
            category: 1,
            duration: 75,
          },
          ...(videoDisplay ? { videoDisplay } : {}),
        },
      ],
      identifierOperations: {
        buildIdentifier: async () => 'POST_VIDEO',
        hashString: async () => 'hash',
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });
    const resources = publishMultipleResources.mock.calls[0][0] as Array<{
      identifier?: string;
      base64?: string;
    }>;
    const postResource = resources.find(
      (item) => item.identifier === 'POST_VIDEO'
    )!;
    return JSON.parse(atob(postResource.base64!)).videos[0];
  }

  it('keeps the card the author chose for a video uploaded with the post', async () => {
    expect(await publishUpload('card')).toEqual(
      expect.objectContaining({
        name: 'alice',
        service: 'DOCUMENT',
        source: 'upload',
        display: 'card',
      })
    );
  });

  it('shows just the player when no card was chosen', async () => {
    expect(await publishUpload()).not.toHaveProperty('display');
  });
});
