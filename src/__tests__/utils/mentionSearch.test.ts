import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  NAME_CANCEL_MARK,
  afterPickedMention,
  extractMentionQuery,
  fetchMentionNameSuggestions,
  hashtagAtCaret,
  matchingFollowedNames,
  mentionWordAfterCaret,
  nameHasCancelMark,
  parseNameSearchResults,
  qortalAvatarUrl,
  qortalAvatarViewerSources,
  rankMentionSuggestions,
  splitNameHighlight,
} from '../../utils/mentionSearch';

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

describe('extractMentionQuery', () => {
  it('reads a simple @name at the start or after a space', () => {
    expect(extractMentionQuery('@Qortal')).toBe('Qortal');
    expect(extractMentionQuery('hello @Qortal')).toBe('Qortal');
  });

  it('keeps typing a spaced name like Qortal Justin', () => {
    expect(extractMentionQuery('@Qortal Justin')).toBe('Qortal Justin');
    expect(extractMentionQuery('hi @Qortal J')).toBe('Qortal J');
  });

  it('stays open after a single trailing space', () => {
    expect(extractMentionQuery('@Qortal ')).toBe('Qortal ');
  });

  it('closes after two spaces or when the mention is already wrapped', () => {
    expect(extractMentionQuery('@Qortal Justin  ')).toBeNull();
    expect(extractMentionQuery('thanks @{Qortal Justin}')).toBeNull();
  });

  it('returns an empty query for a bare @', () => {
    expect(extractMentionQuery('@')).toBe('');
    expect(extractMentionQuery('say @')).toBe('');
  });

  it('does not treat email-style text as a mention', () => {
    expect(extractMentionQuery('user@Qortal')).toBeNull();
  });
});

describe('mentionWordAfterCaret', () => {
  it('reads the word an @ was put in front of', () => {
    expect(mentionWordAfterCaret('', 'Q-Blog ?')).toBe('Q-Blog');
    expect(mentionWordAfterCaret('Q-', 'Blog and more')).toBe('Blog');
  });

  it('leaves out punctuation that ends a sentence', () => {
    expect(mentionWordAfterCaret('', 'Q-Blog?')).toBe('Q-Blog');
    expect(mentionWordAfterCaret('', 'Q-Blog, or')).toBe('Q-Blog');
    expect(mentionWordAfterCaret('', 'alice).')).toBe('alice');
  });

  it('reads nothing once the name typed ends in a space, or at a space', () => {
    expect(mentionWordAfterCaret('Qortal ', 'Justin')).toBe('');
    expect(mentionWordAfterCaret('alice', ' next')).toBe('');
    expect(mentionWordAfterCaret('', '')).toBe('');
  });

  it('stops at another @ or a brace', () => {
    expect(mentionWordAfterCaret('', 'bob@carol')).toBe('bob');
    expect(mentionWordAfterCaret('', 'bob}')).toBe('bob');
  });
});

describe('hashtagAtCaret', () => {
  it('reads a tag being typed', () => {
    expect(hashtagAtCaret('see #bit', 8)).toEqual({
      start: 4,
      end: 8,
      query: 'bit',
    });
  });

  it('reads the whole word a # was put in front of', () => {
    // "see #|bitcoin today", the caret just after the "#".
    expect(hashtagAtCaret('see #bitcoin today', 5)).toEqual({
      start: 4,
      end: 12,
      query: 'bitcoin',
    });
    expect(hashtagAtCaret('#Qortal?', 1)).toEqual({
      start: 0,
      end: 7,
      query: 'Qortal',
    });
  });

  it('reads an empty tag for a bare #', () => {
    expect(hashtagAtCaret('see #', 5)).toEqual({ start: 4, end: 5, query: '' });
  });

  it('is no tag inside a word, after a space, or in a link', () => {
    expect(hashtagAtCaret('issue#12', 6)).toBeNull();
    expect(hashtagAtCaret('#torq next', 10)).toBeNull();
    expect(hashtagAtCaret('qortal://APP/x#y', 15)).toBeNull();
  });
});

