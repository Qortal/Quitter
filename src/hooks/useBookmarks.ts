import { useCallback, useEffect, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  bookmarksLoadedForAtom,
  bookmarksQdnFingerprintAtom,
  bookmarksQdnStoreAtom,
  bookmarksStoreAtom,
  isLoadingBookmarksAtom,
} from '../state/global/bookmarks';
import {
  addBookmark,
  bookmarkId,
  bookmarkStoreFingerprint,
  createFolder,
  deleteFolder,
  EMPTY_BOOKMARK_FINGERPRINT,
  emptyBookmarkStore,
  hasUnsavedBookmarks,
  isBookmarked,
  moveBookmark,
  removeBookmark,
  renameFolder,
  selectBookmarkStore,
  unsavedBookmarkCount,
  unsavedBookmarksLabel,
  type BookmarkStore,
} from '../utils/bookmarkHelpers';
import {
  loadBookmarkStore,
  saveBookmarkStore,
} from '../utils/bookmarkStorageDB';
import {
  fetchBookmarksFromQdn,
  publishBookmarksToQdn,
} from '../utils/bookmarkQdn';

export function useBookmarksList() {
  const { auth, identifierOperations } = useGlobal();
  const [store, setStore] = useAtom(bookmarksStoreAtom);
  const [loadedFor, setLoadedFor] = useAtom(bookmarksLoadedForAtom);
  const [isLoading, setIsLoading] = useAtom(isLoadingBookmarksAtom);
  const [qdnFingerprint, setQdnFingerprint] = useAtom(
    bookmarksQdnFingerprintAtom
  );
  const [qdnStore, setQdnStore] = useAtom(bookmarksQdnStoreAtom);
  const [isSavingToQdn, setIsSavingToQdn] = useState(false);
  const [isFetchingFromQdn, setIsFetchingFromQdn] = useState(false);
  const loadedForRef = useRef(loadedFor);
  loadedForRef.current = loadedFor;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!auth?.name) {
        // Every post card runs this. A fresh empty object each time would
        // re-render every card for each card that mounts.
        setStore((current) =>
          current.bookmarks.length === 0 && current.folders.length === 0
            ? current
            : emptyBookmarkStore()
        );
        setLoadedFor(null);
        setQdnFingerprint(null);
        setQdnStore(null);
        setIsLoading(false);
        return;
      }

      if (loadedFor === auth.name) return;

      setIsLoading(true);
      const local = await loadBookmarkStore(auth.name);
      if (cancelled) return;

      let remote = null;
      if (identifierOperations) {
        try {
          remote = await fetchBookmarksFromQdn(auth.name, identifierOperations);
        } catch (error) {
          console.error('Error fetching bookmarks from QDN:', error);
        }
      }
      if (cancelled) return;
      if (loadedForRef.current === auth.name) {
        setIsLoading(false);
        return;
      }

      const next = selectBookmarkStore(local, remote);
      setStore(next);
      setQdnStore(remote ?? emptyBookmarkStore());
      setQdnFingerprint(
        remote
          ? bookmarkStoreFingerprint(remote)
          : EMPTY_BOOKMARK_FINGERPRINT
      );
      setLoadedFor(auth.name);
      loadedForRef.current = auth.name;
      setIsLoading(false);
      if (next !== local) {
        await saveBookmarkStore(auth.name, next);
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [
    auth?.name,
    identifierOperations,
    loadedFor,
    setLoadedFor,
    setIsLoading,
    setQdnFingerprint,
    setQdnStore,
    setStore,
  ]);

  const persist = useCallback(
    async (next: BookmarkStore) => {
      setStore(next);
      if (auth?.name) {
        loadedForRef.current = auth.name;
        setLoadedFor(auth.name);
        await saveBookmarkStore(auth.name, next);
      }
    },
    [auth?.name, setLoadedFor, setStore]
  );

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

  const saveToQdn = useCallback(async () => {
    if (!auth?.name || !identifierOperations) {
      throw new Error('A Qortal name is required to save bookmarks');
    }

    setIsSavingToQdn(true);
    try {
      const stamped: BookmarkStore = {
        ...store,
        updatedAt: Date.now(),
      };
      await persist(stamped);
      await publishBookmarksToQdn(auth.name, stamped, identifierOperations);
      setQdnStore(stamped);
      setQdnFingerprint(bookmarkStoreFingerprint(stamped));
    } finally {
      setIsSavingToQdn(false);
    }
  }, [
    auth?.name,
    identifierOperations,
    persist,
    setQdnFingerprint,
    setQdnStore,
    store,
  ]);

  const fetchFromQdn = useCallback(async () => {
    if (!auth?.name || !identifierOperations) {
      throw new Error('A Qortal name is required to fetch bookmarks');
    }

    setIsFetchingFromQdn(true);
    try {
      const remote = await fetchBookmarksFromQdn(
        auth.name,
        identifierOperations
      );
      if (!remote) return null;
      await persist(remote);
      setQdnStore(remote);
      setQdnFingerprint(bookmarkStoreFingerprint(remote));
      return remote;
    } finally {
      setIsFetchingFromQdn(false);
    }
  }, [
    auth?.name,
    identifierOperations,
    persist,
    setQdnFingerprint,
    setQdnStore,
  ]);

  return {
    store,
    isLoading,
    isSavingToQdn,
    isFetchingFromQdn,
    hasUnsaved: hasUnsavedBookmarks(store, qdnFingerprint),
    unsavedCount: unsavedBookmarkCount(store, qdnStore),
    unsavedLabel: unsavedBookmarksLabel(store, qdnStore),
    toggleBookmark,
    addFolder,
    editFolder,
    removeFolder,
    moveToFolder,
    saveToQdn,
    fetchFromQdn,
  };
}

export function useIsBookmarked(postName?: string, postIdentifier?: string) {
  const store = useAtomValue(bookmarksStoreAtom);
  if (!postName || !postIdentifier) return false;
  return isBookmarked(store, postName, postIdentifier);
}

export function useBookmarkKey(postName?: string, postIdentifier?: string) {
  if (!postName || !postIdentifier) return '';
  return bookmarkId(postName, postIdentifier);
}
