import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compressImage,
  compressPostImages,
  postImageBudget,
  publishPost,
  QUITTER_MAX_POST_BYTES,
  resetImageEncoderSupport,
  type MediaAttachment,
} from '../../utils/postQdn';
import { buildTorqPostLink } from '../../utils/quitterCompat';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64'),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

const encoder = vi.hoisted(() => ({
  webpBroken: false,
  fail: false,
  requested: [] as string[],
}));

// Output shrinks with quality and with the size box, like a real encoder.
vi.mock('compressorjs', () => ({
  default: class {
    constructor(
      file: Blob,
      options: {
        quality: number;
        maxWidth: number;
        maxHeight: number;
        mimeType: string;
        success: (result: Blob) => void;
        error: (error: Error) => void;
      }
    ) {
      encoder.requested.push(options.mimeType);
      if (encoder.fail) {
        options.error(new Error('decode failed'));
        return;
      }
      if (options.mimeType === 'image/webp' && encoder.webpBroken) {
        options.success(
          new Blob([new Uint8Array(file.size)], { type: 'image/png' })
        );
        return;
      }
      const box = Math.min(
        1,
        options.maxWidth / 1920,
        options.maxHeight / 1920
      );
      const bytes = Math.floor(file.size * options.quality * box);
      options.success(
        new Blob([new Uint8Array(bytes)], { type: options.mimeType })
      );
    }
  },
}));

function photo(bytes: number, name = 'shot.png'): File {
  return new File([new Uint8Array(bytes)], name, { type: 'image/png' });
}

beforeEach(() => {
  encoder.webpBroken = false;
  encoder.fail = false;
  encoder.requested = [];
  resetImageEncoderSupport();
});

describe('image compression for Quitter', () => {
  it('falls back to JPEG when the WebView cannot encode WebP', async () => {
    encoder.webpBroken = true;
    const first = await compressImage(photo(1000));
    expect(first.type).toBe('image/jpeg');
    expect(first.size).toBe(750);

    encoder.requested = [];
    await compressImage(photo(1000));
    expect(encoder.requested).toEqual(['image/jpeg']);
  });

  it('keeps the normal quality when the photos already fit', async () => {
    const images = await compressPostImages(
      [photo(100_000), photo(100_000)],
      postImageBudget()
    );
    expect(images).toHaveLength(2);
    expect(encoder.requested).toEqual(['image/webp', 'image/webp']);
  });

  it('shrinks a large photo set until the post fits Quitter’s limit', async () => {
    const files = Array.from({ length: 6 }, () => photo(1_000_000));
    const images = await compressPostImages(files, postImageBudget());
    const total = images.reduce((sum, image) => sum + image.src.length, 0);
    expect(images).toHaveLength(6);
    expect(total).toBeLessThanOrEqual(postImageBudget());
    expect(encoder.requested.length).toBeGreaterThan(6);
  });

  it('refuses photos it cannot shrink instead of hiding the post from Quitter', async () => {
    encoder.fail = true;
    await expect(
      compressPostImages(
        Array.from({ length: 6 }, () => photo(1_000_000)),
        postImageBudget()
      )
    ).rejects.toThrow(/too large/);
  });

  it('leaves less room for photos in encrypted group posts', () => {
    expect(postImageBudget(42)).toBeLessThan(postImageBudget());
  });

  it('takes the poll choice pictures out of the photo room', () => {
    const poll = {
      options: [
        { id: 'opt_1', text: 'Cat', image: { src: 'a'.repeat(40_000) } },
        { id: 'opt_2', text: 'Dog', image: { src: 'b'.repeat(60_000) } },
      ],
    };
    expect(postImageBudget(undefined, poll)).toBe(postImageBudget() - 100_000);
    expect(postImageBudget(42, poll)).toBe(postImageBudget(42) - 100_000);
  });
});

describe('publishPost with more photos than Quitter shows', () => {
  it('stays under the size limit and links Quitter readers to Torq', async () => {
    encoder.webpBroken = true;
    const publishMultipleResources = vi.fn(async () => undefined);
    const media: MediaAttachment[] = Array.from({ length: 6 }, (_, index) => ({
      type: 'image',
      file: photo(1_500_000, `shot-${index}.png`),
      preview: '',
    }));

    const identifier = await publishPost({
      text: '#memes',
      media,
      identifierOperations: {
        buildIdentifier: async () => 'POST_6',
        hashString: async (value: string) => `hash-${value}`,
      },
      addNewResources: vi.fn(),
      updateNewResources: vi.fn(),
      userName: 'Mugician',
      publishMultipleResources,
    });

    const resources = publishMultipleResources.mock.calls[0][0] as Array<{
      identifier: string;
      base64: string;
    }>;
    const resource = resources.find((item) => item.identifier === identifier)!;
    const bytes = Buffer.from(resource.base64, 'base64');
    const post = JSON.parse(bytes.toString('utf8'));

    expect(bytes.length).toBeLessThan(QUITTER_MAX_POST_BYTES);
    expect(post.images).toHaveLength(6);
    expect(post.text).toBe(
      `#memes\n\n${buildTorqPostLink('Mugician', 'POST_6')}`
    );
  });
});
