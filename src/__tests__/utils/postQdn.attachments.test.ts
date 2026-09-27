import { describe, expect, it, vi } from 'vitest';
import { publishPost, updatePost } from '../../utils/postQdn';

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