describe('afterPickedMention', () => {
  it('ends the search at the space after a picked name', () => {
    const picked = new Set(['@Q-Tube', '@{Simon James}']);
    expect(afterPickedMention('hi @Q-Tube ', picked)).toBe(true);
    expect(afterPickedMention('hi @Q-Tube and more', picked)).toBe(true);
    // Still being picked, or changed since.
    expect(afterPickedMention('hi @Q-Tube', picked)).toBe(false);
    expect(afterPickedMention('hi @Q-Tub', picked)).toBe(false);
    expect(afterPickedMention('hi @Q-Tube ok @Q-T', picked)).toBe(false);
  });
});

describe('parseNameSearchResults', () => {
  it('accepts objects and plain strings', () => {
    expect(
      parseNameSearchResults([{ name: 'Qortal' }, 'Qortal Justin', { name: '' }])
    ).toEqual(['Qortal', 'Qortal Justin']);
  });

  it('returns an empty list for a non-array response', () => {
    expect(parseNameSearchResults(null)).toEqual([]);
  });
});

describe('rankMentionSuggestions', () => {
  const names = [
    'AlphaQortal',
    'Qortal',
    'QortalHub',
    'Qortal Justin',
    'Other',
  ];

  it('surfaces spaced names that start with the query instead of dropping them', () => {
    expect(rankMentionSuggestions(names, 'Qortal')).toEqual([
      'Qortal',
      'QortalHub',
      'Qortal Justin',
      'AlphaQortal',
    ]);
  });

  it('boosts followed names and exact matches', () => {
    expect(
      rankMentionSuggestions(names, 'Qortal', ['Qortal Justin'])
    ).toEqual(['Qortal', 'Qortal Justin', 'QortalHub', 'AlphaQortal']);
  });

  it('filters followed names by query', () => {
    expect(matchingFollowedNames(['Qortal Justin', 'bob'], 'qortal')).toEqual([
      'Qortal Justin',
    ]);
  });
});

describe('splitNameHighlight and avatar url', () => {
  it('highlights the matching part of a spaced name', () => {
    expect(splitNameHighlight('Qortal Justin', 'Qortal')).toEqual([
      { text: 'Qortal', match: true },
      { text: ' Justin', match: false },
    ]);
  });

  it('encodes spaces in avatar paths', () => {
    expect(qortalAvatarUrl('Qortal Justin')).toBe(
      '/arbitrary/THUMBNAIL/Qortal%20Justin/qortal_avatar?async=true'
    );
    expect(qortalAvatarUrl('Qortal Justin', 'IMAGE')).toBe(
      '/arbitrary/IMAGE/Qortal%20Justin/qortal_avatar?async=true'
    );
    expect(qortalAvatarUrl('Qortal Justin', 'THUMBNAIL', { async: false })).toBe(
      '/arbitrary/THUMBNAIL/Qortal%20Justin/qortal_avatar'
    );
    expect(qortalAvatarViewerSources('alice')[0]).toBe(qortalAvatarUrl('alice'));
  });

  it('detects the Braille blank cancel mark in a name', () => {
    expect(nameHasCancelMark(`Qortal${NAME_CANCEL_MARK}Justin`)).toBe(true);
    expect(nameHasCancelMark('Qortal Justin')).toBe(false);
  });
});

describe('fetchMentionNameSuggestions', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
  });

  it('merges prefix and contains searches so names like Qortal Justin stay visible', async () => {
    qortalRequestMock.mockImplementation(async (request: { prefix?: boolean }) => {
      if (request.prefix) {
        return [
          { name: 'Qortal' },
          { name: 'QortalDemo' },
          { name: 'QortalHub' },
        ];
      }
      return [
        { name: 'Qortal Justin' },
        { name: 'AlphaQortal' },
      ];
    });

    const names = await fetchMentionNameSuggestions('Qortal', []);

    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_NAMES',
        query: 'Qortal',
        prefix: false,
        limit: 80,
      })
    );
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_NAMES',
        query: 'Qortal',
        prefix: true,
        limit: 40,
      })
    );
    expect(names).toContain('Qortal Justin');
    expect(names[0]).toBe('Qortal');
  });

  it('returns followed names without calling the API for a bare @', async () => {
    const names = await fetchMentionNameSuggestions('', ['alice', 'bob']);
    expect(qortalRequestMock).not.toHaveBeenCalled();
    expect(names).toEqual(['bob', 'alice']);
  });
});
