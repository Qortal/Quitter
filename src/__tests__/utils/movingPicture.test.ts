import { describe, expect, it } from 'vitest';
import {
  gifFrameCount,
  pictureFormat,
  pictureMayMove,
  pictureMoves,
  pictureType,
} from '../../utils/movingPicture';
import { gifBytes, pngBytes, webpBytes } from '../../test/pictureBytes';

describe('moving pictures', () => {
  it('counts a GIF’s frames past its colour tables and extensions', () => {
    expect(gifFrameCount(gifBytes(1), 10)).toBe(1);
    expect(gifFrameCount(gifBytes(3), 10)).toBe(3);
    // Stops counting once it has seen enough.
    expect(gifFrameCount(gifBytes(3))).toBe(2);
    expect(
      gifFrameCount(gifBytes(2, { localColours: true, loop: false }), 10)
    ).toBe(2);
    expect(gifFrameCount(webpBytes({ animated: true }))).toBe(0);
  });

  it('says a GIF moves only when it has more than one frame', () => {
    expect(pictureMoves(gifBytes(2))).toBe(true);
    expect(pictureMoves(gifBytes(1))).toBe(false);
    // A broken file stops the count where it breaks.
    expect(pictureMoves(gifBytes(2).subarray(0, 40))).toBe(false);
  });

  it('reads an animated WebP from its header flag', () => {
    expect(pictureMoves(webpBytes({ animated: true }))).toBe(true);
    expect(pictureMoves(webpBytes({ animated: false }))).toBe(false);
    expect(pictureMoves(webpBytes({ simple: true }))).toBe(false);
  });

  it('finds an animated PNG’s acTL chunk before its picture data', () => {
    expect(pictureMoves(pngBytes({ animated: true }))).toBe(true);
    expect(pictureMoves(pngBytes({ animated: false }))).toBe(false);
  });

  it('tells from a file’s start which pictures may move', () => {
    // Only a GIF's whole file can say how many frames it has.
    expect(pictureMayMove(gifBytes(1).subarray(0, 16))).toBe(true);
    expect(pictureMayMove(webpBytes({ animated: true }).subarray(0, 30))).toBe(
      true
    );
    expect(pictureMayMove(webpBytes({ animated: false }))).toBe(false);
    expect(pictureMayMove(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      false
    );
  });

  it('names the type the node leaves out', () => {
    expect(pictureFormat(gifBytes(1))).toBe('gif');
    expect(pictureType(gifBytes(1))).toBe('image/gif');
    expect(pictureType(webpBytes({ animated: true }))).toBe('image/webp');
    expect(pictureType(pngBytes({ animated: true }))).toBe('image/png');
    expect(pictureType(new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
  });
});
