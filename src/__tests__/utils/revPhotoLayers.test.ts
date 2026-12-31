import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
}));

import {
  REV_MAX_LAYERS,
  REV_MAX_PHOTO_LAYERS,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import {
  REV_PHOTO_BOX,
  countRevPhotos,
  isRevPhotoIdentifier,
  normalizeRevDocument,
  normalizeRevLayers,
  restackRevLayer,
  revPhotoIdentifier,
} from '../../utils/revLayers';
import { normalizeRevDraftEdit } from '../../utils/revDraftEdit';
import {
  drawRevComposite,
  revPhotoSize,
  revPhotoStartScale,
} from '../../utils/revMedia';

const REV = 'abc-REV-uid';
const owner = { revIdentifier: REV };

function photoLayer(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    type: 'image',
    identifier: `${REV}_i0`,
    width: 1080,
    height: 720,
    z: 1,
    x: 540,
    y: 960,
    scale: 0.8,
    rotation: 10,
    ...overrides,
  };
}

function photoRev(layers: unknown[]) {
  return {
    version: 1,
    name: 'alice',
    createdAt: 1,
    media: {
      type: 'image',
      service: 'IMAGE',
      identifier: `${REV}_m`,
      mimeType: 'image/webp',
      width: 1080,
      height: 1920,
    },
    poster: {
      service: 'IMAGE',
      identifier: `${REV}_p`,
      width: 360,
      height: 640,
    },
    durationMs: 6000,
    layers,
    mentions: [],
  };
}

