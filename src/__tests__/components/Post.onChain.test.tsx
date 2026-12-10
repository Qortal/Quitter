import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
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
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    counts: {},
    total: 0,
    myOptionId: null,
    isLoading: false,
    isVoting: false,
    vote: vi.fn(),
  }),
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';

/** A quarter over the theme's 1rem body text, as the page works it out. */
const LARGER = 'calc(1.25rem)';

function postWith(data: Partial<PostData['data']>, size?: number): PostData {
  return {
    data: { text: 'Short and sweet', timestamp: 1, name: 'bob', ...data },
    qortalMetadata: {
      identifier: 'POST_ON_CHAIN_1',
      name: 'bob',
      service: 'DOCUMENT',
      created: 1,
      ...(size === undefined ? {} : { size }),
    } as PostData['qortalMetadata'],
  };
}

function renderPost(post: PostData) {
  const Wrapper = jotaiWrapper(
    createTestStore([[bookmarksLoadedForAtom, 'alice']])
  );
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} />
      </ThemeProvider>
    </Wrapper>
  );
}

const fontSizeOf = (element: Element) =>
  window.getComputedStyle(element).fontSize;

describe('Post words stored on the chain', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
  });

  it('shows the words of a post listed at 256 bytes or less larger', () => {
    renderPost(postWith({}, 192));
    expect(fontSizeOf(screen.getByText('Short and sweet'))).toBe(LARGER);
  });

  it('keeps a post stored as a QDN file normal size', () => {
    renderPost(postWith({}, 272));
    expect(fontSizeOf(screen.getByText('Short and sweet'))).not.toBe(LARGER);
  });

  it('goes by the body when the post has no size yet', () => {
    const { unmount } = renderPost(postWith({}));
    expect(fontSizeOf(screen.getByText('Short and sweet'))).toBe(LARGER);
    unmount();

    renderPost(postWith({ text: `Long ${'words '.repeat(60)}end` }));
    expect(fontSizeOf(screen.getByText(/^Long words/))).not.toBe(LARGER);
  });

  it('keeps the words normal size beside a poll', () => {
    renderPost(
      postWith(
        {
          text: 'Coffee or tea?',
          poll: {
            options: [
              { id: 'opt_1', text: 'Coffee' },
              { id: 'opt_2', text: 'Tea' },
            ],
          },
        },
        240
      )
    );
    expect(fontSizeOf(screen.getByText('Coffee or tea?'))).not.toBe(LARGER);
  });

  it('shows formatted words larger too', () => {
    renderPost(
      postWith({ text: 'Hello world', richText: '<b>Hello</b> world' }, 224)
    );
    const rich = screen.getByText('Hello').closest('[class*="MuiBox-root"]');
    expect(rich).not.toBeNull();
    let sized: Element | null = rich;
    while (sized && fontSizeOf(sized) !== LARGER) sized = sized.parentElement;
    expect(sized).not.toBeNull();
  });
});
