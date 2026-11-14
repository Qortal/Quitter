import { moveItem } from './mediaOrder';

/**
 * What sits under a post's text, besides its link cards. Torq saves the
 * author's order of these and the cards in the post as `layout`, a list of
 * these names with `card` for each card. Cards keep the order of their links
 * in the text, so `card` means "the next card". A post without a layout
 * (older ones, and Quitter's) shows the order Torq always used.
 */
export type PostBlockKind =
  | 'quote'
  | 'gifs'
  | 'audio'
  | 'files'
  | 'poll'
  | 'photos'
  | 'video';

/** The blocks after the cards, in the order a post without a layout has. */
export const POST_BLOCK_KINDS: readonly PostBlockKind[] = [
  'quote',
  'gifs',
  'audio',
  'files',
  'poll',
  'photos',
  'video',
];

const CARD = 'card';
const CARD_PREFIX = 'card:';

export function isPostBlockKind(token: unknown): token is PostBlockKind {
  return (
    typeof token === 'string' &&
    (POST_BLOCK_KINDS as readonly string[]).includes(token)
  );
}

/** A card in the composer's order, known by its link. */
export function cardBlock(url: string): string {
  return `${CARD_PREFIX}${url}`;
}

/** The link of a card in the composer's order, or null for any other block. */
export function cardOfBlock(block: string): string | null {
  return block.startsWith(CARD_PREFIX) ? block.slice(CARD_PREFIX.length) : null;
}

/**
 * A saved layout as the composer keeps it: each `card` becomes the card at
 * that place in the text, and anything it doesn't know is left out.
 */
export function composerBlocksFromLayout(
  layout: unknown,
  cards: readonly string[]
): string[] {
  if (!Array.isArray(layout)) return [];
  const result: string[] = [];
  let nextCard = 0;
  for (const token of layout) {
    if (token === CARD) {
      if (nextCard < cards.length) result.push(cardBlock(cards[nextCard++]));
    } else if (isPostBlockKind(token) && !result.includes(token)) {
      result.push(token);
    }
  }
  return result;
}

/**
 * The composer's blocks in the order to show them. `order` is the author's
 * order so far, and may name blocks that are gone. Cards keep the order of
 * the text between themselves: a card typed or pasted in goes after the card
 * before it in the text. Any other new block goes at the end.
 */
export function arrangeComposerBlocks(
  order: readonly string[],
  cards: readonly string[],
  kinds: readonly PostBlockKind[]
): string[] {
  const present = new Set(kinds);
  const placedCards = new Set<string>();
  const arranged: string[] = [];
  for (const token of order) {
    const url = cardOfBlock(token);
    if (url !== null) {
      if (cards.includes(url) && !placedCards.has(url)) {
        arranged.push(token);
        placedCards.add(url);
      }
    } else if (
      isPostBlockKind(token) &&
      present.has(token) &&
      !arranged.includes(token)
    ) {
      arranged.push(token);
    }
  }

  cards.forEach((url, index) => {
    if (placedCards.has(url)) return;
    const before = cards
      .slice(0, index)
      .reverse()
      .find((other) => placedCards.has(other));
    const after = cards
      .slice(index + 1)
      .find((other) => placedCards.has(other));
    const at = before
      ? arranged.indexOf(cardBlock(before)) + 1
      : after
        ? arranged.indexOf(cardBlock(after))
        : arranged.length;
    arranged.splice(at, 0, cardBlock(url));
    placedCards.add(url);
  });

  // The text has the last word on which card is where among the cards.
  let nextCard = 0;
  for (let index = 0; index < arranged.length; index += 1) {
    if (cardOfBlock(arranged[index]) !== null) {
      arranged[index] = cardBlock(cards[nextCard++]);
    }
  }

  for (const kind of POST_BLOCK_KINDS) {
    if (present.has(kind) && !arranged.includes(kind)) arranged.push(kind);
  }
  return arranged;
}

/**
 * The author's order with what has just come into the composer added, each
 * new block after the one it follows. Blocks that went keep their place, so a
 * quoted post that loads after the composer opens lands where it was saved.
 */
export function rememberComposerBlocks(
  order: readonly string[],
  arranged: readonly string[]
): readonly string[] {
  const added = arranged.filter((block) => !order.includes(block));
  if (!added.length) return order;
  const next = [...order];
  arranged.forEach((block, index) => {
    if (!added.includes(block)) return;
    const previous = arranged[index - 1];
    next.splice(previous ? next.indexOf(previous) + 1 : 0, 0, block);
  });
  return next;
}

/**
 * The blocks with one moved from `from` to `to`, and the cards' links in
 * their new order, for the text to follow.
 */
export function moveComposerBlock(
  arranged: readonly string[],
  from: number,
  to: number
): { blocks: string[]; cards: string[] } {
  const blocks = moveItem([...arranged], from, to);
  const cards = blocks
    .map((block) => cardOfBlock(block))
    .filter((url): url is string => url !== null);
  return { blocks, cards };
}

/**
 * The layout to save in the post, or undefined when there is nothing to put
 * in order. `gifs` names what the composer's GIF tiles become in the post: a
 * Q-MEME picture among them shows with the photos there.
 */
export function postLayoutFromComposer(
  arranged: readonly string[],
  { gifs = ['gifs'] }: { gifs?: readonly string[] } = {}
): string[] | undefined {
  const layout: string[] = [];
  for (const block of arranged) {
    const tokens =
      cardOfBlock(block) !== null ? [CARD] : block === 'gifs' ? gifs : [block];
    for (const token of tokens) {
      if (token === CARD || !layout.includes(token)) layout.push(token);
    }
  }
  return layout.length > 1 ? layout : undefined;
}

export type PostBlock =
  | { kind: 'card'; index: number }
  | { kind: PostBlockKind };

/**
 * A post's blocks in the order to show them: the saved layout's, with
 * anything it leaves out (a card it didn't count, or every block of a post
 * without a layout) where a post without one has it.
 */
export function arrangePostBlocks(
  layout: unknown,
  cardCount: number
): PostBlock[] {
  const defaults = [
    ...Array.from({ length: cardCount }, (_, index) => `${CARD}#${index}`),
    ...POST_BLOCK_KINDS,
  ];
  const placed: string[] = [];
  if (Array.isArray(layout)) {
    let nextCard = 0;
    for (const token of layout) {
      if (token === CARD) {
        if (nextCard < cardCount) placed.push(`${CARD}#${nextCard++}`);
      } else if (isPostBlockKind(token) && !placed.includes(token)) {
        placed.push(token);
      }
    }
  }

  let cursor = 0;
  for (const block of defaults) {
    const at = placed.indexOf(block);
    if (at >= 0) {
      cursor = at + 1;
    } else {
      placed.splice(cursor, 0, block);
      cursor += 1;
    }
  }

  return placed.map((block) =>
    block.startsWith(`${CARD}#`)
      ? { kind: 'card', index: Number(block.slice(CARD.length + 1)) }
      : { kind: block as PostBlockKind }
  );
}
