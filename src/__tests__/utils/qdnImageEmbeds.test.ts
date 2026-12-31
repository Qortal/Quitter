import { describe, expect, it } from 'vitest';
import {
  findQdnImageEmbeds,
  isQdnImageEmbedUrl,
  parseQdnImageEmbed,
} from '../../utils/qdnImageEmbeds';
import { postImageDisplayUrls } from '../../utils/postImageUrl';
import {
  stripQuitterCompatLinks,
  stripQuitterCompatRichText,
  visiblePostText,
} from '../../utils/quitterCompat';

const MEME =
  'qortal://use-embed/IMAGE?name=IronFixXxeR&identifier=meme-9233bb012bd1&service=IMAGE&mimeType=image%2Fjpeg&timestamp=1790974180529';

describe('qdnImageEmbeds', () => {
  it('parses a Q-MEME image embed', () => {
    expect(parseQdnImageEmbed(MEME)).toEqual({
      link: MEME,
      name: 'IronFixXxeR',
      identifier: 'meme-9233bb012bd1',
      service: 'IMAGE',
      mimeType: 'image/jpeg',
    });
  });

  it('leaves library GIFs and other services to their own handlers', () => {
    expect(
      isQdnImageEmbedUrl(
        'qortal://use-embed/IMAGE?name=A&identifier=gif-abc&service=IMAGE'
      )
    ).toBe(false);
    expect(
      isQdnImageEmbedUrl(
        'qortal://use-embed/IMAGE?name=A&identifier=x&service=THUMBNAIL'
      )
    ).toBe(false);
    expect(isQdnImageEmbedUrl('qortal://use-embed/IMAGE?name=A')).toBe(false);
  });

  it('finds embeds in text once, without trailing punctuation', () => {
    const found = findQdnImageEmbeds(`look ${MEME}. again ${MEME}`);
    expect(found).toHaveLength(1);
    expect(found[0].link).toBe(MEME);
  });

  it('renders as a QDN photo URL', () => {
    expect(postImageDisplayUrls(findQdnImageEmbeds(MEME))).toEqual([
      '/arbitrary/IMAGE/IronFixXxeR/meme-9233bb012bd1',
    ]);
  });

  it('hides the link only when the picture is shown', () => {
    const text = `funny\n\n${MEME}`;
    expect(visiblePostText(text, { hasEmbeddedImage: true })).toBe('funny');
    expect(visiblePostText(text)).toBe(text);
  });

  it('leaves the link out of the editor, where the meme is a tile', () => {
    expect(
      stripQuitterCompatLinks(`funny\n\n${MEME}`, {
        name: 'alice',
        identifier: 'post-1',
      })
    ).toBe('funny');
    expect(
      stripQuitterCompatRichText(`<p>funny ${MEME.replace(/&/g, '&amp;')}</p>`)
    ).not.toContain('use-embed');
  });

  it('keeps a link the author kept as text', () => {
    expect(stripQuitterCompatLinks(MEME, { plainLinks: [MEME] })).toBe(MEME);
  });
});
