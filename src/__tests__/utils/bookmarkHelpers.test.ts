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
  isBookmarked,
  mergeBookmarkStores,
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

  it('fingerprints bookmarks by what they hold, not when they changed', () => {
    const local = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 10);
    const saved = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 99);
    expect(bookmarkStoreFingerprint(local)).toBe(
      bookmarkStoreFingerprint(saved)
    );
    expect(bookmarkStoreFingerprint(local)).not.toBe(
      EMPTY_BOOKMARK_FINGERPRINT
    );
    expect(
      bookmarkStoreFingerprint(
        createFolder(emptyBookmarkStore(), 'Later', 1, 'folder_later')
      )
    ).not.toBe(EMPTY_BOOKMARK_FINGERPRINT);
  });

  it('lays bookmarks saved during loading over the loaded ones', () => {
    const loaded = createFolder(
      addBookmark(
        addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1),
        'bob',
        'POST_2',
        2
      ),
      'Ideas',
      3,
      'folder_ideas'
    );
    const saved = moveBookmark(
      createFolder(
        addBookmark(emptyBookmarkStore(), 'bob', 'POST_2', 4),
        'Later',
        5,
        'folder_later'
      ),
      bookmarkId('bob', 'POST_2'),
      'folder_later'
    );

    const merged = mergeBookmarkStores(loaded, saved);

    expect(merged.bookmarks.map((bookmark) => bookmark.id)).toEqual([
      bookmarkId('bob', 'POST_2'),
      bookmarkId('bob', 'POST_1'),
    ]);
    expect(merged.bookmarks[0].folderId).toBe('folder_later');
    expect(merged.folders.map((folder) => folder.id)).toEqual([
      'folder_ideas',
      'folder_later',
    ]);
    expect(merged.updatedAt).toBe(Math.max(loaded.updatedAt, saved.updatedAt));
    // Nothing saved meanwhile: the loaded store as it is.
    expect(mergeBookmarkStores(loaded, emptyBookmarkStore())).toBe(loaded);
  });
});
