import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useReplies', () => ({
  useReplies: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useReplyThread', () => ({
  useReplyThread: () => ({ comments: [], ready: true, isLoading: false }),
}));
vi.mock('../../hooks/useReposts', () => ({
  useReposts: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useHasReposted', () => ({
  useHasReposted: () => ({ hasReposted: false, isLoading: false }),
}));
vi.mock('../../hooks/useHasLiked', () => ({
  useHasLiked: () => ({ hasLiked: false, isLoading: false }),
}));
vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({ count: 0, likers: [], isLoading: false }),
}));
vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));
vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: () => ({ parentPost: null, isLoadingParent: false }),
}));
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => true,
}));
vi.mock('../../hooks/useBlockedNames', () => ({
  useBlockedNames: () => ({
    blockedNames: new Set(),
    isLoading: false,
    error: null,
    hasFetched: true,
    refetch: vi.fn(),
  }),
}));

import { useGlobal } from 'qapp-core';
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
import { Post, PostData } from '../../components/Post';

const samplePost: PostData = {
  data: { text: 'Hello from bob', timestamp: 1, name: 'bob' },
  qortalMetadata: {
    identifier: 'POST_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

function renderPost(bookmarked = false, withFolder = false) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  let bookmarks = bookmarked
    ? addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1)
    : emptyBookmarkStore();
  if (withFolder) {
    bookmarks = createFolder(bookmarks, 'Ideas', 2, 'folder_ideas');
  }
  const store = createTestStore([
    [bookmarksStoreAtom, bookmarks],
    [bookmarksLoadedForAtom, 'alice'],
  ]);
  const Wrapper = jotaiWrapper(store);
  const view = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={samplePost} />
      </ThemeProvider>
    </Wrapper>
  );
  return { ...view, jotai: store };
}

describe('Post bookmark menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adds a post to Bookmarks from the three-dots menu', async () => {
    renderPost();
    fireEvent.click(screen.getAllByRole('button', { name: 'More options' })[0]);
    fireEvent.click(screen.getByText('Add to Bookmarks'));
    fireEvent.click(screen.getAllByRole('button', { name: 'More options' })[0]);
    expect(await screen.findByText('Remove from Bookmarks')).toBeInTheDocument();
  });

  it('lets a bookmarked post be filed into a folder from the icon next to the three dots', async () => {
    const { jotai } = renderPost(true, true);

    const folderButtons = screen.getAllByRole('button', { name: 'Move to folder' });
    expect(folderButtons.length).toBeGreaterThan(0);
    fireEvent.click(folderButtons[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ideas' }));

    await waitFor(() => {
      expect(jotai.get(bookmarksStoreAtom).bookmarks[0].folderId).toBe(
        'folder_ideas'
      );
    });
  });
});
