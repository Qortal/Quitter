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

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { followedUsersAtom } from '../../state/global/follows';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { hiddenUsersAtom } from '../../state/global/settings';
import { Post, PostData } from '../../components/Post';

const samplePost: PostData = {
  data: {
    text: 'Hello from bob',
    timestamp: 1,
    name: 'bob',
  },
  qortalMetadata: {
    identifier: 'POST_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

function renderPost(
  overrides: {
    following?: boolean;
    hidden?: boolean;
    onFollow?: ReturnType<typeof vi.fn>;
    onUnfollow?: ReturnType<typeof vi.fn>;
    authName?: string;
  } = {}
) {
  const {
    following = false,
    hidden = false,
    onFollow = vi.fn(),
    onUnfollow = vi.fn(),
    authName = 'alice',
  } = overrides;

  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName }) as ReturnType<typeof useGlobal>
  );

  const store = createTestStore([
    [bookmarksLoadedForAtom, authName],
    [hiddenUsersAtom, hidden ? ['bob'] : []],
    ...(following
      ? [
          [
            followedUsersAtom,
            [
              {
                userName: 'bob',
                followIdentifier: 'follow-bob',
                timestamp: 1,
              },
            ],
          ] as const,
        ]
      : []),
  ]);
  const Wrapper = jotaiWrapper(store);

  return {
    onFollow,
    onUnfollow,
    store,
    ...render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={samplePost}
            onFollow={onFollow}
            onUnfollow={onUnfollow}
          />
        </ThemeProvider>
      </Wrapper>
    ),
  };
}

function openOtherUserMenu() {
  fireEvent.click(screen.getAllByRole('button', { name: 'More options' })[0]);
}

describe('Post follow menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers Follow for another account and publishes the follow', () => {
    const { onFollow, onUnfollow } = renderPost();

    openOtherUserMenu();

    fireEvent.click(screen.getByText('Follow @bob'));
    expect(onFollow).toHaveBeenCalledWith('bob');
    expect(onUnfollow).not.toHaveBeenCalled();
  });

  it('offers Unfollow when that account is already followed', () => {
    const { onFollow, onUnfollow } = renderPost({ following: true });

    openOtherUserMenu();

    fireEvent.click(screen.getByText('Unfollow @bob'));
    expect(onUnfollow).toHaveBeenCalledWith('bob');
    expect(onFollow).not.toHaveBeenCalled();
  });

  it('offers Hide for another account and stores them locally', () => {
    const { store } = renderPost();

    openOtherUserMenu();
    fireEvent.click(screen.getByText('Hide @bob'));
    expect(store.get(hiddenUsersAtom)).toEqual(['bob']);
  });

  it('offers Unhide when that account is already hidden', () => {
    const { store } = renderPost({ hidden: true });

    openOtherUserMenu();
    fireEvent.click(screen.getByText('Unhide @bob'));
    expect(store.get(hiddenUsersAtom)).toEqual([]);
  });
});
