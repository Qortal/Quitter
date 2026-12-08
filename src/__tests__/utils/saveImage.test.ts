import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  filenameForImageDataUrl,
  saveImageFromDataUrl,
} from '../../utils/saveImage';

const pngBytes = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  ),
  (char) => char.charCodeAt(0)
);

function dataUrl(bytes: Uint8Array, mime = 'image/png') {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return `data:${mime};base64,${btoa(binary)}`;
}

describe('filenameForImageDataUrl', () => {
  it('uses the data URL mime type for the file extension', () => {
    expect(filenameForImageDataUrl('data:image/png;base64,aaa', 0)).toBe(
      'torq-photo-1.png'
    );
    expect(filenameForImageDataUrl('data:image/jpeg;base64,aaa', 3)).toBe(
      'torq-photo-4.jpg'
    );
    expect(filenameForImageDataUrl('data:image/gif;base64,aaa', 1)).toBe(
      'torq-photo-2.gif'
    );
    expect(filenameForImageDataUrl('/arbitrary/IMAGE/alice/gif-1.gif', 0)).toBe(
      'torq-photo-1.gif'
    );
    expect(
      filenameForImageDataUrl('data:image/jpeg;base64,aaa', 0, 'Simon James')
    ).toBe('torq-photo-Simon James-1.jpg');
    expect(
      filenameForImageDataUrl('data:image/png;base64,aaa', 1, 'a/b:c')
    ).toBe('torq-photo-a b c-2.png');
  });
});

describe('saveImageFromDataUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('sends a data URL to Hub as a blob without fetching it', async () => {
    const source = dataUrl(pngBytes, 'image/jpeg');
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(saveImageFromDataUrl(source, 'torq-photo-1.jpg')).resolves.toBe(
      'saved'
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(qortalRequest).toHaveBeenCalledTimes(1);
    const payload = qortalRequest.mock.calls[0][0] as {
      action: string;
      filename: string;
      mimeType: string;
      blob: Blob;
    };
    expect(payload.action).toBe('SAVE_FILE');
    expect(payload.filename).toBe('torq-photo-1.png');
    expect(payload.mimeType).toBe('image/png');
    expect(payload.blob).toBeInstanceOf(Blob);
    expect(payload.blob.type).toBe('image/png');
    expect(new Uint8Array(await payload.blob.arrayBuffer())).toEqual(pngBytes);
  });

  it('reads a data URL that has line breaks in the base64', async () => {
    const encoded = btoa('photo');
    const broken = `data:image/webp;base64,${encoded.slice(0, 4)}\n${encoded.slice(4)}`;
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;

    await saveImageFromDataUrl(broken, 'torq-photo-1.webp');

    const blob = qortalRequest.mock.calls[0][0].blob as Blob;
    expect(await blob.text()).toBe('photo');
    expect(blob.type).toBe('image/webp');
  });

  it('loads a QDN image and saves that blob', async () => {
    const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const fetchSpy = vi.fn(async (url: string) => {
      if (String(url).includes('async=false')) {
        return new Response(gif, {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream' },
        });
      }
      return new Response('nope', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const qortalRequest = vi.fn().mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;

    await saveImageFromDataUrl(
      '/arbitrary/IMAGE/alice/gif-1?async=true',
      'torq-photo-1.jpg'
    );

    expect(String(fetchSpy.mock.calls[0][0])).toContain('async=false');
    const payload = qortalRequest.mock.calls[0][0] as {
      filename: string;
      mimeType: string;
      blob: Blob;
    };
    expect(payload.filename).toBe('torq-photo-1.gif');
    expect(payload.mimeType).toBe('image/gif');
    expect(payload.blob.type).toBe('image/gif');
  });

  it('downloads when Hub rejects the save', async () => {
    const qortalRequest = vi
      .fn()
      .mockRejectedValue({ error: 'Missing fields: blob' });
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await expect(
      saveImageFromDataUrl(dataUrl(pngBytes), 'torq-photo-1.png')
    ).resolves.toBe('saved');

    expect(click).toHaveBeenCalled();
  });

  it('does not download again when the user cancels Hub’s save dialog', async () => {
    const qortalRequest = vi
      .fn()
      .mockRejectedValue({ error: 'User declined request' });
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await expect(
      saveImageFromDataUrl(dataUrl(pngBytes), 'torq-photo-1.png')
    ).resolves.toBe('cancelled');

    expect(click).not.toHaveBeenCalled();
  });

  it('throws when the image cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('missing', { status: 404 }))
    );

    await expect(
      saveImageFromDataUrl('/arbitrary/IMAGE/alice/missing', 'torq-photo-1.jpg')
    ).rejects.toThrow("Couldn't read this image.");
  });
});
