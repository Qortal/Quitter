import { atom } from 'jotai';
import type { MediaAttachment } from '../../utils/postQdn';

/**
 * Starts a new post with something already attached, such as a photo the
 * reader long-pressed and chose to post, or a Rev shared to the feed (as
 * the link its card shows). The app opens the composer with it.
 */
export const composeSeedAtom = atom<{
  media?: MediaAttachment[];
  cards?: string[];
} | null>(null);
