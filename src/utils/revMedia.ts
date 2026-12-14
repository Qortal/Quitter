/**
 * Preparing a photo or video for a Rev: checking it, framing it on the 9:16
 * stage, and drawing the small poster the grid and calendar show.
 */
import {
  REV_IMAGE_MAX_SIDE,
  REV_IMAGE_QUALITY,
  REV_MAX_VIDEO_BYTES,
  REV_MAX_VIDEO_MS,
  REV_PHOTO_MAX_SIDE,
  REV_POSTER_HEIGHT,
  REV_POSTER_QUALITY,
  REV_POSTER_WIDTH,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
  REV_VIDEO_GRACE_MS,
} from '../constants/revs';
import { compressImage } from './postQdn';
import { hasVisibleStrokes, renderStrokes, type RevStroke } from './revDrawing';
import {
  REV_DEFAULT_BACKGROUND,
  REV_PHOTO_BOX,
  REV_PHOTO_START_WIDTH,
  type RevFrame,
  type RevImageLayer,
  type RevTransform,
} from './revLayers';
import { averageColor } from './revText';
import { FriendlyError } from './friendlyError';

export interface Size {
  width: number;
  height: number;
}

/** The size that shows all of the media inside the box. */
export function containSize(media: Size, box: Size): Size {
  if (media.width <= 0 || media.height <= 0) return { ...box };
  const ratio = Math.min(box.width / media.width, box.height / media.height);
  return { width: media.width * ratio, height: media.height * ratio };
}

/** The size that fills the whole box, cropping what spills over. */
export function coverSize(media: Size, box: Size): Size {
  if (media.width <= 0 || media.height <= 0) return { ...box };
  const ratio = Math.max(box.width / media.width, box.height / media.height);
  return { width: media.width * ratio, height: media.height * ratio };
}

const STAGE: Size = { width: REV_STAGE_WIDTH, height: REV_STAGE_HEIGHT };

/** CSS transform for something whose left/top is its centre on the stage. */
export function revLayerTransform(layer: {
  scale: number;
  rotation: number;
}): string {
  return `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale})`;
}

/** A photo layer's size on the stage at scale 1. */
export function revPhotoSize(photo: Size): Size {
  return containSize(photo, { width: REV_PHOTO_BOX, height: REV_PHOTO_BOX });
}

/**
 * The scale a new photo layer starts at: about 60% of the stage wide, or
 * 60% of it high for a tall photo, so it never covers the whole Rev.
 */
export function revPhotoStartScale(photo: Size): number {
  const size = revPhotoSize(photo);
  if (size.width <= 0 || size.height <= 0) return 1;
  return Math.min(
    (REV_STAGE_WIDTH * REV_PHOTO_START_WIDTH) / size.width,
    (REV_STAGE_HEIGHT * REV_PHOTO_START_WIDTH) / size.height
  );
}

/** Corner rounding of a photo layer, in stage pixels at scale 1. */
export const REV_PHOTO_RADIUS = 28;

/** Media scale at which it fills the stage instead of fitting inside it. */
export function fillScale(media: Size): number {
  const fitted = containSize(media, STAGE);
  const filled = coverSize(media, STAGE);
  return fitted.width > 0 ? filled.width / fitted.width : 1;
}

/** A new Rev's frame: tall media fills the screen, wide media fits inside. */
export function defaultRevFrame(media: Size): RevFrame {
  const scale = fillScale(media);
  // Phone photos are close to 9:16. Filling those crops only a sliver.
  const fills = scale <= 1.25;
  return {
    background: REV_DEFAULT_BACKGROUND,
    media: {
      x: REV_STAGE_WIDTH / 2,
      y: REV_STAGE_HEIGHT / 2,
      scale: fills ? scale : 1,
      rotation: 0,
    },
  };
}

const MAX_VIDEO_MB = Math.round(REV_MAX_VIDEO_BYTES / (1024 * 1024));

/** The video limits in words, for the screen where a Rev's media is picked. */
export const REV_VIDEO_LIMIT_TEXT = `Videos can be up to ${REV_MAX_VIDEO_MS / 60_000} minutes and ${MAX_VIDEO_MB} MB.`;

export function formatRevDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Why this video can't be a Rev, or null when it can. */
export function revVideoProblem(video: {
  size: number;
  durationMs: number;
}): string | null {
  if (!Number.isFinite(video.durationMs) || video.durationMs <= 0) {
    return "This video's length couldn't be read. Try another video.";
  }
  if (video.durationMs > REV_MAX_VIDEO_MS + REV_VIDEO_GRACE_MS) {
    return `This video is ${formatRevDuration(video.durationMs)} long. A Rev can be up to ${formatRevDuration(REV_MAX_VIDEO_MS)}.`;
  }
  if (video.size > REV_MAX_VIDEO_BYTES) {
    return `This video is over ${MAX_VIDEO_MB} MB. Record a shorter clip or a lower resolution.`;
  }
  return null;
}

export interface VideoDetails extends Size {
  durationMs: number;
}

/**
 * Length and size from the file itself. A WebM from a recorder can report an
 * endless duration until the player is asked to seek to its end.
 */
