import { afterEach, describe, expect, it, vi } from 'vitest';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  prefetchQortalAvatars,
  resetQortalAvatarPrefetch,
} from '../../utils/prefetchQortalAvatars';
import {
  isAvatarMissing,
  markAvatarMissing,
  resetMissingAvatars,
} from '../../utils/missingAvatars';
import {
  rememberLoadedAvatar,
  resetLoadedAvatars,
} from '../../utils/loadedAvatar';

/** A node whose avatar search knows only these names. */
function nodeWithAvatars(...published: string[]) {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      new URL(url, 'http://node').searchParams
        .getAll('name')
        .filter((name) => published.includes(name))
        .map((name) => ({ name })),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function collectImages() {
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
  return images;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type FakeImage = {
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
};

describe('prefetchQortalAvatars', () => {
  afterEach(() => {
    resetQortalAvatarPrefetch();
    resetMissingAvatars();
    resetLoadedAvatars();
    vi.unstubAllGlobals();
  });

  it('fetches thumbnails a few at a time so a large name list does not stampede QDN', async () => {
    const images = collectImages();
    nodeWithAvatars('alice', 'bob', 'carol', 'dave', 'erin');

    prefetchQortalAvatars(['alice', 'bob', 'carol', 'dave', 'erin']);
    await settle();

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

  it('does not queue the same name twice', async () => {
    const images = collectImages();
    const fetchMock = nodeWithAvatars('alice');

    prefetchQortalAvatars(['alice', 'alice', 'User']);
    prefetchQortalAvatars(['alice'], { askFirst: true });
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(images).toHaveLength(1);
    expect(images[0].src).toBe(qortalAvatarUrl('alice'));
  });

  it('remembers a name whose avatar fails, once the node says it has none', async () => {
    const images = collectImages();
    const fetchMock = nodeWithAvatars('alice');

    prefetchQortalAvatars(['alice', 'bob']);
    images[0].onload?.();
    images[1].onerror?.();
    // Failures wait a moment to be checked together.
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isAvatarMissing('bob')).toBe(true);
    expect(isAvatarMissing('alice')).toBe(false);
  });

  it('with askFirst, asks the node once and loads only the names that have an avatar', async () => {
    const images = collectImages();
    const fetchMock = nodeWithAvatars('alice');

    prefetchQortalAvatars(['alice', 'bob', 'carol'], { askFirst: true });
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(images.map((image) => image.src)).toEqual([
      qortalAvatarUrl('alice'),
    ]);
    expect(isAvatarMissing('bob')).toBe(true);
  });

  it('skips names known to have no avatar or already loaded, without asking', async () => {
    // Loaded by a card first; the picture held for it isn't a prefetch.
    rememberLoadedAvatar('alice', qortalAvatarUrl('alice'));
    const images = collectImages();
    const fetchMock = nodeWithAvatars();
    markAvatarMissing('bob');

    prefetchQortalAvatars(['alice', 'bob'], { askFirst: true });
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(images).toHaveLength(0);
  });

  it('with askFirst, loads them all when the node cannot be asked', async () => {
    const images = collectImages();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      })
    );

    prefetchQortalAvatars(['alice', 'bob'], { askFirst: true });
    await settle();

    expect(images.map((image) => image.src)).toEqual([
      qortalAvatarUrl('alice'),
      qortalAvatarUrl('bob'),
    ]);
  });
});
