/** Tiny picture files, byte by byte, for tests of what moves. */

function ascii(value: string): number[] {
  return [...value].map((char) => char.charCodeAt(0));
}

/** A 1 × 1 GIF with this many frames. */
export function gifBytes(
  frames: number,
  { localColours = false, loop = true } = {}
): Uint8Array {
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  push(...ascii('GIF89a'));
  // 1 × 1, with a two-colour table.
  push(1, 0, 1, 0, 0x80, 0, 0);
  push(0, 0, 0, 255, 255, 255);
  if (loop) push(0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (let frame = 0; frame < frames; frame += 1) {
    push(0x21, 0xf9, 4, 0, 10, 0, 0, 0);
    push(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, localColours ? 0x80 : 0);
    if (localColours) push(0, 0, 0, 255, 255, 255);
    push(2, 2, 0x44, 0x01, 0);
  }
  push(0x3b);
  return new Uint8Array(bytes);
}

/** The start of a WebP: an extended header, or a simple one. */
export function webpBytes({ animated = false, simple = false } = {}) {
  const bytes = new Uint8Array(30);
  bytes.set(ascii('RIFF'), 0);
  bytes.set(ascii('WEBP'), 8);
  bytes.set(ascii(simple ? 'VP8 ' : 'VP8X'), 12);
  bytes[16] = 10;
  // Alpha, and the animation flag.
  if (!simple) bytes[20] = animated ? 0x12 : 0x10;
  return bytes;
}

function pngChunk(type: string, data: number[] = []): number[] {
  return [0, 0, 0, data.length, ...ascii(type), ...data, 0, 0, 0, 0];
}

/** A PNG, with an animation control chunk when animated. */
export function pngBytes({ animated = false } = {}): Uint8Array {
  return new Uint8Array([
    0x89,
    ...ascii('PNG\r\n\x1a\n'),
    ...pngChunk('IHDR', new Array(13).fill(0)),
    ...(animated ? pngChunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]) : []),
    ...pngChunk('IDAT', [1, 2, 3]),
    ...pngChunk('IEND'),
  ]);
}
