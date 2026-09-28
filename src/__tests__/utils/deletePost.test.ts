import { describe, expect, it, vi } from 'vitest';
import type { QortalMetadata } from 'qapp-core';
import { deletePost, postAuxiliaryResources } from '../../utils/postQdn';
import type { Post, PostAttachment } from '../../utils/postQdn';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

const POSTED = 1_000_000_000;
const postMetadata = {
  name: 'alice',
  service: 'DOCUMENT',
  identifier: 'POST_1',
  created: POSTED,
} as QortalMetadata;

function post(extra: Partial<Post>): Post {
  return { text: 'hello', timestamp: POSTED, name: 'alice', ...extra } as Post;
}

const uploadedFile: PostAttachment = {
  name: 'alice',
  service: 'FILE',
  identifier: 'qshare_file_notes_AAA',
  filename: 'notes.pdf',
  mimeType: 'application/pdf',
  source: 'upload' as const,
  thumbnail: {
    name: 'alice',
    service: 'IMAGE',
    identifier: 'qshare_file_notes_AAA_thumb',
  },
  shareIdentifier: 'qshare_file_notes_BBB_metadata',
  shareName: 'alice',
};

describe('postAuxiliaryResources', () => {
  it('lists an uploaded video with its Q-Tube metadata', async () => {
    const lookup = vi.fn();
    const extras = await postAuxiliaryResources(
      post({
        videos: [
          {
            identifier: 'qtube_vid_clip_XYZ_metadata',
            service: 'DOCUMENT',
            name: 'alice',
            source: 'upload',
          },
        ],
      }),
      'alice',
      [POSTED],
      lookup
    );

    expect(extras).toEqual([
      {
        name: 'alice',
        service: 'DOCUMENT',
        identifier: 'qtube_vid_clip_XYZ_metadata',
      },
      { name: 'alice', service: 'VIDEO', identifier: 'qtube_vid_clip_XYZ' },
    ]);
    // The marker is enough; no need to ask Core when it was published.
    expect(lookup).not.toHaveBeenCalled();
  });

  it('keeps an older video the post only links to', async () => {
    const lookup = vi.fn(async () => ({ created: POSTED - 3 * 86_400_000 }));
    const extras = await postAuxiliaryResources(
      post({
        videos: [
          {
            identifier: 'qtube_vid_old_OLD_metadata',
            service: 'DOCUMENT',
            name: 'alice',
          },
        ],
      }),
      'alice',
      [POSTED],
      lookup
    );

    expect(lookup).toHaveBeenCalledWith({
      name: 'alice',
      service: 'VIDEO',
      identifier: 'qtube_vid_old_OLD',
    });
    expect(extras).toEqual([]);
  });

  it('deletes a video an older post uploaded seconds before itself', async () => {
    const extras = await postAuxiliaryResources(
      post({
        videos: [
          {
            identifier: 'qtube_vid_new_NEW_metadata',
            service: 'DOCUMENT',
            name: 'alice',
          },
        ],
      }),
      'alice',
      [POSTED],
      async () => ({ created: POSTED - 12_000 })
    );

    expect(extras.map((ref) => ref.service)).toEqual(['DOCUMENT', 'VIDEO']);
  });

  it('never touches a video or file published under another name', async () => {
    const extras = await postAuxiliaryResources(
      post({
        videos: [
          {
            identifier: 'qtube_vid_theirs_T_metadata',
            service: 'DOCUMENT',
            name: 'bob',
            source: 'upload',
          },
        ],
        attachments: [{ ...uploadedFile, name: 'bob' }],
      }),
      'alice',
      [POSTED],
      async () => ({ created: POSTED })
    );

    expect(extras).toEqual([]);
  });

  it('lists an uploaded file with its thumbnail and Q-Share page', async () => {
    const extras = await postAuxiliaryResources(
      post({
        attachments: [
          uploadedFile,
          // Added from QDN: someone's existing file, left alone.
          {
            ...uploadedFile,
            identifier: 'qshare_file_linked_CCC',
            source: 'qdn' as const,
            thumbnail: undefined,
            shareIdentifier: undefined,
          },
        ],
      }),
      'alice',
      [POSTED]
    );

    expect(extras).toEqual([
      { name: 'alice', service: 'FILE', identifier: 'qshare_file_notes_AAA' },
      {
        name: 'alice',
        service: 'IMAGE',
        identifier: 'qshare_file_notes_AAA_thumb',
      },
      {
        name: 'alice',
        service: 'DOCUMENT',
        identifier: 'qshare_file_notes_BBB_metadata',
      },
    ]);
  });
});

describe('deletePost', () => {
  it('deletes the post and what it uploaded in one publish', async () => {
    const deleteResource = vi.fn(async () => true);

    await deletePost(
      postMetadata,
      post({
        videos: [
          {
            identifier: 'qtube_vid_clip_XYZ_metadata',
            service: 'DOCUMENT',
            name: 'alice',
            source: 'upload',
          },
        ],
        attachments: [uploadedFile],
      }),
      deleteResource
    );

    expect(deleteResource).toHaveBeenCalledTimes(1);
    const deleted = (
      deleteResource.mock.calls[0] as unknown as [QortalMetadata[]]
    )[0].map((ref) => `${ref.service}:${ref.identifier}`);
    expect(deleted).toEqual([
      'DOCUMENT:POST_1',
      'DOCUMENT:qtube_vid_clip_XYZ_metadata',
      'VIDEO:qtube_vid_clip_XYZ',
      'FILE:qshare_file_notes_AAA',
      'IMAGE:qshare_file_notes_AAA_thumb',
      'DOCUMENT:qshare_file_notes_BBB_metadata',
    ]);
  });

  it('deletes a text post on its own', async () => {
    const deleteResource = vi.fn(async () => true);

    await deletePost(postMetadata, post({}), deleteResource);

    expect(deleteResource).toHaveBeenCalledWith([postMetadata]);
  });
});
