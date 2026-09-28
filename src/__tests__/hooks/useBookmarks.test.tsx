import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
}));

vi.mock('../../utils/bookmarkStorageDB', () => ({
  loadBookmarkStore: vi.fn(),
  saveBookmarkStore: vi.fn(),
}));

vi.mock('../../utils/bookmarkQdn', () => ({
  fetchBookmarksFromQdn: vi.fn(),
  publishBookmarksToQdn: vi.fn(),
}));

import { useGlobal } from 'qapp-core';
import { useBookmarksList } from '../../hooks/useBookmarks';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  bookmarksLoadedForAtom,
  bookmarksStoreAtom,
} from '../../state/global/bookmarks';
import {
  addBookmark,
  createFolder,
  emptyBookmarkStore,
} from '../../utils/bookmarkHelpers';
import {
  loadBookmarkStore,
  saveBookmarkStore,
} from '../../utils/bookmarkStorageDB';
import {
  fetchBookmarksFromQdn,
  publishBookmarksToQdn,
} from '../../utils/bookmarkQdn';

describe('useBookmarksList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
    vi.mocked(loadBookmarkStore).mockResolvedValue(emptyBookmarkStore());
    vi.mocked(saveBookmarkStore).mockResolvedValue();
    vi.mocked(fetchBookmarksFromQdn).mockResolvedValue(null);
    vi.mocked(publishBookmarksToQdn).mockResolvedValue('BOOKMARK_HASH');
  });

  it('keeps the same empty store while logged-out cards mount', async () => {
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: '' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    const store = createTestStore();
    const empty = store.get(bookmarksStoreAtom);

    renderHook(() => useBookmarksList(), { wrapper: jotaiWrapper(store) });
    renderHook(() => useBookmarksList(), { wrapper: jotaiWrapper(store) });

    await waitFor(() => expect(store.get(bookmarksLoadedForAtom)).toBeNull());
    // A new object here re-rendered every mounted post card.
    expect(store.get(bookmarksStoreAtom)).toBe(empty);
  });

  it('uses the newer QDN bookmark store when loading an account', async () => {
    const local = {
      ...addBookmark(emptyBookmarkStore(), 'bob', 'OLD', 1),
      updatedAt: 10,
    };
    const remote = {
      ...addBookmark(
        createFolder(emptyBookmarkStore(), 'Ideas', 2, 'folder_ideas'),
        'carol',
        'NEW',
        3
      ),
      updatedAt: 50,
    };
    vi.mocked(loadBookmarkStore).mockResolvedValueOnce(local);
    vi.mocked(fetchBookmarksFromQdn).mockResolvedValueOnce(remote);
    const store = createTestStore();

    const { result } = renderHook(() => useBookmarksList(), {
      wrapper: jotaiWrapper(store),
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.store.updatedAt).toBe(50);
    expect(result.current.store.bookmarks[0].postIdentifier).toBe('NEW');
    expect(saveBookmarkStore).toHaveBeenCalledWith('alice', remote);
  });

  it('publishes the current folders and bookmarks to QDN', async () => {
    const seeded = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1);
    const store = createTestStore([
      [bookmarksStoreAtom, seeded],
      [bookmarksLoadedForAtom, 'alice'],
    ]);

    const { result } = renderHook(() => useBookmarksList(), {
      wrapper: jotaiWrapper(store),
    });

    expect(result.current.hasUnsaved).toBe(true);

    await act(async () => {
      await result.current.saveToQdn();
    });

    expect(publishBookmarksToQdn).toHaveBeenCalledWith(
      'alice',
      expect.objectContaining({
        bookmarks: expect.arrayContaining([
          expect.objectContaining({ postIdentifier: 'POST_1' }),
        ]),
      }),
      expect.anything()
    );
    expect(result.current.hasUnsaved).toBe(false);
  });

  it('replaces local bookmarks with the latest QDN state', async () => {
    const local = addBookmark(emptyBookmarkStore(), 'bob', 'LOCAL', 1);
    const remote = {
      ...addBookmark(emptyBookmarkStore(), 'carol', 'REMOTE', 2),
      updatedAt: 80,
    };
    vi.mocked(fetchBookmarksFromQdn).mockResolvedValueOnce(remote);
    const store = createTestStore([
      [bookmarksStoreAtom, local],
      [bookmarksLoadedForAtom, 'alice'],
    ]);

    const { result } = renderHook(() => useBookmarksList(), {
      wrapper: jotaiWrapper(store),
    });

    await act(async () => {
      await result.current.fetchFromQdn();
    });

    expect(result.current.store.bookmarks[0].postIdentifier).toBe('REMOTE');
    expect(saveBookmarkStore).toHaveBeenCalledWith('alice', remote);
    expect(result.current.hasUnsaved).toBe(false);
  });
});
