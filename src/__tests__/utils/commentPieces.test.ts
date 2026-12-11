import { describe, expect, it } from 'vitest';
import { commentPieces } from '../../utils/commentPieces';

describe('commentPieces', () => {
  it('reads a name with spaces written as @{…}', () => {
    expect(commentPieces('Thanks @{Tester GO}, great video')).toEqual([
      { text: 'Thanks ' },
      { mention: 'Tester GO' },
      { text: ', great video' },
    ]);
  });

  it('reads a plain @name after a space or at the start', () => {
    expect(commentPieces('@bob and @alice-2!')).toEqual([
      { mention: 'bob' },
      { text: ' and ' },
      { mention: 'alice-2' },
      { text: '!' },
    ]);
  });

  it('leaves e-mail addresses and an empty @{} as text', () => {
    expect(commentPieces('mail me at me@example.com')).toEqual([
      { text: 'mail me at me@example.com' },
    ]);
    expect(commentPieces('odd @{ } here')).toEqual([{ text: 'odd @{ } here' }]);
    expect(commentPieces('')).toEqual([]);
  });
});
