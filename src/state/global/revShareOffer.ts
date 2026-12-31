import { atom } from 'jotai';
import type { RevPostItem } from '../../utils/revPost';

/**
 * Revs you have just posted, offered to the feed as a Rev post. `posters`
 * are object URLs of the posters the editor published, in the same order;
 * the offer frees them when it goes.
 */
export interface RevShareOfferRequest {
  items: RevPostItem[];
  posters: string[];
}

export const revShareOfferAtom = atom<RevShareOfferRequest | null>(null);
