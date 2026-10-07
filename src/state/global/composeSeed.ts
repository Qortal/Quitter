import { atom } from 'jotai';
import type { MediaAttachment } from '../../utils/postQdn';

/**
 * Starts a new post with something already attached, such as a photo the
 * reader long-pressed and chose to post. The app opens the composer with it.
 */
export const composeSeedAtom = atom<{ media: MediaAttachment[] } | null>(null);
