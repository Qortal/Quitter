import { describe, expect, it } from 'vitest';
import {
  hashtagDescriptionQuery,
  hashtagListName,
  hashtagToken,
  packHashtagKeywords,
  QDN_DESCRIPTION_MAX_BYTES,
} from '../../utils/hashtagSearch';

describe('hashtag search query', () => {
  it('lowercases the tag and encodes the hash once', () => {
    expect(hashtagToken('#News')).toBe('news');
    expect(hashtagDescriptionQuery('News')).toBe(encodeURIComponent('~#news~'));
    expect(hashtagDescriptionQuery('#News')).toBe(encodeURIComponent('~#news~'));
    expect(decodeURIComponent(hashtagDescriptionQuery('#News')!)).toBe('~#news~');
  });

  it('gives each tag its own list', () => {
    expect(hashtagListName('#News')).toBe('search-hashtag-news');
    expect(hashtagListName('stopdigitalid')).toBe('search-hashtag-stopdigitalid');
  });
});

describe('packHashtagKeywords', () => {
  it('keeps every tag that fits, including ones after the first two', () => {
    const packed = packHashtagKeywords([
      '#Qortal',
      '#News',
      '#StopDigitalID',
    ]);
    expect(packed).toBe('~#qortal~,~#news~,~#stopdigitalid~');
  });

  it('leaves room for mention and reply markers', () => {
    const extras = ['~@abcdefghijklmn~', '~rplyabcdefghijklmn~'];
    const tags = Array.from({ length: 40 }, (_, index) => `#tag${index}word`);
    const packed = packHashtagKeywords(tags, extras);
    const description = [packed, ...extras].join(',');
    expect(new TextEncoder().encode(description).length).toBeLessThanOrEqual(
      QDN_DESCRIPTION_MAX_BYTES
    );
    expect(packed.split(',').length).toBeGreaterThan(2);
    expect(packed.startsWith('~#tag0word~')).toBe(true);
  });
});
