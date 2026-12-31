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
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    votes: [],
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
import { resetQortalAppMetadataCache } from '../../utils/qortalAppMetadata';
import { resetHubAppRatingCache } from '../../utils/hubAppRating';
import { Post, PostData } from '../../components/Post';

const appLink = 'qortal://APP/Q-Tube';

const samplePost: PostData = {
  data: {
    text: `Try this app ${appLink}`,
    timestamp: 1,
    name: 'bob',
  },
  qortalMetadata: {
    identifier: 'POST_APP_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post Q-App embed', () => {
  beforeEach(() => {
    resetQortalAppMetadataCache();
    resetHubAppRatingCache();
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
    (
      globalThis as unknown as { qortalRequest: ReturnType<typeof vi.fn> }
    ).qortalRequest = vi.fn(async (request: { action: string }) => {
      if (request.action === 'SEARCH_QDN_RESOURCES') {
        return [
          {
            name: 'Q-Tube',
            metadata: {
              title: 'Q-Tube',
              description: 'Watch videos on Qortal',
            },
          },
        ];
      }
      return null;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.startsWith('/polls/votes/')) {
          return {
            ok: true,
            json: async () => ({
              totalVotes: 0,
              voteCounts: [],
            }),
          };
        }
        if (url.startsWith('/polls/')) {
          return {
            ok: true,
            json: async () => ({ message: 'POLL_NO_EXISTS' }),
          };
        }
        return { ok: false, json: async () => ({}) };
      })
    );
  });

  it('hides the raw app URL and shows the Hub-style card', async () => {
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

    expect(screen.queryByText(appLink)).not.toBeInTheDocument();
    expect(screen.getByText(/Try this app/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Watch videos on Qortal')).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: 'Open Q-App' })
    ).toBeInTheDocument();
  });

  it('shows a website card for a bare qortal://Name link and opens the site', async () => {
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={{
              ...samplePost,
              data: { ...samplePost.data, text: 'My site qortal://igorcoin' },
            }}
          />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.queryByText('qortal://igorcoin')).not.toBeInTheDocument();
    const open = await screen.findByRole('button', { name: 'Open Website' });
    fireEvent.click(open);
    const request = (
      globalThis as unknown as { qortalRequest: ReturnType<typeof vi.fn> }
    ).qortalRequest;
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: 'qortal://WEBSITE/igorcoin',
      });
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'WEBSITE',
        name: 'igorcoin',
      })
    );
  });

  it('places text written after a link card under the card', () => {
    const link = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={{
              ...samplePost,
              data: {
                ...samplePost.data,
                text: `Above the card\n\n${link}\n\nUnder the card`,
              },
            }}
          />
        </ThemeProvider>
      </Wrapper>
    );

    const above = screen.getByText(/Above the card/);
    const under = screen.getByText(/Under the card/);
    const card = screen
      .getByTestId('qtube-channel-card')
      .closest('[data-qtube-channel-embed]');
    expect(card).toBeTruthy();
    expect(
      above.compareDocumentPosition(card as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      (card as Node).compareDocumentPosition(under) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.queryByText(link)).not.toBeInTheDocument();
  });

  it('rates the embedded app from a reply card without opening the post', async () => {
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

    const stars = await screen.findByRole('radio', { name: '4 Stars' });
    fireEvent.pointerDown(stars, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(stars, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.click(stars);

    expect(onClick).not.toHaveBeenCalled();
  });
});
