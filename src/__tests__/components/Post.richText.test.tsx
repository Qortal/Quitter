import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { showSuccess } from 'qapp-core';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { releaseCopiedWebLink } from '../../utils/copiedLinkNotice';
import { resetPostNavigationSuppress } from '../../utils/textSelection';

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

const samplePost: PostData = {
  data: {
    text: 'Hello world',
    richText: '<b>Hello</b> world',
    timestamp: 1,
    name: 'bob',
  },
  qortalMetadata: {
    identifier: 'POST_RICH_1',
    name: 'bob',
    service: 'DOCUMENT',
    created: 1,
  } as PostData['qortalMetadata'],
};

describe('Post rich text', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
  });

  it('renders stored formatting in the feed', () => {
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

    expect(screen.getByText('Hello').closest('b')).not.toBeNull();
    expect(screen.getByText(/world/)).toBeInTheDocument();
    const author = document.querySelector('[data-author-name]');
    expect(author).toBeTruthy();
    expect(window.getComputedStyle(author!).width).toBe('fit-content');
  });

  it('opens the author page from the name and the avatar', () => {
    const onUserClick = vi.fn();
    const onClick = vi.fn();
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={samplePost} onClick={onClick} onUserClick={onUserClick} />
        </ThemeProvider>
      </Wrapper>
    );

    fireEvent.click(document.querySelector('[data-author-name]')!);
    fireEvent.click(screen.getAllByAltText('bob avatar')[0]);

    expect(onUserClick).toHaveBeenCalledWith('bob');
    expect(onUserClick).toHaveBeenCalledTimes(2);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('copies a web link from the feed and shows the copied notice', async () => {
    const onClick = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    const plain: PostData = {
      ...samplePost,
      data: {
        ...samplePost.data,
        text: 'See https://example.com/docs',
        richText: undefined,
      },
    };
    const { rerender } = render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={plain} onClick={onClick} />
        </ThemeProvider>
      </Wrapper>
    );

    const tap = (link: HTMLElement) => {
      fireEvent.pointerDown(link, { button: 0, clientX: 8, clientY: 8 });
      fireEvent.pointerUp(link, { button: 0, clientX: 8, clientY: 8 });
      fireEvent.click(link);
    };

    releaseCopiedWebLink();
    const link = screen.getByText('https://example.com/docs');
    tap(link);
    fireEvent.click(link);
    expect(onClick).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('https://example.com/docs');
    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledTimes(1);
      expect(showSuccess).toHaveBeenCalledWith('Link copied to clipboard!');
    });

    const rich: PostData = {
      ...samplePost,
      data: {
        ...samplePost.data,
        text: 'See https://example.com/guide',
        richText: 'See <b>https://example.com/guide</b>',
      },
    };
    rerender(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={rich} onClick={onClick} />
        </ThemeProvider>
      </Wrapper>
    );
    tap(screen.getByText('https://example.com/guide'));
    expect(onClick).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith('https://example.com/guide');
  });
});

describe('Post wrapped links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPostNavigationSuppress();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
    );
  });

  const rect = (left: number, top: number, right: number, bottom: number) =>
    ({
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;

  function renderWrapped(
    text: string,
    richText?: string,
    plainLinks?: string[]
  ) {
    const onClick = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const Wrapper = jotaiWrapper(
      createTestStore([[bookmarksLoadedForAtom, 'alice']])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post
            post={{
              ...samplePost,
              data: { ...samplePost.data, text, richText, plainLinks },
            }}
            onClick={onClick}
          />
        </ThemeProvider>
      </Wrapper>
    );
    return { onClick, writeText };
  }

  // The link ends line one at x 100-300 and starts line two at x 0-150.
  function wrapOverTwoLines(link: HTMLElement) {
    link.getClientRects = () =>
      [rect(100, 0, 300, 18), rect(0, 24, 150, 42)] as unknown as DOMRectList;
  }

  const tapAt = (target: HTMLElement, clientX: number, clientY: number) => {
    fireEvent.pointerDown(target, { button: 0, clientX, clientY });
    fireEvent.pointerUp(target, { button: 0, clientX, clientY });
    fireEvent.click(target, { clientX, clientY });
  };

  it.each([
    ['plain', undefined],
    ['formatted', 'Read <b>this</b> https://example.com/a/very/long/path/that/wraps'],
  ])('copies a %s web link pressed between its two lines', async (_kind, rich) => {
    const url = 'https://example.com/a/very/long/path/that/wraps';
    const { onClick, writeText } = renderWrapped(`Read this ${url}`, rich);
    releaseCopiedWebLink();
    const link = screen.getByText(url);
    wrapOverTwoLines(link);

    tapAt(link.parentElement!, 120, 21);

    expect(onClick).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('still opens the post from text away from the link', () => {
    const url = 'https://example.com/a/very/long/path/that/wraps';
    const { onClick, writeText } = renderWrapped(`Read this ${url}`);
    const link = screen.getByText(url);
    wrapOverTwoLines(link);

    tapAt(link.parentElement!, 120, 80);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('keeps a formatted post closed when its qortal link is tapped', () => {
    const qortalRequest = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('qortalRequest', qortalRequest);
    const url = 'qortal://APP/Q-Tube/channel/Simon%20James/videos';
    // Kept as a link by its author, so it shows as text, not a card.
    const { onClick } = renderWrapped(`Watch ${url}`, `<b>Watch</b> ${url}`, [
      url,
    ]);
    const link = screen.getByText(url);

    tapAt(link, 8, 8);

    expect(onClick).not.toHaveBeenCalled();
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: url,
    });
    vi.unstubAllGlobals();
  });
});

describe('Post formatting under a card embed', () => {
  const LINK = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
  });

  function renderPost(data: Partial<PostData['data']>) {
    const store = createTestStore();
    store.set(bookmarksLoadedForAtom, 'alice');
    const Wrapper = jotaiWrapper(store);
    const post: PostData = {
      data: {
        text: `Above the card\n\n${LINK}\n\nUnder the card`,
        timestamp: 1,
        name: 'bob',
        ...data,
      },
      qortalMetadata: {
        identifier: 'POST_AFTER_1',
        name: 'bob',
        service: 'DOCUMENT',
        created: 1,
      } as PostData['qortalMetadata'],
    };
    return render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <Post post={post} />
        </ThemeProvider>
      </Wrapper>
    );
  }

  it('renders stored formatting under the card', () => {
    renderPost({ richTextAfter: 'Under the <i>card</i>' });

    const card = screen.getByText('card');
    expect(card.closest('i')).not.toBeNull();
    // Still under the card, not merged into the lead block.
    const lead = screen.getByText(/Above the card/);
    expect(
      lead.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('keeps showing plain text under the card for posts without it', () => {
    renderPost({});

    expect(screen.getByText(/Under the card/)).toBeInTheDocument();
    expect(document.querySelector('i')).toBeNull();
  });
});
