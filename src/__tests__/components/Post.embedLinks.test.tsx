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
  useVideoMetadata: () => ({
    videosWithMetadata: [
      {
        metadataIdentifier: 'qtube_vid_hello_abc_metadata',
        metadataName: 'Alice',
        metadata: { title: 'Hello from Q-Tube' },
        videoUrl: '/arbitrary/VIDEO/Alice/qtube_vid_hello_abc',
      },
    ],
    isLoading: false,
  }),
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
vi.mock('../../components/LazyImage', () => ({
  LazyImage: () => null,
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, PostData } from '../../components/Post';

const videoLink =
  'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';

const samplePost: PostData = {
  data: {
    text: `Watch this ${videoLink}`,
    timestamp: 1,
    name: 'bob',
    videos: [
      {
        identifier: 'qtube_vid_hello_abc_metadata',
        name: 'Alice',
        service: 'DOCUMENT',
      },
    ],
  },
  qortalMetadata: {
    identifier: 'POST_VID_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post embed links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
  });

  it('hides the raw Q-Tube URL when the video embed is shown', () => {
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

    expect(screen.getByText(/Watch this/)).toBeInTheDocument();
    expect(screen.queryByText(videoLink)).not.toBeInTheDocument();
  });

  it('hides a copied Torq post URL when the quote card is shown', async () => {
    const postLink = 'qortal://APP/Quitter/post/alice/POST_9';
    const qortalRequest = vi.fn().mockResolvedValue({
      text: 'Quoted body',
      timestamp: 1,
      name: 'alice',
    });
    (globalThis as unknown as { qortalRequest: typeof qortalRequest }).qortalRequest =
      qortalRequest;

    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={{
              data: {
                text: `Look ${postLink}`,
                timestamp: 1,
                name: 'bob',
              },
              qortalMetadata: {
                identifier: 'POST_QUOTE_1',
                name: 'bob',
                service: 'DOCUMENT',
                created: 1,
              } as PostData['qortalMetadata'],
            }}
          />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.getByText(/Look/)).toBeInTheDocument();
    expect(screen.queryByText(postLink)).not.toBeInTheDocument();
    expect(await screen.findByTestId('quoted-post-card')).toBeInTheDocument();
    expect(await screen.findByText('Quoted body')).toBeInTheDocument();
  });
});
