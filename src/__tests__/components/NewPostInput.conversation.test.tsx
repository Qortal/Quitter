import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));
vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));
vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));
vi.mock('../../utils/tqc1Qdn', () => ({
  countTqc1Comments: vi.fn(async () => 2),
  onTqc1ThreadChange: vi.fn(() => () => {}),
}));
vi.mock('../../utils/olderComments', () => ({
  countOlderComments: vi.fn(async () => 0),
}));

const SUBJECT = 'DOCUMENT:bob\nqblog_post_holiday';

// Any card with a Torq Standard thread: here, one for the blog post link.
vi.mock('../../components/CardEmbeds', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../components/CardEmbeds')>();
  const { Tqc1CommentsButton } = await import(
    '../../components/tqc1/Tqc1CommentsButton'
  );
  return {
    ...actual,
    CardEmbed: ({ url }: { url: string }) => (
      <div data-testid="card" data-url={url}>
        <Tqc1CommentsButton
          target={{ subject: SUBJECT, subjectPublisher: 'Bob', title: 'Holiday' }}
        />
      </div>
    ),
  };
});

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const LINK = 'qortal://APP/Q-Blog/Bob/blog/qblog_post_holiday';

function renderComposer(onPost: ReturnType<typeof vi.fn>, isReplying = false) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput
          userName="alice"
          onPost={onPost}
          isReplying={isReplying}
        />
      </ThemeProvider>
    </Wrapper>
  );
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = `Read this ${LINK}`;
  fireEvent.input(editor);
}

const posted = (onPost: ReturnType<typeof vi.fn>) =>
  onPost.mock.calls[0][0] as { conversation?: unknown };

describe('a pasted card brings its conversation into the post', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest =
      vi.fn(async () => null);
  });

  it('brings the card’s conversation in by itself', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    expect(
      await screen.findByRole('button', {
        name: '2 comments come with your post. Leave them out',
      })
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    expect(posted(onPost).conversation).toEqual({
      subject: SUBJECT,
      publisher: 'Bob',
    });
  });

  it('says so when the writer leaves the comments out', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    fireEvent.click(
      await screen.findByRole('button', {
        name: '2 comments come with your post. Leave them out',
      })
    );
    expect(
      screen.getByRole('button', { name: 'Bring 2 comments into your post' })
    ).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    // Null, so the post's link doesn't bring them in when it is read.
    expect(posted(onPost)).toHaveProperty('conversation', null);
  });

  it('offers no switch in a reply, where the card keeps its own comments', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost, true);
    await screen.findByTestId('card');
    expect(
      screen.queryByRole('button', { name: /into your post/ })
    ).toBeNull();
  });
});
