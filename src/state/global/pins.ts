import { atom } from 'jotai';
import type { PinnedPostRef } from '../../utils/pinQdn';

export type { PinnedPostRef };

export interface UserPinEntry {
  pin: PinnedPostRef | null;
  fetched: boolean;
}

export const pinnedPostsByUserAtom = atom<Record<string, UserPinEntry>>({});
