import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ProfileLikes } from '../../components/ProfileLikes';
import { HIDDEN_POST_MARKER } from '../../utils/contentFilters';

const liked = vi.hoisted(() => ({
  posts: [] as Array<{ name: string; identifier: string; likedAt: number }>,
  isLoading: false,
  error: null as string | null,
}));

const fetchPost = vi.hoisted(() =>
  vi.fn(async (_name: string, identifier: string) => ({
    text: identifier,
    timestamp: 1,
  }))
);

vi.mock('../../hooks/useLikedPosts', () => ({
  useLikedPosts: () => liked,
}));

vi.mock('../../utils/postQdn', () => ({
  fetchPost,
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({
    post,
  }: {
    post: { qortalMetadata: { identifier: string } };
  }) =>
    post.qortalMetadata.identifier.startsWith('hidden-') ? (
      <span data-torq-hidden-post="" />
    ) : (
      <article>{post.qortalMetadata.identifier}</article>
    ),
}));

function renderLikes() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <ProfileLikes userName="alice" />
    </ThemeProvider>
  );
}

describe('ProfileLikes', () => {
  beforeEach(() => {
    liked.posts = [];
    liked.isLoading = false;
    liked.error = null;
    fetchPost.mockClear();
  });

  it('shows an empty likes state', () => {
    renderLikes();
    expect(screen.getByText('No likes yet')).toBeTruthy();
    expect(screen.getByText("alice hasn't liked any posts yet.")).toBeTruthy();
  });

  it('shows a loading state while likes are resolved', () => {
    liked.isLoading = true;
    renderLikes();
    expect(screen.getByTestId('profile-likes-loading')).toBeTruthy();
    expect(screen.getByText('Finding liked posts…')).toBeTruthy();
  });

  it('shows liked posts and loads another page', async () => {
    liked.posts = Array.from({ length: 21 }, (_, index) => ({
      name: 'bob',
      identifier: `post-${index}`,
      likedAt: 21 - index,
    }));
    const user = userEvent.setup();
    renderLikes();

    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(20);
    });
    expect(screen.getByText('post-0')).toBeTruthy();
    expect(screen.queryByText('post-20')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => {
      expect(screen.getAllByRole('article')).toHaveLength(21);
    });
    expect(screen.getByText('post-20')).toBeTruthy();
  });

  it('keeps the other likes when one liked post is hidden', async () => {
    liked.posts = [
      { name: 'blocked', identifier: 'hidden-post', likedAt: 3 },
      { name: 'bob', identifier: 'visible-post', likedAt: 2 },
      { name: 'cara', identifier: 'another-post', likedAt: 1 },
    ];
    renderLikes();

    await waitFor(() => {
      expect(screen.getByText('visible-post')).toBeTruthy();
    });
    expect(screen.getByText('another-post')).toBeTruthy();
    const list = screen.getByTestId('profile-like-list');
    expect(list.querySelector(`:scope > [${HIDDEN_POST_MARKER}]`)).toBeNull();
    const hiddenRow = list.querySelector(`[${HIDDEN_POST_MARKER}]`)?.parentElement;
    expect(hiddenRow?.getAttribute('data-testid')).toBe('profile-like-row');
    expect(hiddenRow?.querySelector('article')).toBeNull();
  });
});
