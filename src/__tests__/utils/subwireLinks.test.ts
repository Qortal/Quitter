import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchSubwireArticle,
  findSubwireArticleLinks,
  parseSubwireArticleLink,
  resetSubwirePreviewCache,
  resolveSubwireCoverImage,
  subwireArticleExcerpt,
} from '../../utils/subwireLinks';

const publicationLink =
  'qortal://APP/SubWire/publication/JonahQ/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

describe('parseSubwireArticleLink', () => {
  it('parses a SubWire publication link', () => {
    expect(parseSubwireArticleLink(publicationLink)).toEqual({
      name: 'JonahQ',
      identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
      url: publicationLink,
    });
  });

  it('parses the article route and encoded author names', () => {
    expect(
      parseSubwireArticleLink(
        'qortal://APP/SubWire/article/Simon%20James/article-id-1'
      )
    ).toEqual({
      name: 'Simon James',
      identifier: 'article-id-1',
      url: 'qortal://APP/SubWire/article/Simon%20James/article-id-1',
    });
  });

  it('ignores author profile links', () => {
    expect(
      parseSubwireArticleLink('qortal://APP/SubWire/author/JonahQ')
    ).toBeNull();
  });
});

describe('findSubwireArticleLinks', () => {
  it('finds a complete publication link in surrounding text', () => {
    const found = findSubwireArticleLinks(`Read this ${publicationLink} later`);
    expect(found).toHaveLength(1);
    expect(found[0].name).toBe('JonahQ');
  });
});

describe('subwireArticleExcerpt and cover images', () => {
  it('prefers the subtitle over markdown content', () => {
    expect(
      subwireArticleExcerpt({
        subtitle: 'A short deck',
        content: '# Long markdown body\n\nMore words',
      })
    ).toBe('A short deck');
  });

  it('uses an embedded WebP cover payload', () => {
    expect(
      resolveSubwireCoverImage(
        { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
        'JonahQ',
        'article-id'
      )
    ).toBe('data:image/webp;base64,UklGRmVtYmVkZGVkLXdlYnA=');
  });
});

describe('fetchSubwireArticle', () => {
  const qortalRequestMock = vi.fn();

  beforeEach(() => {
    resetSubwirePreviewCache();
    qortalRequestMock.mockReset();
    (
      global as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('reads the publication document from QDN', async () => {
    qortalRequestMock.mockResolvedValue({
      title: 'Why Qortal Matters',
      subtitle: 'A short deck',
      name: 'JonahQ',
      timestamp: 1_700_000_000_000,
      coverImage: { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
    });

    const ref = parseSubwireArticleLink(publicationLink);
    await expect(fetchSubwireArticle(ref!)).resolves.toEqual({
      author: 'JonahQ',
      title: 'Why Qortal Matters',
      excerpt: 'A short deck',
      coverImage: 'data:image/webp;base64,UklGRmVtYmVkZGVkLXdlYnA=',
      createdAt: 1_700_000_000_000,
      url: publicationLink,
    });
    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'FETCH_QDN_RESOURCE',
      name: 'JonahQ',
      service: 'DOCUMENT',
      identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1',
    });
  });
});