export function readVideoDetails(
  url: string,
  timeoutMs = 15_000
): Promise<VideoDetails> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.ondurationchange = null;
      video.onerror = null;
      const details = {
        durationMs: video.duration * 1000,
        width: video.videoWidth,
        height: video.videoHeight,
      };
      video.removeAttribute('src');
      video.load();
      if (error) reject(error);
      else resolve(details);
    };
    const timer = window.setTimeout(
      () =>
        finish(
          new FriendlyError("This video couldn't be read. Try another video.")
        ),
      timeoutMs
    );
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onerror = () =>
      finish(
        new FriendlyError("This video couldn't be read. Try another video.")
      );
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) {
        finish();
        return;
      }
      video.ondurationchange = () => {
        if (Number.isFinite(video.duration)) finish();
      };
      video.currentTime = Number.MAX_SAFE_INTEGER;
    };
    video.src = url;
  });
}

/** Wait for a video element to show a frame near `atSeconds`. */
export function seekVideoFrame(
  video: HTMLVideoElement,
  atSeconds: number,
  timeoutMs = 10_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      video.onseeked = null;
      reject(new Error("This video's picture couldn't be read."));
    }, timeoutMs);
    video.onseeked = () => {
      window.clearTimeout(timer);
      video.onseeked = null;
      resolve();
    };
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    // Seeking to where the video already is may never fire `seeked`.
    video.currentTime = Math.max(0.01, Math.min(atSeconds, duration / 2));
  });
}

/**
 * A still from the video, at most 1080 pixels on its longer side. The editor
 * blurs it behind the video, and the poster is drawn from it. Gives up after
 * `timeoutMs`: some phones read a video's size but never show its picture
 * (nor say so), and nothing else would end the wait.
 */
export function captureVideoFrame(
  url: string,
  atSeconds = 0.5,
  timeoutMs = 15_000
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    let settled = false;
    const finish = (error: unknown, still?: Blob) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadeddata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      if (still) resolve(still);
      else reject(error);
    };
    const unreadable = () =>
      new Error("This video's picture couldn't be read.");
    const timer = window.setTimeout(() => finish(unreadable()), timeoutMs);
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.onerror = () => finish(unreadable());
    video.onloadeddata = async () => {
      try {
        await seekVideoFrame(video, atSeconds);
        const longer = Math.max(video.videoWidth, video.videoHeight) || 1;
        const ratio = Math.min(1, 1080 / longer);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
        const context = canvas.getContext('2d');
        if (!context) throw unreadable();
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(null, await encodeCanvas(canvas, 0.85));
      } catch (error) {
        finish(error);
      }
    };
    video.src = url;
  });
}

/** Photo sized and compressed for QDN, with its final pixel size. */
export async function prepareRevImage(
  file: File
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const blob = await compressImage(
    file,
    REV_IMAGE_QUALITY,
    REV_IMAGE_MAX_SIDE,
    REV_IMAGE_MAX_SIDE
  );
  const size = await readImageSize(blob);
  return {
    blob,
    mimeType: blob.type || file.type || 'image/jpeg',
    ...size,
  };
}

/**
 * A photo stuck on a Rev, sized and compressed as it will be published:
 * smaller than the Rev's own photo, as it never fills the screen.
 */
export async function prepareRevPhoto(
  file: File
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const blob = await compressImage(
    file,
    REV_IMAGE_QUALITY,
    REV_PHOTO_MAX_SIDE,
    REV_PHOTO_MAX_SIDE
  );
  const size = await readImageSize(blob);
  return {
    blob,
    mimeType: blob.type || file.type || 'image/jpeg',
    ...size,
  };
}

export function readImageSize(blob: Blob): Promise<Size> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new FriendlyError("This photo couldn't be read. Try another photo.")
      );
    };
    image.src = url;
  });
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new FriendlyError("This photo couldn't be read. Try another photo.")
      );
    image.src = url;
  });
}

/** WebP where the browser can encode it, else JPEG (iOS returns PNG for WebP). */
export function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality = REV_POSTER_QUALITY
): Promise<Blob> {
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality)
    );
  return encode('image/webp').then(async (webp) => {
    if (webp && webp.type === 'image/webp') return webp;
    const jpeg = await encode('image/jpeg');
    if (!jpeg) throw new FriendlyError("The Rev's picture couldn't be made.");
    return jpeg;
  });
}

function drawCover(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  media: Size,
  box: Size
) {
  const size = coverSize(media, box);
  context.drawImage(
    source,
    (box.width - size.width) / 2,
    (box.height - size.height) / 2,
    size.width,
    size.height
  );
}

/** A photo layer and its loaded picture, for drawing it into a canvas. */
export interface RevCompositePhoto {
  layer: Pick<RevImageLayer, keyof RevTransform | 'width' | 'height'> & {
    behind?: boolean;
  };
  source: CanvasImageSource;
}

