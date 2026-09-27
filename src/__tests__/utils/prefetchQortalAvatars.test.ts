import { afterEach, describe, expect, it, vi } from 'vitest';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  prefetchQortalAvatars,
  resetQortalAvatarPrefetch,
} from '../../utils/prefetchQortalAvatars';

type FakeImage = {
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
};

describe('prefetchQortalAvatars', () => {
  afterEach(() => {
    resetQortalAvatarPrefetch();
    vi.unstubAllGlobals();
  });

  it('fetches thumbnails a few at a time so a large name list does not stampede QDN', () => {
    const images: FakeImage[] = [];
    class FakeImageCtor {
      src = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        images.push(this);
      }
    }
    vi.stubGlobal('Image', FakeImageCtor);

    prefetchQortalAvatars(['alice', 'bob', 'carol', 'dave', 'erin']);

    expect(images).toHaveLength(3);
    expect(images.map((image) => image.src)).toEqual([
      qortalAvatarUrl('alice'),
      qortalAvatarUrl('bob'),
      qortalAvatarUrl('carol'),
    ]);

    images[0].onload?.();
    expect(images).toHaveLength(4);
    expect(images[3].src).toBe(qortalAvatarUrl('dave'));
  });

  it('does not queue the same name twice', () => {
    const images: FakeImage[] = [];
    class FakeImageCtor {
      src = '';
      constructor() {
        images.push(this as FakeImage);
      }
    }
    vi.stubGlobal('Image', FakeImageCtor);

    prefetchQortalAvatars(['alice', 'alice', 'User']);
    prefetchQortalAvatars(['alice']);

    expect(images).toHaveLength(1);
    expect(images[0].src).toBe(qortalAvatarUrl('alice'));
  });
});
