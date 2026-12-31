import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
}));

vi.mock('../../utils/bookmarkStorageDB', () => ({
  loadBookmarkStore: vi.fn(),
  saveBookmarkStore: vi.fn(),
}));

import { useGlobal } from 'qapp-core';
import {
  useBookmarksList,
  useBookmarksLoader,
  usePostBookmark,
} from '../../hooks/useBookmarks';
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
  type BookmarkStore,
} from '../../utils/bookmarkHelpers';
import {
  loadBookmarkStore,
  saveBookmarkStore,
} from '../../utils/bookmarkStorageDB';
import {
  markStartupSettled,
  resetStartupSettled,
} from '../../utils/startupSettled';

describe('useBookmarksList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(makeGlobalMock() as any);
    vi.mocked(loadBookmarkStore).mockResolvedValue(emptyBookmarkStore());
    vi.mocked(saveBookmarkStore).mockResolvedValue();
  });

  it('keeps the same empty store when signed out', async () => {
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: '' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    const store = createTestStore();
    const empty = store.get(bookmarksStoreAtom);

    renderHook(() => useBookmarksLoader(), { wrapper: jotaiWrapper(store) });

    await waitFor(() => expect(store.get(bookmarksLoadedForAtom)).toBeNull());
    // A new object here re-rendered everything showing bookmarks.
    expect(store.get(bookmarksStoreAtom)).toBe(empty);
    expect(loadBookmarkStore).not.toHaveBeenCalled();
  });

  it("loads the account's bookmarks from this device", async () => {
    const local = {
      ...addBookmark(
        createFolder(emptyBookmarkStore(), 'Ideas', 2, 'folder_ideas'),
        'carol',
        'NEW',
        3
      ),
      updatedAt: 50,
    };
    vi.mocked(loadBookmarkStore).mockResolvedValueOnce(local);
    const store = createTestStore();

    const { result } = renderHook(
      () => {
        useBookmarksLoader();
        return useBookmarksList();
      },
      { wrapper: jotaiWrapper(store) }
    );

    await waitFor(() =>
      expect(store.get(bookmarksLoadedForAtom)).toBe('alice')
    );
    expect(result.current.isLoading).toBe(false);
    expect(result.current.store).toBe(local);
    expect(loadBookmarkStore).toHaveBeenCalledWith('alice');
    // Nothing new to keep: the backup brings in newer ones from QDN.
    expect(saveBookmarkStore).not.toHaveBeenCalled();
  });

  it('reads bookmarks once the first page of posts is in, loading meanwhile', async () => {
    resetStartupSettled();
    const store = createTestStore();
    const { result } = renderHook(
      () => {
        useBookmarksLoader();
        return useBookmarksList();
      },
      { wrapper: jotaiWrapper(store) }
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(loadBookmarkStore).not.toHaveBeenCalled();
    // The Bookmarks page shows it is loading, not an empty list.
    expect(result.current.isLoading).toBe(true);

    act(() => markStartupSettled());
    await waitFor(() =>
      expect(store.get(bookmarksLoadedForAtom)).toBe('alice')
    );
    expect(loadBookmarkStore).toHaveBeenCalledTimes(1);
    expect(result.current.isLoading).toBe(false);
  });

  it('loads once however many post cards are on screen', async () => {
    let finishLoad: (store: BookmarkStore) => void = () => {};
    vi.mocked(loadBookmarkStore).mockImplementationOnce(
      () => new Promise((resolve) => (finishLoad = resolve))
    );
    const store = createTestStore();
    const Card = ({ id }: { id: string }) => {
      usePostBookmark('bob', id);
      return null;
    };
    const App = () => {
      useBookmarksLoader();
      return (
        <>
          {Array.from({ length: 20 }, (_, i) => (
            <Card key={i} id={`POST_${i}`} />
          ))}
        </>
      );
    };

    render(<App />, { wrapper: jotaiWrapper(store) });
    await act(async () => {
      finishLoad(addBookmark(emptyBookmarkStore(), 'bob', 'POST_3', 1));
    });

    await waitFor(() =>
      expect(store.get(bookmarksLoadedForAtom)).toBe('alice')
    );
    expect(loadBookmarkStore).toHaveBeenCalledTimes(1);
  });

  it('re-renders a card only for its own post', async () => {
    const store = createTestStore([
      [bookmarksStoreAtom, emptyBookmarkStore()],
      [bookmarksLoadedForAtom, 'alice'],
    ]);
    const renders: Record<string, number> = {};
    const toggles: Record<string, () => Promise<boolean>> = {};
    const Card = ({ id }: { id: string }) => {
      const { isBookmarked, toggle } = usePostBookmark('bob', id);
      renders[id] = (renders[id] ?? 0) + 1;
      toggles[id] = toggle;
      return (
        <span data-testid={id}>{isBookmarked ? 'saved' : 'not saved'}</span>
      );
    };

    const view = render(
      <>
        <Card id="A" />
        <Card id="B" />
      </>,
      { wrapper: jotaiWrapper(store) }
    );
    const before = { ...renders };

    let added = false;
    await act(async () => {
      added = await toggles.B();
    });

    expect(added).toBe(true);
    expect(view.getByTestId('B')).toHaveTextContent('saved');
    expect(view.getByTestId('A')).toHaveTextContent('not saved');
    expect(renders.A).toBe(before.A);
    expect(renders.B).toBeGreaterThan(before.B);
    expect(saveBookmarkStore).toHaveBeenLastCalledWith(
      'alice',
      expect.objectContaining({
        bookmarks: [expect.objectContaining({ id: 'bob::B' })],
      })
    );
  });

  it('files a post into a folder from its card', async () => {
    const seeded = createFolder(
      addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1),
      'Ideas',
      2,
      'folder_ideas'
    );
    const store = createTestStore([
      [bookmarksStoreAtom, seeded],
      [bookmarksLoadedForAtom, 'alice'],
    ]);

    const { result } = renderHook(() => usePostBookmark('bob', 'POST_1'), {
      wrapper: jotaiWrapper(store),
    });
    expect(result.current.isBookmarked).toBe(true);
    expect(result.current.folderId).toBeNull();
    expect(result.current.folders.map((folder) => folder.name)).toEqual([
      'Ideas',
    ]);

    await act(async () => {
      await result.current.moveToFolder('folder_ideas');
    });

    expect(result.current.folderId).toBe('folder_ideas');
    expect(store.get(bookmarksStoreAtom).bookmarks[0].folderId).toBe(
      'folder_ideas'
    );
  });

  it('keeps a bookmark saved while the stored ones still load', async () => {
    let finishLoad: (store: BookmarkStore) => void = () => {};
    vi.mocked(loadBookmarkStore).mockImplementationOnce(
      () => new Promise((resolve) => (finishLoad = resolve))
    );
    const store = createTestStore();

    const { result } = renderHook(
      () => {
        useBookmarksLoader();
        return usePostBookmark('carol', 'NEW');
      },
      { wrapper: jotaiWrapper(store) }
    );
    await waitFor(() => expect(loadBookmarkStore).toHaveBeenCalled());

    await act(async () => {
      await result.current.toggle();
    });
    await act(async () => {
      finishLoad(addBookmark(emptyBookmarkStore(), 'bob', 'OLD', 1));
    });

    await waitFor(() =>
      expect(
        store.get(bookmarksStoreAtom).bookmarks.map((bookmark) => bookmark.id)
      ).toEqual(['carol::NEW', 'bob::OLD'])
    );
    expect(result.current.isBookmarked).toBe(true);
    expect(saveBookmarkStore).toHaveBeenLastCalledWith(
      'alice',
      expect.objectContaining({
        bookmarks: [
          expect.objectContaining({ id: 'carol::NEW' }),
          expect.objectContaining({ id: 'bob::OLD' }),
        ],
      })
    );
  });

  it("does not keep the last name's bookmarks when switching names", async () => {
    const store = createTestStore([
      [bookmarksStoreAtom, addBookmark(emptyBookmarkStore(), 'bob', 'B1', 1)],
      [bookmarksLoadedForAtom, 'alice'],
    ]);
    let finishLoad: (store: BookmarkStore) => void = () => {};
    vi.mocked(loadBookmarkStore).mockImplementationOnce(
      () => new Promise((resolve) => (finishLoad = resolve))
    );
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'dave' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );

    renderHook(() => useBookmarksLoader(), { wrapper: jotaiWrapper(store) });

    // Alice's bookmark is gone at once, not shown while Dave's load.
    expect(store.get(bookmarksStoreAtom).bookmarks).toEqual([]);
    expect(loadBookmarkStore).toHaveBeenCalledWith('dave');
    await act(async () => {
      finishLoad(addBookmark(emptyBookmarkStore(), 'erin', 'D1', 2));
    });
    await waitFor(() => expect(store.get(bookmarksLoadedForAtom)).toBe('dave'));
    expect(store.get(bookmarksStoreAtom).bookmarks.map((b) => b.id)).toEqual([
      'erin::D1',
    ]);
  });
});
