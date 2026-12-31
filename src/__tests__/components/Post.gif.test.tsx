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
vi.mock('../../components/GifImage', () => ({
  GifImage: ({
    gif,
    onClick,
  }: {
    gif: { identifier: string };
    onClick?: (event: { stopPropagation(): void }) => void;
  }) => (
    <img
      alt={`gif-${gif.identifier}`}
      src={`/gifs/${gif.identifier}`}
      onClick={onClick}
    />
  ),
  GifViewportContext: {
    Provider: ({ children }: { children: unknown }) => children,
  },
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';
import { buildLibraryGifEmbed } from '../../utils/libraryGifs';

const embed = buildLibraryGifEmbed({
  name: 'Alice',
  identifier: 'gif-dance1',
  timestamp: 1,
});

const samplePost: PostData = {
  data: {
    text: `nice move\n\n${embed}`,
    timestamp: 1,
    name: 'bob',
    gifs: [
      {
        identifier: 'gif-dance1',
        libraryGif: true,
        mimeType: 'image/gif',
        name: 'Alice',
        service: 'IMAGE',
        timestamp: 1,
        description: 'dance happy',
      },
    ],
  },
  qortalMetadata: {
    identifier: 'POST_GIF_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post GIFs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
  });

  it('renders a library GIF and hides the Quitter embed link', () => {
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={samplePost} />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.getByAltText('gif-gif-dance1')).toBeInTheDocument();
    expect(screen.getByText(/nice move/)).toBeInTheDocument();
    expect(screen.queryByText(/qortal:\/\/use-embed/)).not.toBeInTheDocument();
  });

  it('opens a feed GIF without opening the post', () => {
    const onClick = vi.fn();
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={samplePost} onClick={onClick} />
        </ThemeProvider>
      </Wrapper>
    );

    const gif = screen.getByAltText('gif-gif-dance1');
    fireEvent.pointerDown(gif, { button: 0, clientX: 8, clientY: 8 });
    fireEvent.pointerUp(gif, { button: 0, clientX: 8, clientY: 8 });
    fireEvent.pointerCancel(gif, { button: 0, clientX: 8, clientY: 8 });
    fireEvent.click(gif);

    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Close image')).toBeInTheDocument();
  });
});
