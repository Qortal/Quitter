import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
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
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';

const ownPost: PostData = {
  data: {
    text: 'My post',
    timestamp: 1,
    name: 'alice',
  },
  qortalMetadata: {
    identifier: 'POST_OWN',
    name: 'alice',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

function renderOwnPost(
  overrides: {
    isPinned?: boolean;
    onPin?: ReturnType<typeof vi.fn>;
  } = {}
) {
  const { isPinned = false, onPin = vi.fn() } = overrides;
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  const Wrapper = jotaiWrapper(
    createTestStore([[bookmarksLoadedForAtom, 'alice']])
  );

  return {
    onPin,
    ...render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={ownPost} onPin={onPin} isPinned={isPinned} />
        </ThemeProvider>
      </Wrapper>
    ),
  };
}

describe('Post pin menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers Pin to profile on the author\'s own post', () => {
    const { onPin } = renderOwnPost();
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    fireEvent.click(screen.getByText('Pin to profile'));
    expect(onPin).toHaveBeenCalledWith('POST_OWN', 'alice');
  });

  it('offers Unpin from profile when the post is already pinned', () => {
    const { onPin } = renderOwnPost({ isPinned: true });
    fireEvent.click(screen.getAllByRole('button', { name: 'Post actions' })[0]);
    fireEvent.click(screen.getByText('Unpin from profile'));
    expect(onPin).toHaveBeenCalledWith('POST_OWN', 'alice');
  });
});
