export interface BookmarkFolder {
  id: string;
  name: string;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  postIdentifier: string;
  postName: string;
  folderId: string | null;
  createdAt: number;
}

export interface BookmarkStore {
  folders: BookmarkFolder[];
  bookmarks: Bookmark[];
  updatedAt: number;
}

export const emptyBookmarkStore = (): BookmarkStore => ({
  folders: [],
  bookmarks: [],
  updatedAt: 0,
});

export function bookmarkStoreFingerprint(store: BookmarkStore): string {
  return JSON.stringify({
    folders: store.folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
    })),
    bookmarks: store.bookmarks.map((bookmark) => ({
      id: bookmark.id,
      folderId: bookmark.folderId,
    })),
  });
}

export const EMPTY_BOOKMARK_FINGERPRINT = bookmarkStoreFingerprint(
  emptyBookmarkStore()
);

export function hasUnsavedBookmarks(
  store: BookmarkStore,
  qdnFingerprint: string | null
): boolean {
  const current = bookmarkStoreFingerprint(store);
  if (qdnFingerprint === null) {
    return current !== EMPTY_BOOKMARK_FINGERPRINT;
  }
  return current !== qdnFingerprint;
}

export function unsavedBookmarkCount(
  store: BookmarkStore,
  qdnStore: BookmarkStore | null
): number {
  const remote = qdnStore ?? emptyBookmarkStore();
  const remoteById = new Map(
    remote.bookmarks.map((bookmark) => [bookmark.id, bookmark])
  );
  const localIds = new Set(store.bookmarks.map((bookmark) => bookmark.id));
  let count = 0;

  for (const bookmark of store.bookmarks) {
    const previous = remoteById.get(bookmark.id);
    if (!previous || previous.folderId !== bookmark.folderId) {
      count += 1;
    }
  }

  for (const bookmark of remote.bookmarks) {
    if (!localIds.has(bookmark.id)) {
      count += 1;
    }
  }

  return count;
}

export function unsavedBookmarksLabel(
  store: BookmarkStore,
  qdnStore: BookmarkStore | null
): string {
  const count = unsavedBookmarkCount(store, qdnStore);
  return count > 0 ? `Unsaved (${count})` : 'Unsaved';
}

export function bookmarkId(postName: string, postIdentifier: string): string {
  return `${postName}::${postIdentifier}`;
}

function stampStore(
  store: BookmarkStore,
  patch: Partial<BookmarkStore>,
  updatedAt = Date.now()
): BookmarkStore {
  return {
    ...store,
    ...patch,
    updatedAt,
  };
}

function readFolder(value: unknown): BookmarkFolder | null {
  if (!value || typeof value !== 'object') return null;
  const folder = value as Record<string, unknown>;
  if (typeof folder.id !== 'string' || !folder.id) return null;
  if (typeof folder.name !== 'string' || !folder.name.trim()) return null;

  return {
    id: folder.id,
    name: folder.name.trim(),
    createdAt: typeof folder.createdAt === 'number' ? folder.createdAt : 0,
  };
}

function readBookmark(value: unknown): Bookmark | null {
  if (!value || typeof value !== 'object') return null;
  const bookmark = value as Record<string, unknown>;
  if (typeof bookmark.postName !== 'string' || !bookmark.postName) return null;
  if (typeof bookmark.postIdentifier !== 'string' || !bookmark.postIdentifier) {
    return null;
  }

  const id =
    typeof bookmark.id === 'string' && bookmark.id
      ? bookmark.id
      : bookmarkId(bookmark.postName, bookmark.postIdentifier);

  return {
    id,
    postName: bookmark.postName,
    postIdentifier: bookmark.postIdentifier,
    folderId: typeof bookmark.folderId === 'string' ? bookmark.folderId : null,
    createdAt: typeof bookmark.createdAt === 'number' ? bookmark.createdAt : 0,
  };
}

export function normalizeBookmarkStore(value: unknown): BookmarkStore | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.folders) || !Array.isArray(record.bookmarks)) {
    return null;
  }

  const folders = record.folders
    .map(readFolder)
    .filter((folder): folder is BookmarkFolder => folder !== null);
  const folderIds = new Set(folders.map((folder) => folder.id));
  const bookmarks = record.bookmarks
    .map(readBookmark)
    .filter((bookmark): bookmark is Bookmark => bookmark !== null)
    .map((bookmark) =>
      bookmark.folderId && !folderIds.has(bookmark.folderId)
        ? { ...bookmark, folderId: null }
        : bookmark
    );

  return {
    folders,
    bookmarks,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
  };
}

