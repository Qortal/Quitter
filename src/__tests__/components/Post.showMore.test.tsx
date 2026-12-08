import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const likeState = vi.hoisted(() => ({ count: 0, hasLiked: false }));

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
  useHasLiked: () => ({ hasLiked: likeState.hasLiked, isLoading: false }),
}));
vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({ count: likeState.count, likers: [], isLoading: false }),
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
import { fireEvent } from '@testing-library/react';
import { afterEach } from 'vitest';
import { Post, type PostData } from '../../components/Post';
import { resetExpandedPosts } from '../../utils/expandedPosts';

const APP = 'qortal://APP/Q-Mail';

function renderPost(data: Partial<PostData['data']>) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  const post: PostData = {
    data: { text: '', timestamp: 1, name: 'bob', ...data },
    qortalMetadata: {
      identifier: 'POST_1',
      name: 'bob',
      service: 'DOCUMENT',
      created: 1,
    } as PostData['qortalMetadata'],
  };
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

/** How tall formatted text measures on screen, which jsdom can't lay out. */
function textMeasures(height: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(
    height
  );
}

const showMore = () => screen.queryByText('Show more');

// The reply this was reported on: over the old limit, shorter than the clip.
const REPORTED =
  "@igorcoin asked, how much DATA can I add to Q-Drive until I hit the limit?\n\nAnswer: Q-Drive has no quota. It can store as much DATA as Your node can hold, so it depends on the disk space of Your PC. An extra PC with its own node can be a backup too, but only for the files it has fetched. Logging in alone doesn't copy them.";

describe('Show more on a post', () => {
  afterEach(() => {
    resetExpandedPosts();
    vi.restoreAllMocks();
  });

  it('shows text just over the old limit in full, with no button', () => {
    const text = `${'word '.repeat(70)}the end`;
    renderPost({ text });

    expect(text.length).toBeGreaterThan(280);
    expect(showMore()).toBeNull();
    expect(screen.getByText(/the end/)).toBeInTheDocument();
  });

  it('collapses text that is clearly long, and opens it', () => {
    renderPost({ text: `${'word '.repeat(100)}the end` });

    expect(screen.queryByText(/the end/)).toBeNull();
    fireEvent.click(showMore() as HTMLElement);

    expect(screen.getByText(/the end/)).toBeInTheDocument();
    expect(screen.getByText('Show less')).toBeInTheDocument();
  });

  it('opens the same way when a card the feed let go comes back', () => {
    const first = renderPost({ text: `${'word '.repeat(100)}the end` });
    fireEvent.click(showMore() as HTMLElement);
    first.unmount();

    renderPost({ text: `${'word '.repeat(100)}the end` });
    expect(screen.getByText(/the end/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Show less'));
    expect(screen.queryByText(/the end/)).toBeNull();
  });

  it('offers nothing for a formatted reply like the one reported', () => {
    textMeasures(200);
    renderPost({
      text: REPORTED,
      richText: REPORTED.replace('Answer:', '<b>Answer:</b>').replace(
        /\n/g,
        '<br>'
      ),
    });

    expect(showMore()).toBeNull();
  });

  it('offers nothing for long formatted text that fits the collapsed height', () => {
    textMeasures(280);
    const body = 'word '.repeat(120);
    renderPost({ text: body, richText: `<b>Start</b> ${body}` });

    expect(showMore()).toBeNull();
  });

  it('collapses formatted text that is really tall', () => {
    textMeasures(500);
    const body = 'word '.repeat(120);
    renderPost({ text: body, richText: `<b>Start</b> ${body}` });

    const clip = screen.getByText('Start').closest('div')?.parentElement
      ?.parentElement as HTMLElement;
    expect(getComputedStyle(clip).maxHeight).toBe('220px');

    fireEvent.click(showMore() as HTMLElement);
    expect(getComputedStyle(clip).maxHeight).toBe('none');
    expect(screen.getByText('Show less')).toBeInTheDocument();
  });

  it('does not count text under a card, which never collapses', () => {
    renderPost({
      text: `Short\n\n${APP}\n\n${'word '.repeat(120)}the end`,
    });

    expect(showMore()).toBeNull();
    expect(screen.getByText(/the end/)).toBeInTheDocument();
  });

  it('keeps the line breaks in text under a card', () => {
    renderPost({ text: `Short\n\n${APP}\n\nLine one\n\nLine two` });

    const under = screen.getByText(/Line one/);
    expect(under.querySelectorAll('br')).toHaveLength(2);
    expect(under.textContent).toBe('Line oneLine two');
  });
});
