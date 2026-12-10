import { atom } from 'jotai';

/** Where qortal://APP/Torq/standard opens Torq: the guide, over Home. */
export const TORQ_STANDARD_PATH = '/standard';

/**
 * The Torq Standard guide is open. TorqStandardHost shows it over any page:
 * from Settings, from a card in a post, or from its link.
 */
export const torqStandardOpenAtom = atom(false);
