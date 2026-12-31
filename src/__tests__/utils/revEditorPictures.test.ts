import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// revMedia's imports reach qapp-core, which needs Qortal.
vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
}));

import {
  REV_THUMB_HEIGHT,
  makeRevThumb,
  stillFromVideo,
  videoStillReady,
} from '../../utils/revEditorPictures';

/** A video element as the stage shows it, with what jsdom can't play. */
function video(state: {
  readyState?: number;
  paused?: boolean;
  currentTime?: number;
  duration?: number;
  videoWidth?: number;
  videoHeight?: number;
}) {
  const element = document.createElement('video');
  for (const [key, value] of Object.entries(state)) {
    Object.defineProperty(element, key, { value, configurable: true });
  }
  return element;
}

describe('revEditorPictures', () => {
  const drawImage = vi.fn();
  const close = vi.fn();
  const createImageBitmap = vi.fn(
    async (_source: unknown, options: ImageBitmapOptions) =>
      ({
        width: options.resizeWidth ?? 101,
        height: options.resizeHeight ?? 0,
        close,
      }) as unknown as ImageBitmap
  );

  beforeEach(() => {
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      function (callback, type) {
        callback(new Blob(['small'], { type }));
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('makes a thumbnail the strip’s height from a photo', async () => {
    const photo = new Blob(['photo'], { type: 'image/jpeg' });
    const thumb = await makeRevThumb(photo);
    expect(thumb?.type).toBe('image/webp');
    expect(createImageBitmap).toHaveBeenCalledWith(photo, {
      imageOrientation: 'from-image',
      resizeHeight: REV_THUMB_HEIGHT,
      resizeQuality: 'medium',
    });
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('gives no thumbnail where the browser can’t make one', async () => {
    createImageBitmap.mockRejectedValueOnce(new Error('bad image'));
    expect(await makeRevThumb(new Blob(['x']))).toBeNull();

    vi.stubGlobal('createImageBitmap', undefined);
    expect(await makeRevThumb(new Blob(['x']))).toBeNull();
  });

  it('waits half a second into a playing video, or takes a stopped one', () => {
    const playing = { readyState: 4, paused: false, duration: 10 };
    expect(videoStillReady(video({ ...playing, currentTime: 0 }))).toBe(false);
    expect(videoStillReady(video({ ...playing, currentTime: 0.5 }))).toBe(true);
    // A short one: its middle.
    expect(
      videoStillReady(video({ ...playing, duration: 0.4, currentTime: 0.2 }))
    ).toBe(true);
    expect(videoStillReady(video({ readyState: 2, paused: true }))).toBe(true);
    expect(videoStillReady(video({ readyState: 1, paused: true }))).toBe(false);
  });

  it('takes a still from a video on screen, at most 1080 pixels long', async () => {
    const still = await stillFromVideo(
      video({ readyState: 4, videoWidth: 2160, videoHeight: 3840 })
    );
    expect(still.type).toBe('image/webp');
    expect(createImageBitmap).toHaveBeenCalledWith(
      expect.any(HTMLVideoElement),
      { resizeWidth: 608, resizeHeight: 1080, resizeQuality: 'high' }
    );

    await expect(
      stillFromVideo(video({ readyState: 1, videoWidth: 1, videoHeight: 1 }))
    ).rejects.toThrow("This video's picture couldn't be read.");
  });
});
