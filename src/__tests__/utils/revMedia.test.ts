import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
}));

import {
  REV_MAX_VIDEO_BYTES,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import {
  captureVideoFrame,
  containSize,
  coverSize,
  defaultRevFrame,
  fillScale,
  formatRevDuration,
  REV_VIDEO_LIMIT_TEXT,
  revLayerTransform,
  revOutsideMediaClip,
  revVideoProblem,
  stagePointOnMedia,
  sampleRevColor,
} from '../../utils/revMedia';

const stage = { width: REV_STAGE_WIDTH, height: REV_STAGE_HEIGHT };

describe('drawing onto the photo where the stage shows it', () => {
  const media = { width: 2000, height: 1000 };

  it('puts the photo’s centre on the frame’s point', () => {
    const place = { x: 400, y: 900, scale: 1.5, rotation: 30 };
    expect(stagePointOnMedia({ x: 400, y: 900 }, media, place)).toEqual({
      x: 1000,
      y: 500,
    });
  });

  it('follows the frame’s size and turn', () => {
    // At scale 1 a 2000 wide photo is 1080 wide on the stage.
    const flat = { x: 540, y: 960, scale: 1, rotation: 0 };
    const right = stagePointOnMedia({ x: 540 + 270, y: 960 }, media, flat);
    expect(right.x).toBeCloseTo(1500);
    expect(right.y).toBeCloseTo(500);
    // Turned a quarter, the stage's "below" is the photo's "right".
    const turned = { ...flat, rotation: 90 };
    const below = stagePointOnMedia({ x: 540, y: 960 + 270 }, media, turned);
    expect(below.x).toBeCloseTo(1500);
    expect(below.y).toBeCloseTo(500);
  });

  it('clips the stage around where the photo sits', () => {
    const clip = revOutsideMediaClip(
      { width: 1080, height: 540 },
      { x: 540, y: 960, scale: 1, rotation: 0 }
    );
    expect(clip).toBe(
      'polygon(evenodd, 0px 0px, 1080px 0px, 1080px 1920px, 0px 1920px, 0px 0px, ' +
        '0.00px 690.00px, 1080.00px 690.00px, 1080.00px 1230.00px, 0.00px 1230.00px, 0.00px 690.00px)'
    );
  });
});

describe('fitting media on the stage', () => {
  it('fits a wide photo inside the stage by its width', () => {
    expect(containSize({ width: 4000, height: 3000 }, stage)).toEqual({
      width: 1080,
      height: 810,
    });
  });

  it('fills the stage with a wide photo by its height', () => {
    expect(coverSize({ width: 4000, height: 3000 }, stage)).toEqual({
      width: 2560,
      height: 1920,
    });
  });

  it('needs no zoom to fill with a 9:16 photo', () => {
    expect(fillScale({ width: 1080, height: 1920 })).toBe(1);
    expect(fillScale({ width: 4000, height: 3000 })).toBeCloseTo(2560 / 1080);
  });

  it('leaves empty media at the box size instead of dividing by zero', () => {
    expect(containSize({ width: 0, height: 0 }, stage)).toEqual(stage);
    expect(coverSize({ width: 0, height: 100 }, stage)).toEqual(stage);
  });
});

describe('defaultRevFrame', () => {
  it('fills the screen with a tall phone photo', () => {
    const media = { width: 1179, height: 2556 };
    expect(defaultRevFrame(media).media.scale).toBeCloseTo(fillScale(media));
  });

  it('fits a wide photo inside a blurred copy of itself', () => {
    expect(defaultRevFrame({ width: 4000, height: 3000 })).toEqual({
      background: 'blur',
      media: { x: 540, y: 960, scale: 1, rotation: 0 },
    });
  });
});

describe('revVideoProblem', () => {
  it('accepts a three-minute clip within the size limit', () => {
    expect(
      revVideoProblem({ size: 80_000_000, durationMs: 180_200 })
    ).toBeNull();
  });

  it('refuses a clip over three minutes and says how long it is', () => {
    expect(revVideoProblem({ size: 1, durationMs: 195_000 })).toBe(
      'This video is 3:15 long. A Rev can be up to 3:00.'
    );
  });

  it('refuses a three-minute clip over the size limit', () => {
    expect(
      revVideoProblem({ size: REV_MAX_VIDEO_BYTES + 1, durationMs: 180_000 })
    ).toBe(
      'This video is over 100 MB. Record a shorter clip or a lower resolution.'
    );
  });

  it('names both limits for the pick screen', () => {
    expect(REV_VIDEO_LIMIT_TEXT).toBe(
      'Videos can be up to 3 minutes and 100 MB.'
    );
  });

  it('refuses a file over the size limit', () => {
    expect(
      revVideoProblem({ size: REV_MAX_VIDEO_BYTES + 1, durationMs: 10_000 })
    ).toContain('over 100 MB');
  });

  it('refuses a video whose length cannot be read', () => {
    expect(
      revVideoProblem({ size: 1, durationMs: Number.POSITIVE_INFINITY })
    ).toContain("length couldn't be read");
    expect(revVideoProblem({ size: 1, durationMs: Number.NaN })).toContain(
      "length couldn't be read"
    );
  });
});

describe('small helpers', () => {
  it('writes a length as minutes and seconds', () => {
    expect(formatRevDuration(5_400)).toBe('0:05');
    expect(formatRevDuration(61_000)).toBe('1:01');
  });

  it('centres, turns, then scales a layer', () => {
    expect(revLayerTransform({ scale: 1.5, rotation: -12 })).toBe(
      'translate(-50%, -50%) rotate(-12deg) scale(1.5)'
    );
  });
});

describe('sampleRevColor', () => {
  // A 4 × 4 canvas: red on the left half, blue on the right.
  function fakeCanvas() {
    const getImageData = vi.fn(
      (left: number, top: number, width: number, height: number) => {
        const data: number[] = [];
        for (let row = top; row < top + height; row += 1) {
          for (let column = left; column < left + width; column += 1) {
            data.push(...(column < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
          }
        }
        return { data: Uint8ClampedArray.from(data) };
      }
    );
    const canvas = {
      width: 4,
      height: 4,
      getContext: () => ({ getImageData }),
    } as unknown as HTMLCanvasElement;
    return { canvas, getImageData };
  }

  it('reads the colour around a point', () => {
    const { canvas } = fakeCanvas();
    expect(sampleRevColor(canvas, 0, 1, 0)).toBe('#ff0000');
    expect(sampleRevColor(canvas, 3, 1, 0)).toBe('#0000ff');
  });

  it('averages a small square, kept inside the canvas', () => {
    const { canvas, getImageData } = fakeCanvas();
    // One red column and two blue ones in the 3 × 3 square that fits.
    expect(sampleRevColor(canvas, 3, 3, 2)).toBe('#5500aa');
    expect(getImageData).toHaveBeenCalledWith(1, 1, 3, 3);
  });

  it('gives up on a canvas it may not read', () => {
    const canvas = {
      width: 4,
      height: 4,
      getContext: () => ({
        getImageData: () => {
          throw new DOMException('Tainted', 'SecurityError');
        },
      }),
    } as unknown as HTMLCanvasElement;
    expect(sampleRevColor(canvas, 1, 1)).toBeNull();
  });
});

describe('captureVideoFrame', () => {
  it('gives up on a video whose picture never shows', async () => {
    // jsdom loads no video: like a phone that reads its size but never
    // decodes a frame, and doesn't say so.
    const load = vi
      .spyOn(HTMLMediaElement.prototype, 'load')
      .mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const still = captureVideoFrame('blob:clip', 0.5, 12_000);
      const outcome = expect(still).rejects.toThrow(
        "This video's picture couldn't be read."
      );
      await vi.advanceTimersByTimeAsync(12_000);
      await outcome;
    } finally {
      vi.useRealTimers();
      load.mockRestore();
    }
  });
});
