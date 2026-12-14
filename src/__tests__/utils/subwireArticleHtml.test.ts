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

describe('Markdown from SubWire editor', () => {
  it('reads backslash escapes as the character itself', () => {
    const html = renderSubwireArticleHtml(
      [
        'Feet\\. \\*not em\\* \\_nor this\\_ \\[no link\\](note) \\`no code` \\\\ C:\\Users',
        '\\# Not a heading',
        '1\\. Not a list',
      ].join('\n\n')
    );
    expect(html).toBe(
      '<p>Feet. *not em* _nor this_ [no link](note) `no code` \\ C:\\Users</p>' +
        '<p># Not a heading</p><p>1. Not a list</p>'
    );
  });

  it('decodes entities once, as text', () => {
    const html = renderSubwireArticleHtml(
      'AT&amp;T &copy; 2026 &mdash; &#8364;5 &#x2713; &quot;q&quot; &#39;s&#39; &lt;b&gt;not bold&lt;/b&gt; &#42;not em&#42; &amp;lt; &unknown;'
    );
    expect(html).toBe(
      "<p>AT&amp;T © 2026 — €5 ✓ &quot;q&quot; 's' &lt;b&gt;not bold&lt;/b&gt; *not em* &amp;lt; &amp;unknown;</p>"
    );
  });

  it('shows strikethrough and underscore emphasis, not inside words', () => {
    const html = renderSubwireArticleHtml(
      'A ~~gone~~ word, __strong__, _em_, *em* and ***both***; snake_case_name and my_var_ stay; ~one~ stays.'
    );
    expect(html).toBe(
      '<p>A <del>gone</del> word, <strong>strong</strong>, <em>em</em>, <em>em</em> and <em><strong>both</strong></em>; snake_case_name and my_var_ stay; ~one~ stays.</p>'
    );
  });

  it('allows u, sup, sub, i, b and br with no attributes, and nothing else', () => {
    const html = renderSubwireArticleHtml(
      '<u>Under</u> x<sup>2</sup> H<sub>2</sub>O <i>old</i> <b>bold</b><br>next <U>caps</U> <span>no</span> <u class="x">no</u> <b>open'
    );
    expect(html).toBe(
      '<p><u>Under</u> x<sup>2</sup> H<sub>2</sub>O <i>old</i> <b>bold</b><br />next <u>caps</u> &lt;span&gt;no&lt;/span&gt; &lt;u class=&quot;x&quot;&gt;no&lt;/u&gt; &lt;b&gt;open</p>'
    );
  });

  it('draws rules, and makes text underlined with === or --- a heading', () => {
    const html = renderSubwireArticleHtml(
      [
        'Intro',
        '---',
        '***',
        '___',
        'Sell orders\n===',
        'Two lines\nof title\n---',
        'Text\n***',
      ].join('\n\n')
    );
    expect(html).toBe(
      '<p>Intro</p><hr /><hr /><hr /><h1>Sell orders</h1><h2>Two lines<br />of title</h2><p>Text</p><hr />'
    );
  });

  it('shows headings four to six', () => {
    const html = renderSubwireArticleHtml(
      '#### Four\n\n##### Five\n\n###### Six\n\n####### Seven'
    );
    expect(html).toBe(
      '<h4>Four</h4><h5>Five</h5><h6>Six</h6><p>####### Seven</p>'
    );
  });

  it('keeps the start number, shows task boxes and nests indented items', () => {
    const html = renderSubwireArticleHtml(
      [
        '3) Third\n4) Fourth',
        '- [ ] To do\n- [x] Done\n- [X] Also done',
        '1. One\n   - Alice\n   - Bob\n     1. Deep\n2. Two\n  - Two-space nest',
      ].join('\n\n')
    );
    expect(html).toBe(
      '<ol start="3"><li>Third</li><li>Fourth</li></ol>' +
        '<ul><li data-task="open">☐ To do</li><li data-task="done">☑ Done</li><li data-task="done">☑ Also done</li></ul>' +
        '<ol><li>One<ul><li>Alice</li><li>Bob<ol><li>Deep</li></ol></li></ul></li><li>Two<ul><li>Two-space nest</li></ul></li></ol>'
    );
  });

  it('keeps one list across blank lines between items', () => {
    const html = renderSubwireArticleHtml(
      [
        '1. First\n\n2. Second\n   \n3. Third',
        '- Item\n  indented line\nlazy line\n\n  New paragraph\n- Next',
        'Between',
        '5. Five',
      ].join('\n\n')
    );
    expect(html).toBe(
      '<ol><li>First</li><li>Second</li><li>Third</li></ol>' +
        '<ul><li><p>Item<br />indented line<br />lazy line</p><p>New paragraph</p></li><li>Next</li></ul>' +
        '<p>Between</p><ol start="5"><li>Five</li></ol>'
    );
  });
});

