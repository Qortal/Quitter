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
import { Post, type PostData } from '../../components/Post';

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

/** Whether `first` comes before `second` on the page. */
function before(first: Element, second: Element) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  );
}

describe('a post’s order of cards, photos and the rest', () => {
  it('shows them in the order the author saved', () => {
    const { container } = renderPost({
      text: `${APP}\n\nUnder the card`,
      images: [{ src: 'abc' }],
      layout: ['photos', 'card'],
    });

    const card = container.querySelector('[data-qortal-app-embed]') as Element;
    const photo = screen.getByAltText('Media 1');
    expect(before(photo, card)).toBe(true);
    // The text under a card goes with it.
    pageOrder(container, card, 'Under the card');
  });

  it('keeps the order Torq always used for a post without one', () => {
    const { container } = renderPost({
      text: APP,
      images: [{ src: 'abc' }],
    });

    const card = container.querySelector('[data-qortal-app-embed]') as Element;
    expect(before(card, screen.getByAltText('Media 1'))).toBe(true);
  });

  it('puts a card the layout left out where it goes without one', () => {
    const { container } = renderPost({
      text: APP,
      images: [{ src: 'abc' }],
      layout: ['photos'],
    });

    const card = container.querySelector('[data-qortal-app-embed]') as Element;
    expect(card).not.toBeNull();
    expect(before(screen.getByAltText('Media 1'), card)).toBe(false);
  });
});
