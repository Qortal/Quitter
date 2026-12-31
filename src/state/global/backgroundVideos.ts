import { atom } from 'jotai';
import type { BackgroundVideo } from '../../utils/backgroundVideos';

export const backgroundVideosAtom = atom<BackgroundVideo[]>([]);

/** Video opened from the right-panel stack. Playback stays paused until a click. */
export const openBackgroundVideoIdAtom = atom<string | null>(null);
