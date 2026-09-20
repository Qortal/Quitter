import { describe, it, expect } from 'vitest';
import { parseBioLinks, peelTrailingPunctuation } from '../../utils/bioLinks';

describe('peelTrailingPunctuation', () => {
  it('leaves a clean URL unchanged', () => {
    expect(peelTrailingPunctuation('https://example.com')).toEqual({
      url: 'https://example.com',
      trail: '',
    });
  });

  it('peels sentence punctuation from a URL', () => {
    expect(peelTrailingPunctuation('qortal://APP/Quitter.')).toEqual({
      url: 'qortal://APP/Quitter',
      trail: '.',
    });
  });
});

describe('parseBioLinks', () => {
  it('returns an empty list for empty text', () => {
    expect(parseBioLinks('')).toEqual([]);
  });

  it('keeps plain text as a single segment', () => {
    expect(parseBioLinks('Hello from Alice')).toEqual([
      { type: 'text', value: 'Hello from Alice' },
    ]);
  });

  it('splits qortal and https links from surrounding text', () => {
    expect(
      parseBioLinks(
        'Visit qortal://APP/Quitter and https://example.com today'
      )
    ).toEqual([
      { type: 'text', value: 'Visit ' },
      { type: 'qortal', value: 'qortal://APP/Quitter' },
      { type: 'text', value: ' and ' },
      { type: 'https', value: 'https://example.com' },
      { type: 'text', value: ' today' },
    ]);
  });

  it('treats http links as copyable web links', () => {
    expect(parseBioLinks('see http://example.com')).toEqual([
      { type: 'text', value: 'see ' },
      { type: 'https', value: 'http://example.com' },
    ]);
  });

  it('peels trailing punctuation off highlighted links', () => {
    expect(parseBioLinks('Go to https://example.com.')).toEqual([
      { type: 'text', value: 'Go to ' },
      { type: 'https', value: 'https://example.com' },
      { type: 'text', value: '.' },
    ]);
  });

  it('keeps newlines and extra spaces in text segments', () => {
    expect(parseBioLinks('Hello\n  world')).toEqual([
      { type: 'text', value: 'Hello\n  world' },
    ]);
  });
});
