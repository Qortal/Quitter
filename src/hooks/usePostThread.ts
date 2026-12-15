import { createContext, useContext } from 'react';
import type { CarriedConversation } from '../utils/postConversation';

/**
 * The Torq Standard thread a post carries, when its author brought an
 * item's conversation in (docs/torq-standard-comments.md, section 13): the
 * post's replies are that thread. A card inside the post whose item has the
 * same subject leaves its own comment and like buttons out, because the
 * post's row shows them.
 */
export const PostThreadContext = createContext<string | null>(null);

/** The subject of the thread the surrounding post carries, if any. */
export function usePostThreadSubject(): string | null {
  return useContext(PostThreadContext);
}

/**
 * In the composer: which card's conversation the post will bring in (the
 * first card's, unless the writer picks another or leaves it out). A
 * card's comment pill turns into the switch for it. `shown` says a card with
 * that thread is in the post, until the returned function says it is gone.
 */
export interface ComposerConversationChoice {
  chosen: string | null;
  choose: (conversation: CarriedConversation | null) => void;
  shown: (
    subject: string,
    publisher?: string | null,
    /** A Q-Tube video card: the post carries its comments already. */
    carried?: boolean
  ) => () => void;
}

export const ComposerConversationContext =
  createContext<ComposerConversationChoice | null>(null);
