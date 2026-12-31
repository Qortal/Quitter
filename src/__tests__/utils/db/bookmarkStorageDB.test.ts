import { describe, it, expect, vi, beforeEach } from 'vitest';
import localforage from 'localforage';
import {
  clearBookmarkStore,
  getBookmarkStorageKey,
  loadBookmarkStore,
  saveBookmarkStore,
} from '../../../utils/bookmarkStorageDB';
import { addBookmark, emptyBookmarkStore } from '../../../utils/bookmarkHelpers';

const makeStore = () => {
  const store: Record<string, unknown> = {};
  vi.mocked(localforage.getItem).mockImplementation(async (key: string) => store[key] ?? null);
  vi.mocked(localforage.setItem).mockImplementation(async (key: string, value: unknown) => {
    store[key] = value;
    return value;
  });
  vi.mocked(localforage.removeItem).mockImplementation(async (key: string) => {
    delete store[key];
  });
};

describe('bookmarkStorageDB', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    makeStore();
  });

  it('uses a per-account storage key', () => {
    expect(getBookmarkStorageKey('alice')).toBe('bookmarks_alice');
  });

  it('returns an empty store when nothing is saved', async () => {
    await expect(loadBookmarkStore('alice')).resolves.toEqual(emptyBookmarkStore());
  });

  it('round-trips a bookmark store', async () => {
    const store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1);
    await saveBookmarkStore('alice', store);
    await expect(loadBookmarkStore('alice')).resolves.toEqual(store);
  });

  it('normalizes a legacy store that has no updatedAt', async () => {
    const legacy = {
      folders: [],
      bookmarks: [
        {
          id: 'bob::POST_1',
          postName: 'bob',
          postIdentifier: 'POST_1',
          folderId: null,
          createdAt: 1,
        },
      ],
    };
    await localforage.setItem('bookmarks_alice', legacy);
    await expect(loadBookmarkStore('alice')).resolves.toEqual({
      ...legacy,
      updatedAt: 0,
    });
  });

  it('clears saved bookmarks', async () => {
    await saveBookmarkStore('alice', addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1));
    await clearBookmarkStore('alice');
    await expect(loadBookmarkStore('alice')).resolves.toEqual(emptyBookmarkStore());
  });
});