describe('photo layer identifiers', () => {
  it('names a photo after its Rev and its place', () => {
    expect(revPhotoIdentifier(REV, 0)).toBe(`${REV}_i0`);
    expect(revPhotoIdentifier(REV, 3)).toBe(`${REV}_i3`);
  });

  it('takes only this Rev’s photos, numbered', () => {
    expect(isRevPhotoIdentifier(`${REV}_i0`, REV)).toBe(true);
    expect(isRevPhotoIdentifier(`${REV}_i12`, REV)).toBe(true);
    expect(isRevPhotoIdentifier(`${REV}_i`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_i123`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_ix`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_m`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_p`, REV)).toBe(false);
    expect(isRevPhotoIdentifier('other-REV-uid_i0', REV)).toBe(false);
    // Another Rev whose identifier starts the same way.
    expect(isRevPhotoIdentifier(`${REV}x_i0`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_i0/../x`, REV)).toBe(false);
    expect(isRevPhotoIdentifier(42, REV)).toBe(false);
    expect(isRevPhotoIdentifier(`${REV}_i0`, '')).toBe(false);
  });
});

describe('normalizing photo layers', () => {
  it('keeps a published photo layer with everything it needs', () => {
    expect(normalizeRevLayers([photoLayer()], owner)).toEqual([
      photoLayer({ id: 'p1' }),
    ]);
  });

  it('keeps the behind flag only when it is true', () => {
    const [behind] = normalizeRevLayers([photoLayer({ behind: true })], owner);
    expect(behind).toMatchObject({ behind: true });
    for (const value of [false, 'yes', 1, null]) {
      const [layer] = normalizeRevLayers(
        [photoLayer({ behind: value })],
        owner
      );
      expect(layer).not.toHaveProperty('behind');
    }
  });

  it('drops photo layers when nothing says whose they may be', () => {
    // Older callers, and anything that doesn't know the Rev's identifier.
    expect(normalizeRevLayers([photoLayer()])).toEqual([]);
  });

  it('drops a photo naming another Rev’s picture, or anything else', () => {
    for (const identifier of [
      'other-REV-uid_i0',
      `${REV}_m`,
      `${REV}_i`,
      `${REV}_i999`,
      '',
      'gif-abc',
      undefined,
    ]) {
      expect(normalizeRevLayers([photoLayer({ identifier })], owner)).toEqual(
        []
      );
    }
  });

  it('drops a photo whose size is missing, zero, huge, or not a number', () => {
    for (const size of [
      { width: 0 },
      { height: -5 },
      { width: Infinity },
      { height: NaN },
      { width: '1080' },
      { height: 50_000 },
      { width: undefined },
    ]) {
      expect(normalizeRevLayers([photoLayer(size)], owner)).toEqual([]);
    }
  });

  it('rounds sizes and clamps the transform like any layer', () => {
    const [layer] = normalizeRevLayers(
      [photoLayer({ width: 1080.6, height: 720.2, scale: 99, x: 1e9 })],
      owner
    );
    expect(layer).toMatchObject({
      width: 1081,
      height: 720,
      scale: 8,
      x: REV_STAGE_WIDTH * 2,
    });
  });

  it(`keeps at most ${REV_MAX_PHOTO_LAYERS} photos, each a different picture`, () => {
    const photos = Array.from({ length: 6 }, (_, index) =>
      photoLayer({ id: `p${index}`, identifier: `${REV}_i${index}`, z: index })
    );
    const kept = normalizeRevLayers(photos, owner);
    expect(kept.map((layer) => layer.id)).toEqual(['p0', 'p1', 'p2', 'p3']);
    expect(
      normalizeRevLayers(
        [photoLayer({ id: 'a' }), photoLayer({ id: 'b' })],
        owner
      ).map((layer) => layer.id)
    ).toEqual(['a']);
  });

  it('counts photos toward the layer limit', () => {
    const captions = Array.from({ length: REV_MAX_LAYERS }, (_, index) => ({
      id: `t${index}`,
      type: 'emoji',
      emoji: '🔥',
      z: index,
    }));
    expect(
      normalizeRevLayers([...captions, photoLayer()], owner).some(
        (layer) => layer.type === 'image'
      )
    ).toBe(false);
  });

  it('keeps the editor’s own photos, which have no identifier yet', () => {
    const local = photoLayer({ identifier: '' });
    expect(normalizeRevLayers([local], 'local')).toEqual([local]);
    // Several of them, each kept by its layer id.
    expect(
      normalizeRevLayers(
        [local, { ...local, id: 'p2' }, { ...local, id: 'p3' }],
        'local'
      )
    ).toHaveLength(3);
    // A local list never points at a published picture.
    expect(normalizeRevLayers([photoLayer()], 'local')).toEqual([]);
  });

  it('keeps photos in a draft’s edit', () => {
    const edit = normalizeRevDraftEdit({
      layers: [photoLayer({ identifier: '', behind: true })],
    });
    expect(edit.layers).toEqual([photoLayer({ identifier: '', behind: true })]);
  });

  it('keeps a Rev’s own photos through the whole document', () => {
    const document = normalizeRevDocument(
      photoRev([photoLayer(), photoLayer({ id: 'x', identifier: 'evil_i0' })]),
      'alice',
      REV
    );
    expect(document?.layers).toEqual([photoLayer()]);
    // Read without its identifier, no photo is trusted.
    expect(
      normalizeRevDocument(photoRev([photoLayer()]), 'alice')?.layers
    ).toEqual([]);
  });

  it('counts a Rev’s photos', () => {
    expect(
      countRevPhotos([{ type: 'image' }, { type: 'text' }, { type: 'image' }])
    ).toBe(2);
  });
});

describe('restackRevLayer', () => {
  const layers = [
    { id: 'a', z: 4 },
    { id: 'b', z: -900 },
    { id: 'c', z: 999 },
  ];

  it('brings a layer to the front, numbering every z from 0', () => {
    expect(restackRevLayer(layers, 'b', 'front')).toEqual([
      { id: 'a', z: 0 },
      { id: 'c', z: 1 },
      { id: 'b', z: 2 },
    ]);
  });

  it('sends a layer to the back', () => {
    expect(restackRevLayer(layers, 'c', 'back')).toEqual([
      { id: 'c', z: 0 },
      { id: 'b', z: 1 },
      { id: 'a', z: 2 },
    ]);
  });

  it('never runs past the z range however often it is used', () => {
    let current = layers;
    for (let turn = 0; turn < 2000; turn += 1) {
      current = restackRevLayer(current, turn % 2 ? 'a' : 'c', 'front');
    }
    expect(Math.max(...current.map((layer) => layer.z))).toBe(2);
  });

  it('leaves the layers as they are when the id isn’t there', () => {
    expect(restackRevLayer(layers, 'gone', 'front')).toBe(layers);
  });
});

describe('photo layer sizes', () => {
  it('fits a photo in a square under the widest a layer may be', () => {
    expect(revPhotoSize({ width: 2000, height: 1000 })).toEqual({
      width: REV_PHOTO_BOX,
      height: REV_PHOTO_BOX / 2,
    });
    expect(revPhotoSize({ width: 1000, height: 2000 })).toEqual({
      width: REV_PHOTO_BOX / 2,
      height: REV_PHOTO_BOX,
    });
  });

  it('starts a wide or square photo at 60% of the stage width', () => {
    for (const photo of [
      { width: 1600, height: 900 },
      { width: 1080, height: 1080 },
    ]) {
      const width = revPhotoSize(photo).width * revPhotoStartScale(photo);
      expect(width).toBeCloseTo(REV_STAGE_WIDTH * 0.6);
    }
  });

  it('starts a tall photo no taller than 60% of the stage', () => {
    const photo = { width: 400, height: 2000 };
    const height = revPhotoSize(photo).height * revPhotoStartScale(photo);
    expect(height).toBeCloseTo(REV_STAGE_HEIGHT * 0.6);
  });
});

describe('drawing photo layers into a picture', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Canvases whose drawing is written down instead of drawn. */
  function recordCanvases() {
    const drawn: unknown[] = [];
    const clipped: unknown[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return create(tag);
      const canvas = create('canvas') as HTMLCanvasElement;
      const context = {
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        beginPath: vi.fn(),
        roundRect: vi.fn((...args: unknown[]) => clipped.push(args)),
        rect: vi.fn(),
        clip: vi.fn(),
        fillRect: vi.fn(),
        drawImage: vi.fn((source: unknown) => drawn.push(source)),
      };
      Object.defineProperty(canvas, 'getContext', { value: () => context });
      return canvas;
    }) as typeof document.createElement);
    return { drawn, clipped };
  }

  it('draws photos behind the media first and the others last, with rounded corners', () => {
    const { drawn, clipped } = recordCanvases();
    const media = { name: 'media' } as unknown as CanvasImageSource;
    const under = { name: 'under' } as unknown as CanvasImageSource;
    const over = { name: 'over' } as unknown as CanvasImageSource;
    drawRevComposite(
      media,
      { width: 1080, height: 1920 },
      {
        background: '#000000',
        media: { x: 540, y: 960, scale: 1, rotation: 0 },
      },
      [],
      { width: 360, height: 640 },
      [
        {
          layer: { ...photoLayer(), behind: false } as never,
          source: over,
        },
        { layer: { ...photoLayer(), behind: true } as never, source: under },
      ]
    );
    expect(drawn).toEqual([under, media, over]);
    expect(clipped).toHaveLength(2);
  });
});
