import localforage from 'localforage';
import {
  emptyBookmarkStore,
  normalizeBookmarkStore,
  type BookmarkStore,
} from './bookmarkHelpers';

const bookmarksDB = localforage.createInstance({
  name: 'Quitter-App',
  storeName: 'bookmarks',
  description: 'Stores bookmarked posts and folders for each account',
});

export function getBookmarkStorageKey(userName: string): string {
  return `bookmarks_${userName}`;
}

export async function loadBookmarkStore(
  userName: string
): Promise<BookmarkStore> {
  try {
    const key = getBookmarkStorageKey(userName);
    const data = await bookmarksDB.getItem<unknown>(key);
    return normalizeBookmarkStore(data) || emptyBookmarkStore();
  } catch (error) {
    console.error('Error loading bookmarks from IndexedDB:', error);
    return emptyBookmarkStore();
  }
}

export async function saveBookmarkStore(
  userName: string,
  store: BookmarkStore
): Promise<void> {
  try {
    const key = getBookmarkStorageKey(userName);
    await bookmarksDB.setItem(key, store);
  } catch (error) {
    console.error('Error saving bookmarks to IndexedDB:', error);
    throw error;
  }
}

export async function clearBookmarkStore(userName: string): Promise<void> {
  try {
    const key = getBookmarkStorageKey(userName);
    await bookmarksDB.removeItem(key);
  } catch (error) {
    console.error('Error clearing bookmarks:', error);
    throw error;
  }
}
