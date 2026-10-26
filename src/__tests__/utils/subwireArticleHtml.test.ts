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

  it('restores each picture past the tenth from its own token', () => {
    const images = Array.from({ length: 13 }, (_, index) => ({
      src: `IMG${index}`,
    }));
    const markdown = restoreSubwireImages(
      '![a](subwire-image://1)\n\n![b](subwire-image://10)\n\n![c](subwire-image://12)\n\n![d](subwire-image://40)',
      images
    );
    const html = renderSubwireArticleHtml(markdown);
    const srcs = Array.from(html.matchAll(/src="([^"]+)"/g), (m) => m[1]);
    expect(srcs).toEqual([
      'data:image/webp;base64,IMG1',
      'data:image/webp;base64,IMG10',
      'data:image/webp;base64,IMG12',
    ]);
    // A token with no picture behind it stays out of the page.
    expect(html).not.toContain('subwire-image://40"');
  });

  it('opens a Qortal link written as code', () => {
    const html = renderSubwireArticleHtml(
      'Find it at **`qortal://APP/Q-Shop+`** or `qortal://APP/Q-Shop+`.'
    );
    const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g), (m) => m[1]);
    expect(hrefs).toEqual(['qortal://APP/Q-Shop+', 'qortal://APP/Q-Shop+']);
    expect(html).toContain('<code>qortal://APP/Q-Shop+</code></a>');
  });

  it('links bare, bracketed, and markdown URLs with a real href', () => {
    const html = renderSubwireArticleHtml(
      [
        'Visit https://qortal.org/docs, then www.example.com.',
        'Join qortal://use-group/action-join/groupid-820 today!',
        'Read <qortal://APP/Q-Blog/alice/notes> and [the wiki](https://en.wikipedia.org/wiki/Qortal_(blockchain)).',
        'Bold **https://bold.example/path** and `https://not.a.link`.',
      ].join('\n\n')
    );
    const hrefs = Array.from(html.matchAll(/href="([^"]+)"/g), (m) => m[1]);
    expect(hrefs).toEqual([
      'https://qortal.org/docs',
      'https://www.example.com',
      'qortal://use-group/action-join/groupid-820',
      'qortal://APP/Q-Blog/alice/notes',
      'https://en.wikipedia.org/wiki/Qortal_(blockchain)',
      'https://bold.example/path',
    ]);
    expect(html).toContain('<strong><a href="https://bold.example/path"');
    expect(html).toContain('<code>https://not.a.link</code>');
    expect(html).toContain('title="Join this group"');
    expect(html).toContain('title="Open in a new tab"');
    expect(html).toContain('>the wiki</a>.');
    expect(html).not.toContain('data-qortal-href');
  });

  it('keeps a balanced bracket on a bare URL', () => {
    const html = renderSubwireArticleHtml(
      'See https://en.wikipedia.org/wiki/Qortal_(blockchain).'
    );
    expect(html).toContain(
      'href="https://en.wikipedia.org/wiki/Qortal_(blockchain)"'
    );
    expect(html).toContain('</a>.</p>');
  });

  it('drops unsafe link targets but keeps their text', () => {
    const html = renderSubwireArticleHtml('[click](javascript:alert(1))');
    expect(html).not.toContain('<a');
    expect(html).toContain('click');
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
