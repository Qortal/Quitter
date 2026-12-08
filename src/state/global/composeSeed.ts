import { atom } from 'jotai';
import type { MediaAttachment } from '../../utils/postQdn';
import type { TorqPostLink } from '../../utils/quitterCompat';
import type { RevPostItem } from '../../utils/revPost';

/**
 * Starts a new post with something already attached, such as a photo the
 * reader long-pressed and chose to post, someone else's Rev shared to the
 * feed (as the link its card shows), your own Revs as a Rev post, or a post
 * quoted from Repost's Quote. The app opens the composer with it.
 */
export const composeSeedAtom = atom<{
  media?: MediaAttachment[];
  cards?: string[];
  quote?: TorqPostLink;
  revs?: RevPostItem[];
} | null>(null);