export function selectBookmarkStore(
  local: BookmarkStore,
  remote: BookmarkStore | null
): BookmarkStore {
  if (!remote) return local;
  if (remote.updatedAt > local.updatedAt) return remote;
  if (local.updatedAt > remote.updatedAt) return local;

  const localScore = local.bookmarks.length + local.folders.length;
  const remoteScore = remote.bookmarks.length + remote.folders.length;
  return remoteScore > localScore ? remote : local;
}

export function isBookmarked(
  store: BookmarkStore,
  postName: string,
  postIdentifier: string
): boolean {
  const id = bookmarkId(postName, postIdentifier);
  return store.bookmarks.some((bookmark) => bookmark.id === id);
}

export function addBookmark(
  store: BookmarkStore,
  postName: string,
  postIdentifier: string,
  createdAt = Date.now()
): BookmarkStore {
  if (!postName || !postIdentifier) return store;
  const id = bookmarkId(postName, postIdentifier);
  if (store.bookmarks.some((bookmark) => bookmark.id === id)) {
    return store;
  }

  return stampStore(store, {
    bookmarks: [
      {
        id,
        postName,
        postIdentifier,
        folderId: null,
        createdAt,
      },
      ...store.bookmarks,
    ],
  });
}

export function removeBookmark(
  store: BookmarkStore,
  postName: string,
  postIdentifier: string
): BookmarkStore {
  const id = bookmarkId(postName, postIdentifier);
  if (!store.bookmarks.some((bookmark) => bookmark.id === id)) {
    return store;
  }

  return stampStore(store, {
    bookmarks: store.bookmarks.filter((bookmark) => bookmark.id !== id),
  });
}

export function createFolder(
  store: BookmarkStore,
  name: string,
  createdAt = Date.now(),
  id = `folder_${createdAt}`
): BookmarkStore {
  const trimmed = name.trim();
  if (!trimmed) return store;

  const exists = store.folders.some(
    (folder) => folder.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (exists) return store;

  return stampStore(store, {
    folders: [...store.folders, { id, name: trimmed, createdAt }],
  });
}

export function renameFolder(
  store: BookmarkStore,
  folderId: string,
  name: string
): BookmarkStore {
  const trimmed = name.trim();
  if (!trimmed) return store;

  const clash = store.folders.some(
    (folder) =>
      folder.id !== folderId &&
      folder.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (clash) return store;

  return stampStore(store, {
    folders: store.folders.map((folder) =>
      folder.id === folderId ? { ...folder, name: trimmed } : folder
    ),
  });
}

export function deleteFolder(
  store: BookmarkStore,
  folderId: string
): BookmarkStore {
  if (!store.folders.some((folder) => folder.id === folderId)) {
    return store;
  }

  return stampStore(store, {
    folders: store.folders.filter((folder) => folder.id !== folderId),
    bookmarks: store.bookmarks.map((bookmark) =>
      bookmark.folderId === folderId
        ? { ...bookmark, folderId: null }
        : bookmark
    ),
  });
}

export function moveBookmark(
  store: BookmarkStore,
  bookmarkKey: string,
  folderId: string | null
): BookmarkStore {
  if (
    folderId !== null &&
    !store.folders.some((folder) => folder.id === folderId)
  ) {
    return store;
  }

  const target = store.bookmarks.find((bookmark) => bookmark.id === bookmarkKey);
  if (!target || target.folderId === folderId) {
    return store;
  }

  return stampStore(store, {
    bookmarks: store.bookmarks.map((bookmark) =>
      bookmark.id === bookmarkKey ? { ...bookmark, folderId } : bookmark
    ),
  });
}

export function bookmarksInFolder(
  store: BookmarkStore,
  folderId: string | null | 'all'
): Bookmark[] {
  if (folderId === 'all') return store.bookmarks;
  return store.bookmarks.filter((bookmark) => bookmark.folderId === folderId);
}

/** Folder colours, picked by folder id so a folder keeps its colour. */
export const BOOKMARK_FOLDER_ACCENTS = [
  '#5B8DEF',
  '#8B5CF6',
  '#14B8A6',
  '#F59E0B',
  '#EC4899',
  '#22C55E',
  '#EF6C4A',
  '#0EA5E9',
] as const;

export const UNFILED_FOLDER_ACCENT = '#94A3B8';

export function bookmarkFolderAccent(folderId: string): string {
  let hash = 0;
  for (let index = 0; index < folderId.length; index += 1) {
    hash = (hash * 31 + folderId.charCodeAt(index)) | 0;
  }
  return BOOKMARK_FOLDER_ACCENTS[
    Math.abs(hash) % BOOKMARK_FOLDER_ACCENTS.length
  ];
}
