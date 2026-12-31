import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  usePublish: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

// Bookmarks back up with the settings: see backupSync.test.ts.
const backupSync = vi.hoisted(() => ({
  saveNow: vi.fn(),
  dismissOffer: vi.fn(),
  restore: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../utils/backupSync', () => ({
  createBackupSync: vi.fn(() => backupSync),
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({
    post,
  }: {
    post: { qortalMetadata: { identifier: string } };
  }) => <div>{post.qortalMetadata.identifier}</div>,
}));

import { useGlobal, usePublish, showSuccess } from 'qapp-core';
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
import { BookmarksPage } from '../../components/BookmarksPage';
import { useQdnBackupSync } from '../../hooks/useQdnBackup';
import { backupStatusAtom, type BackupStatus } from '../../state/global/backup';

/** The app keeps the backup going; the page shows how it stands. */
function BackupHost() {
  useQdnBackupSync();
  return null;
}

function renderPage(backup: BackupStatus = { state: 'idle' }) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  vi.mocked(usePublish).mockReturnValue({
    fetchPublish: vi.fn(async () => ({
      hasResource: true,
      resource: {
        data: { text: 'Saved', timestamp: 1, name: 'bob' },
        qortalMetadata: { created: 1 },
      },
    })),
  } as any);

  let store = addBookmark(emptyBookmarkStore(), 'bob', 'POST_1', 1);
  store = createFolder(store, 'Ideas', 2, 'folder_ideas');
  const jotai = createTestStore([
    [bookmarksStoreAtom, store],
    [bookmarksLoadedForAtom, 'alice'],
    [backupStatusAtom, backup],
  ]);
  const Wrapper = jotaiWrapper(jotai);

  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <BookmarksPage />
        <BackupHost />
      </ThemeProvider>
    </Wrapper>
  );
}

// The hooks download posts through fetchPublishJson: hand those to the
// fetchPublish each test sets up on usePublish.
vi.mock('../../utils/fetchPublishJson', async () => {
  // The test's stand-in for usePublish, called here as a plain function.
  const { usePublish: publishStandIn } = await import('qapp-core');
  return {
    fetchPublishJson: (ref: unknown) =>
      (
        publishStandIn() as unknown as {
          fetchPublish: (ref: unknown) => unknown;
        }
      ).fetchPublish(ref),
  };
});

describe('BookmarksPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('shows folders as a grid and can create another folder', async () => {
    renderPage();

    expect(await screen.findByText('POST_1')).toBeInTheDocument();
    expect(screen.getByTestId('bookmark-folder-all')).toHaveTextContent('All');
    expect(screen.getByTestId('bookmark-folder-all')).toHaveTextContent('1 post');
    expect(screen.getByTestId('bookmark-folder-unfiled')).toHaveTextContent(
      '1 post'
    );
    expect(screen.getByTestId('bookmark-folder-folder_ideas')).toHaveTextContent(
      'Ideas'
    );
    expect(screen.getByTestId('bookmark-folder-folder_ideas')).toHaveTextContent(
      '0 posts'
    );

    fireEvent.click(screen.getByRole('button', { name: /New folder/i }));
    fireEvent.change(screen.getByLabelText('Folder name'), {
      target: { value: 'Later' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Later')).toBeInTheDocument();
  });

  it('says when the bookmarks are backed up', async () => {
    renderPage({ state: 'saved', at: 1 });

    expect(await screen.findByText('POST_1')).toBeInTheDocument();
    expect(screen.getByTestId('bookmarks-backup')).toHaveTextContent(
      'Backed up'
    );
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
  });

  it('backs up now while changes wait for the next backup', async () => {
    backupSync.saveNow.mockResolvedValueOnce(true);
    renderPage({ state: 'pending', at: null });

    expect(screen.getByTestId('bookmarks-backup')).toHaveTextContent(
      'Not backed up yet'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));

    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith(
        'Settings and bookmarks backed up'
      );
    });
    expect(backupSync.saveNow).toHaveBeenCalledTimes(1);
  });

  it('hides the top panel when scrolling down through bookmarks', async () => {
    renderPage();
    const panel = screen.getByTestId('bookmarks-top-panel');
    expect(panel).toHaveAttribute('data-hidden', 'false');

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 180 });
    fireEvent.scroll(window);
    await waitFor(() => {
      expect(panel).toHaveAttribute('data-hidden', 'true');
    });

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 40 });
    fireEvent.scroll(window);
    await waitFor(() => {
      expect(panel).toHaveAttribute('data-hidden', 'false');
    });
  });

  it('moves between folders with sideways swipes, in the order they show', async () => {
    renderPage();
    expect(await screen.findByText('POST_1')).toBeInTheDocument();
    const panel = screen.getByTestId('bookmarks-folder-panel');
    const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true };
    const swipe = async (from: number, to: number) => {
      fireEvent.pointerDown(panel, { ...touch, clientX: from, clientY: 300 });
      fireEvent.pointerMove(panel, {
        ...touch,
        clientX: (from + to) / 2,
        clientY: 300,
      });
      fireEvent.pointerMove(panel, { ...touch, clientX: to, clientY: 300 });
      fireEvent.pointerUp(panel, { ...touch, clientX: to, clientY: 300 });
      await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    };
    const pressed = (id: string) =>
      screen.getByTestId(`bookmark-folder-${id}`).getAttribute('aria-pressed');

    await swipe(700, 300);
    expect(pressed('unfiled')).toBe('true');
    await swipe(700, 300);
    expect(pressed('folder_ideas')).toBe('true');
    expect(screen.getByText('This folder is empty')).toBeInTheDocument();
    await swipe(300, 700);
    expect(pressed('unfiled')).toBe('true');
  });
});
