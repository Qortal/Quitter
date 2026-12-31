import { describe, expect, it } from 'vitest';
import {
  feedSearchTarget,
  postMatchesWords,
  postSearchListName,
  postWordSearches,
  searchableText,
  searchWords,
  withSearchText,
} from '../../utils/postSearch';

const bytes = (text: string) => new TextEncoder().encode(text).length;

describe('searchableText', () => {
  it('keeps the words on one line, without links or ~', () => {
    expect(
      searchableText(
        'Watch this!\n\nqortal://APP/Q-Tube/x https://a.b/c ~#fake~ @{Simon James}'
      )
    ).toBe('Watch this! #fake @Simon James');
  });

  it('is empty for nothing', () => {
    expect(searchableText(undefined)).toBe('');
    expect(searchableText('  https://only.a/link ')).toBe('');
  });
});

describe('withSearchText', () => {
  it('puts a short text after the marks, on its own line', () => {
    expect(withSearchText('~#qortal~,~@hash~', 'Hello #qortal world')).toBe(
      '~#qortal~,~@hash~\nHello #qortal world'
    );
  });

  it('is the text alone when there are no marks', () => {
    expect(withSearchText('', 'Just words')).toBe('Just words');
  });

  it('leaves the marks alone when there is no text', () => {
    expect(withSearchText('~#a~', '   ')).toBe('~#a~');
    expect(withSearchText('', '')).toBe('');
  });

  it('never cuts the marks, and leaves the text out when they fill it', () => {
    const marks = Array.from({ length: 22 }, (_, i) => `~#topic${i}~`).join(
      ','
    );
    expect(bytes(marks)).toBeGreaterThan(220);
    expect(withSearchText(marks, 'some words here')).toBe(marks);
  });

  it('keeps a long text’s start and adds keywords from the rest', () => {
    const start =
      'Today I went walking along the river with friends and we talked about many things for hours';
    const rest =
      ' then later the conversation turned to astronomy, telescopes, nebulae and the distant galaxies we hope to photograph';
    const text = `${start}${rest}${rest}`;
    const description = withSearchText('~@hash~', text);
    expect(bytes(description)).toBeLessThanOrEqual(240);
    const [head, body] = description.split('\n');
    expect(head.startsWith('~@hash~,~+~,~k:')).toBe(true);
    expect(body.startsWith('Today I went walking')).toBe(true);
    // Words past the start can still be found.
    expect(description).toContain('telescopes');
    expect(head).toContain('galaxies');
    expect(head).toContain('photograph');
  });

  it('stays within 240 bytes with wide characters', () => {
    const description = withSearchText(
      '~#日本~',
      '日本語の文章です。'.repeat(40)
    );
    expect(bytes(description)).toBeLessThanOrEqual(240);
    expect(description.startsWith('~#日本~,~+~')).toBe(true);
  });
});

describe('feedSearchTarget', () => {
  it('opens a hashtag for #tag', () => {
    expect(feedSearchTarget('#Qortal')).toEqual({
      kind: 'hashtag',
      tag: 'Qortal',
    });
  });

  it('looks for a person for @name', () => {
    expect(feedSearchTarget('@{Simon James}')).toEqual({
      kind: 'person',
      name: 'Simon James',
    });
    expect(feedSearchTarget('@bob')).toEqual({ kind: 'person', name: 'bob' });
    expect(feedSearchTarget('@')).toBeNull();
  });

  it('searches words for anything else', () => {
    expect(feedSearchTarget('  Omid   Mouazzen ')).toEqual({
      kind: 'words',
      query: 'Omid Mouazzen',
      words: ['mouazzen', 'omid'],
    });
    expect(feedSearchTarget('#qortal news')?.kind).toBe('words');
    expect(feedSearchTarget('   ')).toBeNull();
    expect(feedSearchTarget('a')).toBeNull();
  });
});

describe('searchWords', () => {
  it('drops repeats and words inside other words, longest first', () => {
    expect(searchWords('Art start ART go')).toEqual(['start', 'go']);
  });

  it('drops ~ and commas so a search can’t look for a mark', () => {
    expect(searchWords('~@hash~,news')).toEqual(['@hash', 'news']);
  });
});

describe('postMatchesWords', () => {
  it('needs every word in the post’s words, case ignored', () => {
    const post = { text: 'Omid Mouazzen subbed in EN' };
    expect(postMatchesWords(post, ['mouazzen', 'omid'])).toBe(true);
    expect(postMatchesWords(post, ['mouazzen', 'french'])).toBe(false);
  });

  it('reads rich text without its tags', () => {
    expect(
      postMatchesWords(
        { text: '', richText: '<p><strong>Big</strong> news</p>' },
        ['news', 'big']
      )
    ).toBe(true);
    expect(
      postMatchesWords({ richText: '<strong>x</strong>' }, ['strong'])
    ).toBe(false);
  });

  it('lets a post that hasn’t loaded through', () => {
    expect(postMatchesWords(undefined, ['x'])).toBe(true);
  });
});

describe('postWordSearches', () => {
  it('searches posts and replies for the longest word, encoded once, without prefix', () => {
    const searches = postWordSearches({
      feed: 'all',
      words: ['café', 'go'],
      postPrefix: 'POSTS-',
      replyPrefix: 'REPLIES-',
    });
    expect(searches).toEqual([
      {
        service: 'DOCUMENT',
        identifier: 'POSTS-',
        description: 'caf%C3%A9',
        limit: 20,
        reverse: true,
        mode: 'ALL',
      },
      expect.objectContaining({ identifier: 'REPLIES-' }),
    ]);
    expect(searches.every((search) => !('prefix' in search))).toBe(true);
  });

  it('searches the people followed, 25 names a search', () => {
    const followingNames = Array.from({ length: 30 }, (_, i) => `n${i}`);
    const searches = postWordSearches({
      feed: 'following',
      words: ['news'],
      postPrefix: 'POSTS-',
      replyPrefix: 'REPLIES-',
      followingNames,
    });
    expect(searches).toHaveLength(4);
    expect(searches[0]).toMatchObject({
      identifier: 'POSTS-',
      names: followingNames.slice(0, 25),
      exactMatchNames: true,
      description: 'news',
    });
    expect(searches[3]).toMatchObject({
      identifier: 'REPLIES-',
      names: followingNames.slice(25),
    });
  });

  it('has nothing to search when nobody is followed', () => {
    expect(
      postWordSearches({
        feed: 'following',
        words: ['news'],
        postPrefix: 'P',
        replyPrefix: 'R',
        followingNames: [],
      })
    ).toEqual([]);
  });
});

describe('postSearchListName', () => {
  it('is one list per feed and search', () => {
    expect(postSearchListName('all', ['mouazzen', 'omid'])).toBe(
      'feed-search-all-mouazzen-omid'
    );
    expect(postSearchListName('following', ['?!'])).toBe(
      'feed-search-following-q'
    );
  });
});
