import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inHubWebview, streamSaveToHub } from '../../utils/hubWebview';
import { saveImageFromDataUrl } from '../../utils/saveImage';
import {
  notifyHubDisplayedPath,
  resetHubLocationHistory,
} from '../../utils/hubLocation';

const ELECTRON_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) qortal-hub/3.0.3 Chrome/152.0.7977.65 Electron/44.1.1 Safari/537.36';

const pngHead = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngDataUrl(size: number) {
  const bytes = new Uint8Array(size);
  bytes.set(pngHead);
  for (let i = pngHead.length; i < size; i += 1) bytes[i] = i % 251;
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return { bytes, url: `data:image/png;base64,${btoa(binary)}` };
}

/** Hub's stream save as the webview Hub answers it. */
function fakeHub(options: { cancelOpen?: boolean; failWrite?: boolean } = {}) {
  const written: number[] = [];
  const calls: Array<Record<string, unknown>> = [];
  const request = vi.fn(async (params: Record<string, unknown>) => {
    calls.push(params);
    switch (params.action) {
      case 'FILE_SAVE_OPEN':
        if (options.cancelOpen) {
          throw {
            error: 'SAVE_CANCELLED',
            code: 'SAVE_CANCELLED',
            message: 'Saving failed',
          };
        }
        return { saveId: 'save-1', maxChunkBytes: 256 * 1024 };
      case 'FILE_SAVE_WRITE': {
        if (options.failWrite) {
          throw { error: 'SAVE_IO_ERROR', code: 'SAVE_IO_ERROR' };
        }
        const data = params.data as Uint8Array;
        expect(params.offset).toBe(written.length);
        data.forEach((byte) => written.push(byte));
        return { bytesWritten: written.length };
      }
      case 'FILE_SAVE_FINISH':
        return { saved: true };
      case 'FILE_SAVE_ABORT':
        return { aborted: true };
      default:
        throw new Error(`unexpected ${String(params.action)}`);
    }
  });
  return { request, calls, written };
}

describe('Hub webview', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ELECTRON_UA);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetHubLocationHistory();
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('is told apart from a framed Hub and from a browser', () => {
    expect(inHubWebview()).toBe(true);

    const parent = {} as Window;
    vi.spyOn(window, 'top', 'get').mockReturnValue(parent);
    expect(inHubWebview()).toBe(false);

    vi.restoreAllMocks();
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 Chrome/152'
    );
    expect(inHubWebview()).toBe(false);
  });

  it('saves a photo in byte chunks through Hub’s own save dialog', async () => {
    const { bytes, url } = pngDataUrl(600 * 1024);
    const hub = fakeHub();
    (globalThis as { qortalRequest?: unknown }).qortalRequest = hub.request;

    await expect(saveImageFromDataUrl(url, 'torq-photo-1.png')).resolves.toBe(
      'saved'
    );

    expect(hub.calls.map((call) => call.action)).toEqual([
      'FILE_SAVE_OPEN',
      'FILE_SAVE_WRITE',
      'FILE_SAVE_WRITE',
      'FILE_SAVE_WRITE',
      'FILE_SAVE_FINISH',
    ]);
    expect(hub.calls[0]).toMatchObject({
      filename: 'torq-photo-1.png',
      size: bytes.length,
    });
    expect(hub.calls.some((call) => call.action === 'SAVE_FILE')).toBe(false);
    expect(new Uint8Array(hub.written)).toEqual(bytes);
  });

  it('says nothing was saved when the save dialog is cancelled', async () => {
    const hub = fakeHub({ cancelOpen: true });
    const blob = new Blob([new Uint8Array(pngHead)], { type: 'image/png' });

    await expect(
      streamSaveToHub(hub.request, blob, 'torq-photo-1.png')
    ).resolves.toBe('cancelled');
    expect(hub.calls).toHaveLength(1);
  });

  it('gives up the half-written file when a chunk fails', async () => {
    const hub = fakeHub({ failWrite: true });
    const blob = new Blob([new Uint8Array(pngHead)], { type: 'image/png' });

    await expect(
      streamSaveToHub(hub.request, blob, 'torq-photo-1.png')
    ).rejects.toMatchObject({ code: 'SAVE_IO_ERROR' });
    expect(hub.calls[hub.calls.length - 1]).toEqual({
      action: 'FILE_SAVE_ABORT',
      saveId: 'save-1',
    });
  });

  it('tells Hub the page on screen through Torq’s own window', () => {
    const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});

    notifyHubDisplayedPath('/post/alice/POST_9');

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedHandler: 'UI',
        action: 'NAVIGATION_HISTORY',
        payload: expect.objectContaining({
          customQDNHistoryPaths: ['/post/alice/POST_9'],
        }),
      }),
      '*'
    );
  });
});
