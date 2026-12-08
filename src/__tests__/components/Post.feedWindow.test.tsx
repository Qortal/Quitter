import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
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
  EnumCollisionStrength: { HIGH: 'HIGH' },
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
const parentAsked = vi.hoisted(() => ({ visible: [] as boolean[] }));
vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: (_location: unknown, isVisible: boolean) => {
    parentAsked.visible.push(isVisible);
    return { parentPost: null, isLoadingParent: false };
  },
}));
// The card's own check: never on screen in these tests.
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => false,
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

import { FeedWindowNearContext } from '../../hooks/useFeedWindowNear';

function renderPost(near: boolean | null) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const post: PostData = {
    data: {
      text: 'A reply',
      timestamp: 1,
      name: 'bob',
      location: { name: 'carol', identifier: 'PARENT_1', service: 'DOCUMENT' },
    } as PostData['data'],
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
  const card = (
    <ThemeProvider theme={createTheme()}>
      <Post post={post} />
    </ThemeProvider>
  );
  return render(
    <Wrapper>
      {near === null ? (
        card
      ) : (
        <FeedWindowNearContext.Provider value={near}>
          {card}
        </FeedWindowNearContext.Provider>
      )}
    </Wrapper>
  );
}

describe('Post in the feed window', () => {
  beforeEach(() => {
    parentAsked.visible = [];
  });

  it("loads a reply's parent as soon as the feed brings the card near", () => {
    renderPost(true);
    expect(parentAsked.visible[0]).toBe(true);
  });

  it('waits for the screen outside the window, or while still further off', () => {
    renderPost(null);
    expect(parentAsked.visible.every((visible) => !visible)).toBe(true);
    parentAsked.visible = [];
    renderPost(false);
    expect(parentAsked.visible.every((visible) => !visible)).toBe(true);
  });
});
