import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const showSuccess = vi.fn();

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: (...args: unknown[]) => showSuccess(...args),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({
    videosWithMetadata: [],
    isLoading: false,
  }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const qortalRequestMock = vi.fn();

function renderComposer(
  onPost?: (content: { text: string; quotedPost?: unknown }) => void,
  isReplying = false
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="bob" onPost={onPost} isReplying={isReplying} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput post link paste', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    qortalRequestMock.mockResolvedValue({
      text: 'Hello from Alice',
      timestamp: 1,
      name: 'alice',
    });
    (global as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
  });

  it('attaches a pasted Quitter post link as a quote preview', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'qortal://APP/Quitter/post/alice/POST_9';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'FETCH_QDN_RESOURCE',
        service: 'DOCUMENT',
        name: 'alice',
        identifier: 'POST_9',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('quoted-post-card')).toBeInTheDocument();
    });
    expect(screen.getByText('Hello from Alice')).toBeInTheDocument();
    expect(showSuccess).toHaveBeenCalledWith('Post attached');
    expect(editor.textContent).not.toContain('qortal://APP/Quitter');
    expect(screen.getByRole('button', { name: 'Repost' })).toBeEnabled();
  });

  it('publishes the attached post URL with the quote', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'qortal://APP/Torq/post/alice/POST_9';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Repost' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Repost' }));

    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'qortal://APP/Torq/post/alice/POST_9',
          quotedPost: {
            url: 'qortal://APP/Torq/post/alice/POST_9',
            name: 'alice',
            identifier: 'POST_9',
          },
        })
      );
    });
  });

  it('keeps a pasted post link as a reply instead of a root repost', async () => {
    renderComposer(undefined, true);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'qortal://APP/Quitter/post/alice/POST_9';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByTestId('quoted-post-card')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Repost' })).not.toBeInTheDocument();
  });
});
