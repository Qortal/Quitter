import { useCallback, useEffect, useMemo } from 'react';
import { atom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useGlobal } from 'qapp-core';
import {
  bookmarksLoadedForAtom,
  bookmarksStoreAtom,
  isLoadingBookmarksAtom,
} from '../state/global/bookmarks';
import {
  addBookmark,
  bookmarkId,
  createFolder,
  deleteFolder,
  emptyBookmarkStore,
  isBookmarked,
  mergeBookmarkStores,
  moveBookmark,
  removeBookmark,
  renameFolder,
  type Bookmark,
  type BookmarkStore,
} from '../utils/bookmarkHelpers';
import {
  loadBookmarkStore,
  saveBookmarkStore,
} from '../utils/bookmarkStorageDB';
import { afterStartup } from '../utils/startupSettled';

/**
 * Loads the signed-in name's bookmarks from this device. Call it once, at
 * app level. Every post card used to, and until the first load ended each
 * card read the device's copy again. The backup brings in newer ones from
 * QDN (see useQdnBackupSync).
 */
export function useBookmarksLoader() {
  const { auth } = useGlobal();
  const jotai = useStore();
  const name = auth?.name;

  useEffect(() => {
    let cancelled = false;
    const keepEmpty = (current: BookmarkStore) =>
      current.bookmarks.length === 0 && current.folders.length === 0
        ? current
        : emptyBookmarkStore();

    const load = async () => {
      if (!name) {
        // The same empty object, so nothing showing bookmarks re-renders.
        jotai.set(bookmarksStoreAtom, keepEmpty);
        jotai.set(bookmarksLoadedForAtom, null);
        jotai.set(isLoadingBookmarksAtom, false);
        return;
      }

      const loadedFor = jotai.get(bookmarksLoadedForAtom);
      if (loadedFor === name) return;
      if (loadedFor !== null) {
        // Another name's bookmarks: not shown, nor saved under this one.
        jotai.set(bookmarksStoreAtom, keepEmpty);
        jotai.set(bookmarksLoadedForAtom, null);
      }

      jotai.set(isLoadingBookmarksAtom, true);
      const local = await loadBookmarkStore(name);
      if (cancelled) return;

      // A bookmark saved while these loaded is kept, on top of them.
      const changedMeanwhile = jotai.get(bookmarksLoadedForAtom) === name;
      const next = changedMeanwhile
        ? mergeBookmarkStores(local, jotai.get(bookmarksStoreAtom))
        : local;
      jotai.set(bookmarksStoreAtom, next);
      jotai.set(bookmarksLoadedForAtom, name);
      jotai.set(isLoadingBookmarksAtom, false);
      if (next !== local) {
        await saveBookmarkStore(name, next);
      }
    };

    // A signed-in name's bookmarks are read once the open's first page of
    // posts is in: a card only shows its bookmark in its menu.
    let cancelLoad: () => void = () => undefined;
    if (name) {
      if (jotai.get(bookmarksLoadedForAtom) !== name) {
        jotai.set(isLoadingBookmarksAtom, true);
      }
      cancelLoad = afterStartup(() => void load());
    } else {
      void load();
    }

    return () => {
      cancelled = true;
      cancelLoad();
    };
  }, [jotai, name]);
}

/** Shows a changed store at once, then keeps it on this device. */
function usePersistBookmarks() {
  const { auth } = useGlobal();
  const setStore = useSetAtom(bookmarksStoreAtom);
  const setLoadedFor = useSetAtom(bookmarksLoadedForAtom);
  return useCallback(
    async (next: BookmarkStore) => {
      setStore(next);
      if (auth?.name) {
        setLoadedFor(auth.name);
        await saveBookmarkStore(auth.name, next);
      }
    },
    [auth?.name, setLoadedFor, setStore]
  );
}

/** Every bookmark and folder, with the actions, for the Bookmarks page. */
export function useBookmarksList() {
  const store = useAtomValue(bookmarksStoreAtom);
  const isLoading = useAtomValue(isLoadingBookmarksAtom);
  const persist = usePersistBookmarks();

  const toggleBookmark = useCallback(
    async (postName: string, postIdentifier: string) => {
      const next = isBookmarked(store, postName, postIdentifier)
        ? removeBookmark(store, postName, postIdentifier)
        : addBookmark(store, postName, postIdentifier);
      await persist(next);
      return !isBookmarked(store, postName, postIdentifier);
    },
    [persist, store]
  );

  const addFolder = useCallback(
    async (name: string) => {
      const next = createFolder(store, name);
      if (next === store) return null;
      await persist(next);
      return next.folders[next.folders.length - 1] ?? null;
    },
    [persist, store]
  );

  const editFolder = useCallback(
    async (folderId: string, name: string) => {
      await persist(renameFolder(store, folderId, name));
    },
    [persist, store]
  );

  const removeFolder = useCallback(
    async (folderId: string) => {
      await persist(deleteFolder(store, folderId));
    },
    [persist, store]
  );

  const moveToFolder = useCallback(
    async (bookmarkKey: string, folderId: string | null) => {
      await persist(moveBookmark(store, bookmarkKey, folderId));
    },
    [persist, store]
  );

  return {
    store,
    isLoading,
    toggleBookmark,
    addFolder,
    editFolder,
    removeFolder,
    moveToFolder,
  };
}

const bookmarksByIdAtom = atom(
  (get) =>
    new Map(
      get(bookmarksStoreAtom).bookmarks.map((bookmark) => [
        bookmark.id,
        bookmark,
      ])
    )
);
const bookmarkFoldersAtom = selectAtom(
  bookmarksStoreAtom,
  (store) => store.folders
);
const sameBookmark = (a: Bookmark | null, b: Bookmark | null) =>
  a === b || (!!a && !!b && a.id === b.id && a.folderId === b.folderId);

/**
 * One post's bookmark, for its card. The card re-renders only when this
 * post's bookmark or the folder list changes, not for every bookmark.
 */
export function usePostBookmark(postName?: string, postIdentifier?: string) {
  const id =
    postName && postIdentifier ? bookmarkId(postName, postIdentifier) : '';
  const bookmarkAtom = useMemo(
    () =>
      selectAtom(
        bookmarksByIdAtom,
        (byId) => (id ? (byId.get(id) ?? null) : null),
        sameBookmark
      ),
    [id]
  );
  const bookmark = useAtomValue(bookmarkAtom);
  const folders = useAtomValue(bookmarkFoldersAtom);
  const jotai = useStore();
  const persist = usePersistBookmarks();

  // Read the store when clicked, so a card never acts on an old copy.
  const toggle = useCallback(async () => {
    if (!postName || !postIdentifier) return false;
    const current = jotai.get(bookmarksStoreAtom);
    const adding = !isBookmarked(current, postName, postIdentifier);
    await persist(
      adding
        ? addBookmark(current, postName, postIdentifier)
        : removeBookmark(current, postName, postIdentifier)
    );
    return adding;
  }, [jotai, persist, postIdentifier, postName]);

  const moveToFolder = useCallback(
    async (folderId: string | null) => {
      if (!id) return;
      await persist(moveBookmark(jotai.get(bookmarksStoreAtom), id, folderId));
    },
    [id, jotai, persist]
  );

  return {
    isBookmarked: bookmark !== null,
    folderId: bookmark?.folderId ?? null,
    folders,
    toggle,
    moveToFolder,
  };
}

export function useBookmarkKey(postName?: string, postIdentifier?: string) {
  if (!postName || !postIdentifier) return '';
  return bookmarkId(postName, postIdentifier);
}
