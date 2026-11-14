import { describe, expect, it } from 'vitest';
import {
  arrangeComposerBlocks,
  arrangePostBlocks,
  composerBlocksFromLayout,
  moveComposerBlock,
  postLayoutFromComposer,
  rememberComposerBlocks,
} from '../../utils/postBlocks';

const A = 'qortal://APP/Q-Mail';
const B = 'qortal://APP/Q-Tube/channel/Dane/videos';
const C = 'qortal://use-group/action-join/groupid-5';

describe('the composer’s order', () => {
  it('starts in the order a post without a layout has', () => {
    expect(
      arrangeComposerBlocks([], [A, B], ['video', 'photos', 'quote', 'poll'])
    ).toEqual([`card:${A}`, `card:${B}`, 'quote', 'poll', 'photos', 'video']);
  });

  it('keeps the author’s order and puts anything new at the end', () => {
    expect(
      arrangeComposerBlocks(['photos', `card:${A}`], [A], ['photos', 'audio'])
    ).toEqual(['photos', `card:${A}`, 'audio']);
  });

  it('leaves out what has gone', () => {
    expect(
      arrangeComposerBlocks(['poll', `card:${A}`, 'photos'], [], ['photos'])
    ).toEqual(['photos']);
  });

  it('puts a new card after the card before it in the text', () => {
    expect(
      arrangeComposerBlocks(
        [`card:${A}`, 'photos', `card:${B}`],
        [A, C, B],
        ['photos']
      )
    ).toEqual([`card:${A}`, `card:${C}`, 'photos', `card:${B}`]);
  });

  it('puts a new first card before the others', () => {
    expect(
      arrangeComposerBlocks(['photos', `card:${A}`], [C, A], ['photos'])
    ).toEqual(['photos', `card:${C}`, `card:${A}`]);
  });

  it('lets the text decide which card is where among the cards', () => {
    expect(
      arrangeComposerBlocks(
        [`card:${A}`, 'photos', `card:${B}`],
        [B, A],
        ['photos']
      )
    ).toEqual([`card:${B}`, 'photos', `card:${A}`]);
  });

  it('remembers where new blocks land, and keeps the places of gone ones', () => {
    expect(
      rememberComposerBlocks(['quote', 'photos'], ['photos', 'audio'])
    ).toEqual(['quote', 'photos', 'audio']);
    expect(
      rememberComposerBlocks(['photos', 'audio'], ['card:x', 'photos', 'audio'])
    ).toEqual(['card:x', 'photos', 'audio']);
    const same = ['photos', 'audio'];
    expect(rememberComposerBlocks(same, ['audio'])).toBe(same);
  });

  it('moves a block, and says the cards’ new order', () => {
    expect(
      moveComposerBlock([`card:${A}`, 'photos', `card:${B}`], 0, 2)
    ).toEqual({
      blocks: ['photos', `card:${B}`, `card:${A}`],
      cards: [B, A],
    });
    expect(moveComposerBlock(['photos', `card:${A}`], 1, 0).cards).toEqual([A]);
  });

  it('reads a saved layout with each card in the text’s order', () => {
    expect(
      composerBlocksFromLayout(
        ['photos', 'card', 'audio', 'card', 'card'],
        [A, B]
      )
    ).toEqual(['photos', `card:${A}`, 'audio', `card:${B}`]);
    expect(composerBlocksFromLayout(undefined, [A])).toEqual([]);
    expect(composerBlocksFromLayout(['nonsense', 'poll'], [])).toEqual([
      'poll',
    ]);
  });
});

describe('the layout saved in a post', () => {
  it('names each card `card`, in place', () => {
    expect(
      postLayoutFromComposer([`card:${A}`, 'photos', `card:${B}`, 'audio'])
    ).toEqual(['card', 'photos', 'card', 'audio']);
  });

  it('is left out with nothing to put in order', () => {
    expect(postLayoutFromComposer(['photos'])).toBeUndefined();
    expect(postLayoutFromComposer([])).toBeUndefined();
  });

  it('puts a Q-MEME picture with the photos', () => {
    expect(
      postLayoutFromComposer(['gifs', `card:${A}`], { gifs: ['photos'] })
    ).toEqual(['photos', 'card']);
    expect(
      postLayoutFromComposer(['gifs', 'photos', `card:${A}`], { gifs: [] })
    ).toEqual(['photos', 'card']);
  });
});

describe('a post’s order', () => {
  it('without a layout, is the order Torq always used', () => {
    expect(arrangePostBlocks(undefined, 2)).toEqual([
      { kind: 'card', index: 0 },
      { kind: 'card', index: 1 },
      { kind: 'quote' },
      { kind: 'gifs' },
      { kind: 'audio' },
      { kind: 'files' },
      { kind: 'poll' },
      { kind: 'photos' },
      { kind: 'video' },
    ]);
  });

  it('follows the layout', () => {
    expect(
      arrangePostBlocks(['video', 'card', 'photos', 'card'], 2).slice(0, 4)
    ).toEqual([
      { kind: 'video' },
      { kind: 'card', index: 0 },
      { kind: 'photos' },
      { kind: 'card', index: 1 },
    ]);
  });

  it('puts what the layout leaves out where it goes without one', () => {
    const order = arrangePostBlocks(['photos', 'card'], 2).map((block) =>
      block.kind === 'card' ? `card${block.index}` : block.kind
    );
    // The second card follows the first; the rest follow what they follow
    // in the usual order.
    expect(order).toEqual([
      'photos',
      'video',
      'card0',
      'card1',
      'quote',
      'gifs',
      'audio',
      'files',
      'poll',
    ]);
  });

  it('skips what it cannot place', () => {
    expect(
      arrangePostBlocks(['card', 'card', 'nonsense', 'photos', 'photos'], 1)
        .map((block) => block.kind)
        .slice(0, 2)
    ).toEqual(['card', 'quote']);
  });
});
