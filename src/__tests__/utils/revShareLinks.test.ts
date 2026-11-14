import { afterEach, describe, expect, it } from 'vitest';
import {
  buildRevShareLink,
  isRevShareLink,
  parseRevShareLink,
} from '../../utils/revShareLinks';

describe('revShareLinks', () => {
  afterEach(() => {
    delete (window as { _qdnName?: string })._qdnName;
  });

  it('links Torq itself, so every reader’s Torq shows the card', () => {
    (window as { _qdnName?: string })._qdnName = 'testing';
    expect(buildRevShareLink('Simon James', 'rev_1')).toBe(
      'qortal://APP/Torq/rev/Simon%20James/rev_1'
    );
  });

  it('reads the Rev a link opens', () => {
    expect(
      parseRevShareLink('qortal://APP/Torq/rev/Simon%20James/rev_1')
    ).toEqual({
      url: 'qortal://APP/Torq/rev/Simon%20James/rev_1',
      name: 'Simon James',
      identifier: 'rev_1',
    });
    // Punctuation after a link in a sentence isn't part of it.
    expect(parseRevShareLink('qortal://APP/torq/rev/ann/rev_2).')).toEqual({
      url: 'qortal://APP/torq/rev/ann/rev_2',
      name: 'ann',
      identifier: 'rev_2',
    });
  });

  it('takes this copy of Torq’s own links too', () => {
    (window as { _qdnName?: string })._qdnName = 'testing';
    expect(isRevShareLink('qortal://APP/testing/rev/ann/rev_1')).toBe(true);
    expect(isRevShareLink('qortal://APP/Torq/rev/ann/rev_1')).toBe(true);
  });

  it('leaves other links alone', () => {
    for (const url of [
      'qortal://APP/Quitter/rev/ann/rev_1',
      'qortal://APP/Other/rev/ann/rev_1',
      'qortal://APP/Torq/rev/new',
      'qortal://APP/Torq/rev-reply/ann/reply_1',
      'qortal://APP/Torq/post/ann/post_1',
      'qortal://APP/Torq/rev/ann',
      'qortal://APP/Torq/rev/ann/rev_1/extra',
    ]) {
      expect(isRevShareLink(url)).toBe(false);
    }
  });
});
