/**
 * Does a picture move? Read from its bytes, since an img element can't say:
 * a GIF with more than one frame, an animated WebP or an animated PNG. A copy
 * drawn on a canvas keeps only the frame showing, so a moving picture must be
 * kept as it is.
 */

export type PictureFormat = 'gif' | 'webp' | 'png' | 'other';

const PICTURE_TYPES: Record<Exclude<PictureFormat, 'other'>, string> = {
  gif: 'image/gif',
  webp: 'image/webp',
  png: 'image/png',
};

function text(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export function pictureFormat(bytes: Uint8Array): PictureFormat {
  if (text(bytes, 0, 4) === 'GIF8') return 'gif';
  if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') {
    return 'webp';
  }
  if (text(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  return 'other';
}

/** The MIME type for a Blob of these bytes (the node sends octet-stream). */
export function pictureType(bytes: Uint8Array): string | undefined {
  const format = pictureFormat(bytes);
  return format === 'other' ? undefined : PICTURE_TYPES[format];
}

function skipSubBlocks(bytes: Uint8Array, start: number): number {
  let at = start;
  while (at < bytes.length) {
    const size = bytes[at];
    at += 1;
    if (size === 0) break;
    at += size;
  }
  return at;
}

/** Frames in a GIF, counted up to `enough` (0 for one that isn't a GIF). */
export function gifFrameCount(bytes: Uint8Array, enough = 2): number {
  if (pictureFormat(bytes) !== 'gif' || bytes.length < 13) return 0;
  let at = 13;
  const screenFlags = bytes[10];
  if (screenFlags & 0x80) at += 3 * (1 << ((screenFlags & 7) + 1));
  let frames = 0;
  while (at < bytes.length) {
    const block = bytes[at];
    at += 1;
    if (block === 0x21) {
      // An extension: its label, then its data blocks.
      at = skipSubBlocks(bytes, at + 1);
    } else if (block === 0x2c) {
      frames += 1;
      if (frames >= enough) break;
      const imageFlags = bytes[at + 8];
      at += 9;
      if (imageFlags & 0x80) at += 3 * (1 << ((imageFlags & 7) + 1));
      // The LZW code size, then the picture's data blocks.
      at = skipSubBlocks(bytes, at + 1);
    } else {
      break; // the trailer, or a broken file
    }
  }
  return frames;
}

function webpMoves(bytes: Uint8Array): boolean {
  // The extended header's animation flag.
  return text(bytes, 12, 4) === 'VP8X' && Boolean(bytes[20] & 0x02);
}

function pngMoves(bytes: Uint8Array): boolean {
  // An animated PNG has an acTL chunk before its first picture data.
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length =
      ((bytes[at] << 24) |
        (bytes[at + 1] << 16) |
        (bytes[at + 2] << 8) |
        bytes[at + 3]) >>>
      0;
    const type = text(bytes, at + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    at += 12 + length;
  }
  return false;
}

/**
 * True when the start of a file says it may move: a GIF (only its whole
 * file can say how many frames it has), an animated WebP or PNG.
 */
export function pictureMayMove(head: Uint8Array): boolean {
  const format = pictureFormat(head);
  if (format === 'gif') return true;
  if (format === 'webp') return webpMoves(head);
  if (format === 'png') return pngMoves(head);
  return false;
}

/** True when the whole file is a picture that moves. */
export function pictureMoves(bytes: Uint8Array): boolean {
  if (pictureFormat(bytes) === 'gif') return gifFrameCount(bytes) > 1;
  return pictureMayMove(bytes);
}
