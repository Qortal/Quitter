import { atom } from 'jotai';
import {
  emptyBookmarkStore,
  type BookmarkStore,
} from '../../utils/bookmarkHelpers';

export const bookmarksStoreAtom = atom<BookmarkStore>(emptyBookmarkStore());
export const bookmarksLoadedForAtom = atom<string | null>(null);
export const isLoadingBookmarksAtom = atom<boolean>(false);
export const bookmarksQdnFingerprintAtom = atom<string | null>(null);
export const bookmarksQdnStoreAtom = atom<BookmarkStore | null>(null);
