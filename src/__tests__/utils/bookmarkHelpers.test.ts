import { describe, it, expect } from 'vitest';
import {
  addBookmark,
  bookmarkId,
  bookmarkStoreFingerprint,
  bookmarksInFolder,
  createFolder,
  deleteFolder,
  EMPTY_BOOKMARK_FINGERPRINT,
  emptyBookmarkStore,
  hasUnsavedBookmarks,
  isBookmarked,
  unsavedBookmarkCount,
  unsavedBookmarksLabel,
  moveBookmark,
  removeBookmark,
  renameFolder,
  selectBookmarkStore,
} from '../../utils/bookmarkHelpers';

describe('bookmarkHelpers', () => {
  it('adds and removes a bookmark', () => {
    let store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    expect(isBookmarked(store, 'bob', 'POST_1')).toBe(true);
    expect(store.bookmarks[0].id).toBe(bookmarkId('bob', 'POST_1'));
    expect(store.bookmarks[0].folderId).toBeNull();

    store = addBookmark(store, 'bob', 'POST_1', 20);
    expect(store.bookmarks).toHaveLength(1);

    store = removeBookmark(store, 'bob', 'POST_1');
    expect(isBookmarked(store, 'bob', 'POST_1')).toBe(false);
  });

  it('creates uniquely named folders and moves bookmarks into them', () => {
    let store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    store = createFolder(store, 'Ideas', 11, 'folder_ideas');
    store = createFolder(store, 'ideas', 12, 'folder_dup');
    expect(store.folders).toHaveLength(1);

    store = moveBookmark(store, bookmarkId('bob', 'POST_1'), 'folder_ideas');
    expect(bookmarksInFolder(store, 'folder_ideas')).toHaveLength(1);
    expect(bookmarksInFolder(store, null)).toHaveLength(0);

    store = deleteFolder(store, 'folder_ideas');
    expect(store.folders).toHaveLength(0);
    expect(store.bookmarks[0].folderId).toBeNull();
  });

  it('stamps updatedAt and keeps the newer store', () => {
    let store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    expect(store.updatedAt).toBeGreaterThan(0);

    const older = { ...store, updatedAt: 1 };
    const newer = { ...store, updatedAt: 9 };
    expect(selectBookmarkStore(older, newer)).toBe(newer);
    expect(selectBookmarkStore(newer, older)).toBe(newer);
  });

  it('renames a folder and ignores empty names', () => {
    let store = createFolder(emptyBookmarkStore(), 'Work', 1, 'folder_work');
    store = renameFolder(store, 'folder_work', '  Later  ');
    expect(store.folders[0].name).toBe('Later');
    store = renameFolder(store, 'folder_work', '   ');
    expect(store.folders[0].name).toBe('Later');
  });

  it('treats local edits as unsaved until they match the QDN snapshot', () => {
    const local = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    expect(hasUnsavedBookmarks(local, null)).toBe(true);
    expect(hasUnsavedBookmarks(emptyBookmarkStore(), null)).toBe(false);
    expect(hasUnsavedBookmarks(local, EMPTY_BOOKMARK_FINGERPRINT)).toBe(true);

    const saved = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    expect(hasUnsavedBookmarks(local, bookmarkStoreFingerprint(saved))).toBe(
      false
    );
    expect(unsavedBookmarkCount(local, null)).toBe(1);
    expect(unsavedBookmarksLabel(local, null)).toBe('Unsaved (1)');
    expect(
      unsavedBookmarksLabel(
        addBookmark(local, 'carol', 'POST_2', 11),
        emptyBookmarkStore()
      )
    ).toBe('Unsaved (2)');
    expect(
      unsavedBookmarksLabel(
        createFolder(emptyBookmarkStore(), 'Later', 1, 'folder_later'),
        emptyBookmarkStore()
      )
    ).toBe('Unsaved');
  });
});
