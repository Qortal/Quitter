import { describe, expect, it } from 'vitest';
import {
  buildLibraryGifEmbed,
  collectLibraryGifsFromMedia,
  createLibraryGifAttachment,
  filterLibraryGifs,
  findLibraryGifEmbeds,
  gifTagCounts,
  gifsFromPostSources,
  isLibraryGifEmbedUrl,
  parseLibraryGifEmbed,
  toPostLibraryGif,
} from '../../utils/libraryGifs';

const dance = {
  name: 'Alice',
  identifier: 'gif-dance1',
  service: 'IMAGE',
  description: 'dance happy party',
};

describe('libraryGifs', () => {
  it('builds and parses the GIFs Q-App embed pointer', () => {
    const url = buildLibraryGifEmbed(dance);
    expect(url).toContain('qortal://use-embed/IMAGE?');
    expect(parseLibraryGifEmbed(url)).toEqual({
      identifier: 'gif-dance1',
      name: 'Alice',
      service: 'IMAGE',
    });
    expect(isLibraryGifEmbedUrl(url)).toBe(true);
    expect(
      isLibraryGifEmbedUrl(
        'qortal://use-embed/IMAGE?name=Alice&identifier=photo-1&service=IMAGE'
      )
    ).toBe(false);
  });

  it('filters the catalog locally and ranks tags', () => {
    const rows = [
      dance,
      {
        name: 'Bob',
        identifier: 'gif-cat2',
        service: 'IMAGE',
        description: 'cat sleepy',
      },
    ];
    expect(filterLibraryGifs(rows, 'happy')).toEqual([dance]);
    expect(filterLibraryGifs(rows, '', 'cat')).toHaveLength(1);
    expect(gifTagCounts(rows, 4).map((row) => row.tag)).toContain('dance');
  });

  it('collects GIF pointers from media and published text', () => {
    const attachment = createLibraryGifAttachment(dance);
    expect(attachment.type).toBe('gif');
    expect(attachment.libraryGif?.identifier).toBe('gif-dance1');
    expect(collectLibraryGifsFromMedia([attachment])).toEqual([
      expect.objectContaining({
        identifier: 'gif-dance1',
        libraryGif: true,
        name: 'Alice',
      }),
    ]);

    const embed = buildLibraryGifEmbed(dance);
    expect(findLibraryGifEmbeds(`lol ${embed}`)).toHaveLength(1);
    expect(
      gifsFromPostSources({
        gifs: [toPostLibraryGif(dance)],
        text: embed,
      })
    ).toHaveLength(1);
  });

  it('finds a GIF that is only linked in the text, for editing', () => {
    const embed = buildLibraryGifEmbed(dance);
    expect(gifsFromPostSources({ text: `Quitter post ${embed}` })).toEqual([
      expect.objectContaining({ identifier: 'gif-dance1', name: 'Alice' }),
    ]);
  });
});
