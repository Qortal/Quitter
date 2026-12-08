import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPostOnScreen } from '../../utils/postOnScreen';

function addCard(postId: string, rect: Partial<DOMRect>) {
  const card = document.createElement('div');
  card.setAttribute('data-torq-post-id', postId);
  card.getBoundingClientRect = () =>
    ({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      width: 0,
      height: 0,
      ...rect,
    }) as DOMRect;
  document.body.appendChild(card);
  return card;
}

const IN_VIEW = {
  top: 100,
  bottom: 400,
  left: 0,
  right: 300,
  width: 300,
  height: 300,
};

describe('isPostOnScreen', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('looks only at the cards of the post asked about', () => {
    const others = Array.from({ length: 30 }, (_, i) =>
      addCard(`other-${i}`, IN_VIEW)
    );
    const spies = others.map((card) => vi.spyOn(card, 'getBoundingClientRect'));
    addCard('post-1', IN_VIEW);

    expect(isPostOnScreen('post-1')).toBe(true);
    spies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(isPostOnScreen('post-2')).toBe(false);
  });

  it('needs the card to be in view, not just in the page', () => {
    addCard('post-1', { ...IN_VIEW, top: 5000, bottom: 5300 });
    expect(isPostOnScreen('post-1')).toBe(false);
    addCard('post-1', IN_VIEW);
    expect(isPostOnScreen('post-1')).toBe(true);
  });

  it('copes with quotes and backslashes in an identifier', () => {
    addCard('odd"id\\1', IN_VIEW);
    expect(isPostOnScreen('odd"id\\1')).toBe(true);
    expect(isPostOnScreen('odd')).toBe(false);
  });
});
