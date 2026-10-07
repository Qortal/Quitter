/**
 * Small pictures the Rev editor makes for itself: thumbnails for its strip,
 * and a video's still taken from the stage. Both use createImageBitmap,
 * which every browser Torq runs in has; without it they give up and the
 * editor does without.
 */
import { encodeCanvas } from './revMedia';

/** About three times the strip's 60px tiles, so they stay sharp on phones. */
export const REV_THUMB_HEIGHT = 180;
/** As captureVideoFrame's stills: at most this long on the longer side. */
const STILL_MAX_SIDE = 1080;
/** A still is taken this far in, past any fade in from black. */
const STILL_AT_SECONDS = 0.5;

function unmade(): Error {
  return new Error("This video's picture couldn't be read.");
}

async function encodeBitmap(
  bitmap: ImageBitmap,
  quality: number
): Promise<Blob> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw unmade();
    context.drawImage(bitmap, 0, 0);
    return await encodeCanvas(canvas, quality);
  } finally {
    bitmap.close();
  }
}

/**
 * A small copy of a photo or a video's still for the strip, so a set of
 * camera photos isn't decoded at full size for tiles 60px tall. Null when
 * it can't be made.
 */
export async function makeRevThumb(source: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(source, {
      imageOrientation: 'from-image',
      resizeHeight: REV_THUMB_HEIGHT,
      resizeQuality: 'medium',
    });
    return await encodeBitmap(bitmap, 0.8);
  } catch {
    return null;
  }
}

/**
 * Whether a playing video shows the picture a still should be taken from:
 * half a second in (or its middle, if shorter), or wherever it stopped.
 */
export function videoStillReady(video: HTMLVideoElement): boolean {
  if (video.readyState < 2) return false;
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  return (
    video.paused ||
    video.currentTime >= Math.min(STILL_AT_SECONDS, duration / 2)
  );
}

/**
 * The picture a video element shows now, as a still like captureVideoFrame
 * gives. Some phones only ever show a video's picture in a video that is
 * on screen, so this is how the editor gets one there.
 */
export async function stillFromVideo(video: HTMLVideoElement): Promise<Blob> {
  const longer = Math.max(video.videoWidth, video.videoHeight);
  if (
    typeof createImageBitmap !== 'function' ||
    video.readyState < 2 ||
    !longer
  ) {
    throw unmade();
  }
  const ratio = Math.min(1, STILL_MAX_SIDE / longer);
  const bitmap = await createImageBitmap(video, {
    resizeWidth: Math.max(1, Math.round(video.videoWidth * ratio)),
    resizeHeight: Math.max(1, Math.round(video.videoHeight * ratio)),
    resizeQuality: 'high',
  });
  return encodeBitmap(bitmap, 0.85);
}
