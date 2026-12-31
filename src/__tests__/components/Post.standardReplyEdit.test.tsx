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
  showError: vi.fn(),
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

vi.mock('../../utils/editStandardReply', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/editStandardReply')>();
  return {
    ...actual,
    loadStandardReplyText: vi.fn(async () => 'Old words'),
    saveStandardReplyText: vi.fn(async ({ text }: { text: string }) =>
      text.trim()
    ),
    deleteStandardReply: vi.fn(async () => undefined),
  };
});

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { optimisticEditsAtom } from '../../utils/optimisticEdit';
import {
  deleteStandardReply,
  saveStandardReplyText,
} from '../../utils/editStandardReply';
import { removedResourcesAtom } from '../../state/global/removedContent';
import { Post, PostData } from '../../components/Post';

const COMMENT = 'qc_v1_qtube_abcdefghij_xyz';

const qtubeReply = (name: string, text = 'Old words'): PostData => ({
  data: {
    text,
    timestamp: 1,
    name,
    app: 'Q-Tube',
    location: { name: 'carol', identifier: 'POST_ROOT', service: 'DOCUMENT' },
  },
  qortalMetadata: {
    identifier: COMMENT,
    name,
    service: 'BLOG_COMMENT',
    created: 1,
  } as PostData['qortalMetadata'],
});

function renderReply(post: PostData, onEdit = vi.fn()) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  const store = createTestStore([[bookmarksLoadedForAtom, 'alice']]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} onEdit={onEdit} isReplyInThread />
      </ThemeProvider>
    </Wrapper>
  );
  return { store, onEdit };
}

describe('editing your own reply from Q-Tube in a post', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('edits its words in place and shows them at once', async () => {
    const { store, onEdit } = renderReply(
      qtubeReply('alice', 'Old words\n\nqortal://APP/Q-Tube')
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    expect(screen.queryByText('Delete')).toBeNull();
    fireEvent.click(screen.getByText('Edit'));

    const box = await screen.findByLabelText(
      'Edit reply',
      {},
      { timeout: 5_000 }
    );
    expect(box).toHaveValue('Old words');
    fireEvent.change(box, { target: { value: 'New words' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(saveStandardReplyText).toHaveBeenCalledWith({
        myName: 'alice',
        identifier: COMMENT,
        text: 'New words',
      })
    );
    // The composer is for Torq's own posts: not used here.
    expect(onEdit).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        store.get(optimisticEditsAtom)[`alice::${COMMENT}`]?.data.text
      ).toBe('New words\n\nqortal://APP/Q-Tube')
    );
    expect(screen.queryByLabelText('Edit reply')).toBeNull();
  }, 15_000);

  it("offers no Edit on someone else's", () => {
    renderReply(qtubeReply('bob'));
    expect(screen.queryByRole('button', { name: 'Post actions' })).toBeNull();
    expect(screen.queryByText('Edit')).toBeNull();
  });

  it('offers no Delete on a Q-Tube comment', () => {
    renderReply(qtubeReply('alice'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    expect(screen.getByText('Edit')).toBeInTheDocument();
    expect(screen.queryByText('Delete')).toBeNull();
  });
});

describe('deleting your own Torq Standard comment in a post', () => {
  const TQC1 = 'tqc1-bb4051bd0bc311fa-8fc4da4b1ae2-9h06nu4j7okg';
  const comment = (name: string): PostData => ({
    data: { text: 'The Qortal Summit!', timestamp: 5, name },
    qortalMetadata: {
      identifier: TQC1,
      name,
      service: 'COMMENT',
      created: 5,
    } as PostData['qortalMetadata'],
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks first, then deletes it and takes it away', async () => {
    const { store } = renderReply(comment('alice'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    fireEvent.click(screen.getByText('Delete'));
    expect(await screen.findByText('Delete this reply?')).toBeInTheDocument();
    expect(deleteStandardReply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(deleteStandardReply).toHaveBeenCalledWith({
        myName: 'alice',
        identifier: TQC1,
        created: 5,
      })
    );
    expect(store.get(removedResourcesAtom)).toEqual([
      expect.objectContaining({ name: 'alice', identifier: TQC1 }),
    ]);
  });

  it('keeps it when the delete fails', async () => {
    vi.mocked(deleteStandardReply).mockRejectedValueOnce(new Error('nope'));
    const { store } = renderReply(comment('alice'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(store.get(removedResourcesAtom)).toEqual([]));
    expect(deleteStandardReply).toHaveBeenCalled();
  });
});
