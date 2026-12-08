import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  keepAvatarPicture,
  loadedAvatarSrc,
  rememberLoadedAvatar,
  resetLoadedAvatars,
} from '../../utils/loadedAvatar';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

describe('loaded avatars', () => {
  let made: Array<{ src: string }>;

  beforeEach(() => {
    made = [];
    class FakeImage {
      src = '';
      constructor() {
        made.push(this);
      }
    }
    vi.stubGlobal('Image', FakeImage);
  });

  afterEach(() => {
    resetLoadedAvatars();
    vi.unstubAllGlobals();
  });

  it('holds each loaded picture once, so a card coming back needs no download', () => {
    const ann = qortalAvatarUrl('Ann');
    rememberLoadedAvatar('Ann', ann);
    rememberLoadedAvatar('Ann', ann);
    rememberLoadedAvatar('Ann B', ann);

    expect(loadedAvatarSrc('Ann')).toBe(ann);
    expect(made.map((image) => image.src)).toEqual([ann]);
  });

  it('holds the picture a prefetch already loaded instead of making another', () => {
    const loadedByPrefetch = { src: qortalAvatarUrl('Bo') };
    keepAvatarPicture(
      loadedByPrefetch.src,
      loadedByPrefetch as unknown as HTMLImageElement
    );
    rememberLoadedAvatar('Bo', loadedByPrefetch.src);

    expect(made).toHaveLength(0);
  });

  it('leaves pictures already in memory alone, and holds at most 300', () => {
    rememberLoadedAvatar('Cy', 'blob:torq/1');
    rememberLoadedAvatar('Di', 'data:image/png;base64,AAAA');
    expect(made).toHaveLength(0);

    for (let index = 0; index <= 300; index += 1) {
      keepAvatarPicture(`/arbitrary/THUMBNAIL/n${index}/qortal_avatar`);
    }
    expect(made).toHaveLength(301);
    // The oldest went to make room: it is fetched into memory again.
    keepAvatarPicture('/arbitrary/THUMBNAIL/n0/qortal_avatar');
    keepAvatarPicture('/arbitrary/THUMBNAIL/n300/qortal_avatar');
    expect(made).toHaveLength(302);
  });
});
