import { describe, expect, it, vi } from 'vitest';
import {
  renderSubwireArticleHtml,
  restoreSubwireImages,
} from '../../utils/subwireArticleHtml';
import {
  publishSubwireLike,
  subwireLikeIdentifier,
  SUBWIRE_PUBLIC_SALT,
} from '../../utils/subwireLikes';

describe('Subwire article html', () => {
  it('restores image tokens and renders the article', () => {
    const markdown = restoreSubwireImages(
      '# Hello\n\nA **bold** line.\n\n![Cover](subwire-image://0)',
      [{ src: 'UklGRmVt' }]
    );
    const html = renderSubwireArticleHtml(markdown);
    expect(html).toContain('<h1>Hello</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('src="data:image/webp;base64,UklGRmVt"');
    expect(html).not.toContain('<script');
  });
});

describe('Subwire article likes', () => {
  it('hashes the like with Subwire salt and the article id', async () => {
    const hashString = async (value: string, _strength: unknown, salt?: string) =>
      `${salt}:${value}`;
    await expect(
      subwireLikeIdentifier(hashString, 'article-1', 14)
    ).resolves.toBe(
      `${SUBWIRE_PUBLIC_SALT}:like${SUBWIRE_PUBLIC_SALT}:article-1`
    );
  });

  it('publishes the same like payload Subwire uses', async () => {
    const request = vi.fn(async () => ({}));
    (globalThis as { qortalRequest?: typeof request }).qortalRequest = request;
    const hashString = async (value: string) => value.slice(0, 4);
    await publishSubwireLike('article-1', 'alice', hashString, 14);
    expect(request).toHaveBeenCalledWith({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: 'alice',
      identifier: 'likearti',
      data64: btoa('this article has been liked'),
    });
  });
});
