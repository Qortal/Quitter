import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
import { Post, type PostData } from '../../components/Post';

import { joinRichCardGaps } from '../../utils/postRichText';

const APP = 'qortal://APP/Q-Mail';
const CHANNEL = 'qortal://APP/Q-Tube/channel/Dane/videos';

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

/** Pieces of the post, in the order they are on the page. */
function pageOrder(container: HTMLElement, ...pieces: Array<string | Element>) {
  const elements = pieces.map((piece) => {
    if (typeof piece !== 'string') return piece;
    return screen.getByText((_, element) =>
      Boolean(
        element?.textContent?.trim() === piece &&
          !Array.from(element.children).some(
            (child) => child.textContent?.trim() === piece
          )
      )
    );
  });
  elements.forEach((element, index) => {
    if (index === 0) return;
    expect(container.contains(element)).toBe(true);
    expect(
      elements[index - 1].compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
}

describe('text between a post’s cards', () => {
  it('shows each piece of text in its place', () => {
    const { container } = renderPost({
      text: `Top\n\n${APP}\n\nMiddle\n\n${CHANNEL}\n\nBottom`,
    });

    pageOrder(
      container,
      'Top',
      container.querySelector('[data-qortal-app-embed]') as Element,
      'Middle',
      container.querySelector('[data-qtube-channel-embed]') as Element,
      'Bottom'
    );
  });

  it('keeps each piece’s formatting', () => {
    const { container } = renderPost({
      text: `${APP}\n\nMiddle bit\n\n${CHANNEL}\n\nBottom`,
      richTextAfter: joinRichCardGaps(['Middle <b>bit</b>', 'Bottom']),
    });

    const bold = screen.getByText('bit');
    expect(bold.tagName).toBe('B');
    pageOrder(
      container,
      container.querySelector('[data-qortal-app-embed]') as Element,
      bold,
      container.querySelector('[data-qtube-channel-embed]') as Element,
      'Bottom'
    );
  });

  it('still shows a post from before, with its text under the last card', () => {
    const { container } = renderPost({
      text: `Top\n\n${APP}\n\n${CHANNEL}\n\nUnder bit`,
      richTextAfter: 'Under <b>bit</b>',
    });

    const bold = screen.getByText('bit');
    expect(screen.getAllByText('bit')).toHaveLength(1);
    pageOrder(
      container,
      container.querySelector('[data-qtube-channel-embed]') as Element,
      bold
    );
  });

  it('shows a post pasted whole once, with the card after its text', () => {
    // The post box made a card of the link, but every word stayed in the
    // formatted text, and the plain text still has the link inside it.
    const { container } = renderPost({
      text: `What’s new\n– Read the guide at ${APP}.\n– Comments now show under posts.`,
      richText:
        'What’s new<ul data-list="dash"><li>Read the guide at </li><li>Comments now show under posts.</li></ul>',
    });

    expect(screen.getAllByText(/Comments now show under posts/)).toHaveLength(
      1
    );
    pageOrder(
      container,
      'Comments now show under posts.',
      container.querySelector('[data-qortal-app-embed]') as Element
    );
  });

  it('keeps the text under a card folded with the rest until Show more', () => {
    const long = 'A long opening that goes on and on. '.repeat(14).trim();
    renderPost({ text: `${long}\n\n${APP}\n\nWritten under the card` });

    expect(screen.getByText('Show more')).toBeTruthy();
    expect(screen.queryByText('Written under the card')).toBeNull();

    fireEvent.click(screen.getByText('Show more'));
    expect(screen.getByText('Written under the card')).toBeTruthy();
  });
});