describe('Subwire article html safety', () => {
  const ALLOWED_TAGS = [
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'A',
    'IMG',
    'CODE',
    'PRE',
    'STRONG',
    'EM',
    'DEL',
    'U',
    'SUP',
    'SUB',
    'I',
    'B',
    'BR',
    'UL',
    'OL',
    'LI',
    'BLOCKQUOTE',
    'HR',
  ];
  const ALLOWED_ATTRIBUTES = [
    'href',
    'target',
    'rel',
    'title',
    'alt',
    'src',
    'start',
    'data-task',
  ];

  const expectInert = (html: string) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    for (const element of Array.from(root.querySelectorAll('*'))) {
      expect(ALLOWED_TAGS).toContain(element.tagName);
      for (const attribute of Array.from(element.attributes)) {
        expect(ALLOWED_ATTRIBUTES).toContain(attribute.name);
      }
      const href = element.getAttribute('href');
      if (href !== null) expect(href).toMatch(/^(https?|qortal):\/\//i);
      const src = element.getAttribute('src');
      if (src !== null) {
        expect(src).toMatch(/^(data:image\/|https?:\/\/|\/arbitrary\/)/i);
      }
    }
  };

  it('keeps script tags as text', () => {
    const html = renderSubwireArticleHtml(
      [
        '<script>alert(1)</script>',
        '<sup><script>alert(1)</script></sup>',
        '&lt;script&gt;alert(1)&lt;/script&gt;',
        '```\n<script>alert(1)</script>\n```',
      ].join('\n\n')
    );
    expectInert(html);
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('never writes an onerror or other event attribute', () => {
    const html = renderSubwireArticleHtml(
      [
        '<img src=x onerror=alert(1)>',
        '&#60;img src=x onerror=alert(1)&#62;',
        '<u onmouseover="alert(1)">x</u>',
        '![x" onerror="alert(1)](https://img.example/a.png)',
        '![`qortal://x"onerror="alert(1)`](https://img.example/a.png)',
        '[`qortal://x"onclick="alert(1)`](https://a.example/page)',
      ].join('\n\n')
    );
    expectInert(html);
    expect(html).toContain('alt="x&quot; onerror=&quot;alert(1)"');
  });

  it('opens no javascript: link, however it is written', () => {
    const html = renderSubwireArticleHtml(
      [
        '[a](javascript:alert(1))',
        '[b](JAVASCRIPT:alert(1))',
        '[c](&#106;avascript:alert(1))',
        '[d](java\\script:alert(1))',
        '[e](\\javascript:alert(1))',
        '<javascript:alert(1)>',
        '<a href="javascript:alert(1)">f</a>',
        '![g](javascript:alert(1))',
      ].join('\n\n')
    );
    expectInert(html);
    expect(html).not.toContain('href="javascript');
    expect(html).not.toContain('<img');
  });

  it('ignores a slot marker written into the text', () => {
    const html = renderSubwireArticleHtml(
      '![a](https://img.example/a.png) \uE0000\uE000 [b](https://a.example/\uE0000\uE000)'
    );
    expectInert(html);
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).not.toContain('\uE000');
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
