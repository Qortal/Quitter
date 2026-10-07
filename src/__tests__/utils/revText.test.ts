import { describe, expect, it } from 'vitest';
import {
  averageColor,
  contrastRatio,
  explicitTextColors,
  mentionToken,
  readableOn,
  relativeLuminance,
  revTextPaint,
  splitRevText,
  toHexColor,
  withAlpha,
  withTextBackground,
} from '../../utils/revText';

describe('revText', () => {
  it('measures light and dark colours', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1);
    expect(relativeLuminance('#000000')).toBeCloseTo(0);
  });

  it('writes dark text on light highlights and light text on dark ones', () => {
    expect(readableOn('#fff36b')).toBe('#111111');
    expect(readableOn('#7856ff')).toBe('#ffffff');
  });

  it('puts plain captions straight on the media with a soft shadow', () => {
    expect(
      revTextPaint({ style: 'classic', color: '#5eb049', background: 'none' })
    ).toMatchObject({ color: '#5eb049', textShadow: expect.any(String) });
  });

  it('fills a solid highlight with the chosen colour', () => {
    expect(
      revTextPaint({ style: 'strong', color: '#ffffff', background: 'solid' })
    ).toEqual({ color: '#111111', backgroundColor: '#ffffff' });
  });

  it('keeps the chosen colour on a soft dark highlight', () => {
    expect(
      revTextPaint({ style: 'mono', color: '#84aff0', background: 'soft' })
    ).toEqual({ color: '#84aff0', backgroundColor: 'rgba(0, 0, 0, 0.55)' });
  });

  it('makes neon text glow in its colour', () => {
    const paint = revTextPaint({
      style: 'neon',
      color: '#f91880',
      background: 'none',
    });
    expect(paint.textShadow).toContain('#f91880');
    expect(paint.color).not.toBe('#f91880');
    expect(paint.backgroundColor).toBeUndefined();
  });
});

describe('splitRevText', () => {
  it('finds @mentions, @{long names}, and #tags', () => {
    expect(splitRevText('Hi @ann and @{Q Name}, see #qortal!')).toEqual([
      { kind: 'text', value: 'Hi ' },
      { kind: 'mention', value: '@ann', name: 'ann' },
      { kind: 'text', value: ' and ' },
      { kind: 'mention', value: '@{Q Name}', name: 'Q Name' },
      { kind: 'text', value: ', see ' },
      { kind: 'tag', value: '#qortal', tag: 'qortal' },
      { kind: 'text', value: '!' },
    ]);
  });

  it('leaves an email address alone', () => {
    expect(splitRevText('me@example.com')).toEqual([
      { kind: 'text', value: 'me@example.com' },
    ]);
  });

  it('writes long names in braces', () => {
    expect(mentionToken('ann')).toBe('@ann');
    expect(mentionToken('Q Name')).toBe('@{Q Name}');
  });
});

describe('revText highlight colours', () => {
  it('paints a highlight in its own colour, keeping the text colour', () => {
    expect(
      revTextPaint({
        style: 'classic',
        color: '#111111',
        background: 'solid',
        backgroundColor: '#ffb800',
      })
    ).toEqual({ color: '#111111', backgroundColor: '#ffb800' });
    expect(
      revTextPaint({
        style: 'classic',
        color: '#ffffff',
        background: 'soft',
        backgroundColor: '#7856ff',
      })
    ).toEqual({
      color: '#ffffff',
      backgroundColor: 'rgba(120, 86, 255, 0.55)',
    });
  });

  it('draws older highlights as before', () => {
    expect(
      revTextPaint({ style: 'mono', color: '#84aff0', background: 'soft' })
    ).toEqual({ color: '#84aff0', backgroundColor: 'rgba(0, 0, 0, 0.55)' });
    expect(
      revTextPaint({ style: 'strong', color: '#ffffff', background: 'solid' })
    ).toEqual({ color: '#111111', backgroundColor: '#ffffff' });
  });

  it('tints a neon highlight', () => {
    expect(
      revTextPaint({
        style: 'neon',
        color: '#f91880',
        background: 'solid',
        backgroundColor: '#1d9bf0',
      }).backgroundColor
    ).toBe('rgba(29, 155, 240, 0.85)');
  });

  it('converts and compares colours', () => {
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)');
    expect(withAlpha('red', 0.5)).toBe('rgba(0, 0, 0, 0.5)');
    expect(toHexColor(255, 128.4, -3)).toBe('#ff8000');
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1);
  });

  it('averages pixels, ignoring see-through ones', () => {
    expect(averageColor([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0])).toBe(
      '#800080'
    );
    expect(averageColor([1, 2, 3, 0])).toBeNull();
  });

  it('gives older highlights their own colour without changing the look', () => {
    expect(
      explicitTextColors({
        color: '#ffffff',
        background: 'solid' as const,
      })
    ).toEqual({
      color: '#111111',
      background: 'solid',
      backgroundColor: '#ffffff',
    });
    expect(
      explicitTextColors({ color: '#5eb049', background: 'soft' as const })
    ).toEqual({
      color: '#5eb049',
      background: 'soft',
      backgroundColor: '#000000',
    });
    const plain = { color: '#5eb049', background: 'none' as const };
    expect(explicitTextColors(plain)).toBe(plain);
  });

  it('turns a highlight on and keeps the words readable on it', () => {
    expect(
      withTextBackground(
        { color: '#ffffff', background: 'none' as const },
        '#fff36b'
      )
    ).toEqual({
      color: '#111111',
      background: 'solid',
      backgroundColor: '#fff36b',
    });
    // Words that already read well keep their colour.
    expect(
      withTextBackground(
        { color: '#ffffff', background: 'solid' as const },
        '#7856ff'
      )
    ).toEqual({
      color: '#ffffff',
      background: 'solid',
      backgroundColor: '#7856ff',
    });
  });
});
