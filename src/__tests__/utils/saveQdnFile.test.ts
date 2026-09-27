import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PostAttachment } from '../../utils/qdnAttachments';

vi.mock('../../utils/qdnAttachments', async () => {
  const actual = await vi.importActual<typeof import('../../utils/qdnAttachments')>(
    '../../utils/qdnAttachments'
  );
  return {
    ...actual,
    fetchQdnBlob: vi.fn(
      async () => new Blob(['picture'], { type: 'image/png' })
    ),
  };
});

import { saveQdnFile } from '../../utils/saveQdnFile';

const attachment: PostAttachment = {
  name: 'alice',
  service: 'IMAGE',
  identifier: 'torq_file_photo',
  filename: 'photo.png',
  mimeType: 'image/png',
};

describe('saveQdnFile', () => {
  afterEach(() => {
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
    vi.restoreAllMocks();
  });

  it('sends the fetched bytes as blob so Hub can save them', async () => {
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;

    await saveQdnFile(attachment);

    const payload = qortalRequest.mock.calls[0][0] as {
      action: string;
      filename: string;
      mimeType: string;
      blob: Blob;
      location: { service: string; name: string; identifier: string };
    };
    expect(payload.action).toBe('SAVE_FILE');
    expect(payload.filename).toBe('photo-alice.png');
    expect(payload.mimeType).toBe('image/png');
    expect(payload.blob).toBeInstanceOf(Blob);
    expect(await payload.blob.text()).toBe('picture');
    expect(payload.location).toEqual({
      service: 'IMAGE',
      name: 'alice',
      identifier: 'torq_file_photo',
    });
  });
});