/** Draws something placed by its centre on the stage, as the stage would. */
function drawPlaced(
  context: CanvasRenderingContext2D,
  unit: number,
  place: RevTransform,
  size: Size,
  draw: (width: number, height: number) => void
) {
  context.save();
  context.translate(place.x * unit, place.y * unit);
  context.rotate((place.rotation * Math.PI) / 180);
  context.scale(place.scale, place.scale);
  draw(size.width * unit, size.height * unit);
  context.restore();
}

/** A photo layer with its rounded corners, where its layer puts it. */
function drawPhoto(
  context: CanvasRenderingContext2D,
  unit: number,
  { layer, source }: RevCompositePhoto
) {
  drawPlaced(context, unit, layer, revPhotoSize(layer), (width, height) => {
    const radius = REV_PHOTO_RADIUS * unit;
    context.beginPath();
    // Older WebViews have no roundRect: square corners there.
    if (typeof context.roundRect === 'function') {
      context.roundRect(-width / 2, -height / 2, width, height, radius);
    } else {
      context.rect(-width / 2, -height / 2, width, height);
    }
    context.clip();
    context.drawImage(source, -width / 2, -height / 2, width, height);
  });
}

/**
 * Draws the photo or video frame as the Rev frames it, over its background,
 * with the drawing on top, into a canvas of the given size. Photo layers go
 * where the stage draws them: under the media when `behind`, else over the
 * drawing. The poster and the text tool's colour picker both use it. A
 * `drawingBase` (a published drawing being edited) goes under the strokes.
 */
export function drawRevComposite(
  source: CanvasImageSource,
  media: Size,
  frame: RevFrame,
  strokes: RevStroke[] = [],
  box: Size = { width: REV_POSTER_WIDTH, height: REV_POSTER_HEIGHT },
  photos: RevCompositePhoto[] = [],
  drawingBase?: CanvasImageSource | null
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = box.width;
  canvas.height = box.height;
  const context = canvas.getContext('2d');
  if (!context) throw new FriendlyError("The Rev's picture couldn't be made.");

  if (frame.background === REV_DEFAULT_BACKGROUND) {
    // Draw tiny, then stretch: a blur every WebView can do, unlike ctx.filter.
    const tiny = document.createElement('canvas');
    tiny.width = 9;
    tiny.height = 16;
    const tinyContext = tiny.getContext('2d');
    if (tinyContext) {
      drawCover(tinyContext, source, media, { width: 9, height: 16 });
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(tiny, 0, 0, box.width, box.height);
      context.fillStyle = 'rgba(0, 0, 0, 0.18)';
      context.fillRect(0, 0, box.width, box.height);
    }
  } else {
    context.fillStyle = frame.background;
    context.fillRect(0, 0, box.width, box.height);
  }

  const unit = box.width / REV_STAGE_WIDTH;
  for (const photo of photos) {
    if (photo.layer.behind) drawPhoto(context, unit, photo);
  }
  drawPlaced(
    context,
    unit,
    frame.media,
    containSize(media, STAGE),
    (width, height) =>
      context.drawImage(source, -width / 2, -height / 2, width, height)
  );

  // The drawing goes on its own canvas first, so the eraser only erases ink.
  if (hasVisibleStrokes(strokes) || drawingBase) {
    const ink = document.createElement('canvas');
    ink.width = box.width;
    ink.height = box.height;
    const inkContext = ink.getContext('2d');
    if (inkContext) {
      renderStrokes(inkContext, strokes, unit, drawingBase);
      context.drawImage(ink, 0, 0);
    }
  }
  for (const photo of photos) {
    if (!photo.layer.behind) drawPhoto(context, unit, photo);
  }
  return canvas;
}

/**
 * The 9:16 poster: background, then the media where the frame puts it, the
 * drawing, and the photo layers. Text and stickers stay off it; screens draw
 * those live over the poster. Grid tiles draw no photo layers of their own,
 * and Torq versions without them still see them here.
 */
export async function renderRevPoster(
  source: CanvasImageSource,
  media: Size,
  frame: RevFrame,
  strokes: RevStroke[] = [],
  photos: RevCompositePhoto[] = [],
  drawingBase?: CanvasImageSource | null
): Promise<{ blob: Blob; width: number; height: number }> {
  const box = { width: REV_POSTER_WIDTH, height: REV_POSTER_HEIGHT };
  const canvas = drawRevComposite(
    source,
    media,
    frame,
    strokes,
    box,
    photos,
    drawingBase
  );
  return { blob: await encodeCanvas(canvas), ...box };
}

/**
 * The colour around one point of a canvas, averaged over a small square so
 * a single noisy pixel doesn't decide it. Null if it can't be read.
 */
export function sampleRevColor(
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  radius = 2
): string | null {
  const left = Math.max(0, Math.min(canvas.width - 1, Math.round(x) - radius));
  const top = Math.max(0, Math.min(canvas.height - 1, Math.round(y) - radius));
  const width = Math.min(radius * 2 + 1, canvas.width - left);
  const height = Math.min(radius * 2 + 1, canvas.height - top);
  if (width <= 0 || height <= 0) return null;
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const pixels = context?.getImageData(left, top, width, height).data;
    return pixels ? averageColor(pixels) : null;
  } catch {
    // A canvas holding another site's picture can't be read.
    return null;
  }
}
