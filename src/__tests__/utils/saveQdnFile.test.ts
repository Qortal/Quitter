import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchQdnBlob,
  rememberQdnBlob,
  type PostAttachment,
} from '../../utils/qdnAttachments';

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

  it('saves the blob playback already downloaded, untouched', async () => {
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
    const song: PostAttachment = {
      name: 'alice',
      service: 'AUDIO',
      identifier: 'torq_file_song',
      filename: 'song.mp3',
      mimeType: 'audio/mpeg',
    };
    const played = new Blob(['tune'], { type: 'audio/mpeg' });
    rememberQdnBlob(song.name, song.service, song.identifier, played);
    vi.mocked(fetchQdnBlob).mockClear();

    await saveQdnFile(song);

    expect(fetchQdnBlob).not.toHaveBeenCalled();
    expect(qortalRequest).toHaveBeenCalledTimes(1);
    expect(qortalRequest.mock.calls[0][0].blob).toBe(played);
  });

  it('sends SAVE_FILE once when Save is tapped twice', async () => {
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
    vi.mocked(fetchQdnBlob).mockClear();

    await Promise.all([saveQdnFile(attachment), saveQdnFile(attachment)]);

    expect(fetchQdnBlob).toHaveBeenCalledTimes(1);
    expect(qortalRequest).toHaveBeenCalledTimes(1);
  });
});
