import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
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
import {
  openComposerDraft,
  replyDraftKey,
  resetComposerDrafts,
  saveComposerDraft,
  type ComposerDraft,
} from '../../utils/composerDrafts';

const KEY = replyDraftKey('POST_1');

function draftOf(text: string): ComposerDraft {
  return {
    text,
    html: text,
    afterText: '',
    afterHtml: '',
    detachedEmbeds: [],
    media: [],
    plainLinks: [],
    quotedPost: null,
    quotedPreview: null,
    pollOptions: null,
    pollAnonymous: false,
    pollVoteKey: null,
    pollEndsAt: null,
    pollRules: null,
    pollWeighs: 'votes',
    visibility: 'public',
    showFormatToolbar: false,
  };
}

function renderPost(author: string, authName: string) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName }) as ReturnType<typeof useGlobal>
  );
  const post: PostData = {
    data: { text: 'Hello', timestamp: 1, name: author },
    qortalMetadata: {
      identifier: 'POST_1',
      name: author,
      service: 'DOCUMENT',
      created: 1,
    } as PostData['qortalMetadata'],
  };
  const Wrapper = jotaiWrapper(
    createTestStore([[bookmarksLoadedForAtom, authName]])
  );
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('a reply draft on a post', () => {
  afterEach(() => {
    resetComposerDrafts();
  });

  it('shows a Draft tab on the reply button while the reply is closed', () => {
    renderPost('bob', 'alice');
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();

    // Written in the reply window, then closed by mistake.
    let close = () => {};
    act(() => {
      close = openComposerDraft(KEY, () => {});
      saveComposerDraft(KEY, draftOf('Half a reply'));
    });
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();
    act(() => close());

    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reply, your draft is kept' })
    ).toBeInTheDocument();

    // Opened again, the tab goes until it is closed again.
    act(() => {
      close = openComposerDraft(KEY, () => {});
    });
    expect(screen.queryByText('Draft')).not.toBeInTheDocument();
    act(() => close());
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });
});
