import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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
    videosWithMetadata: [
      {
        metadataIdentifier: 'qtube_vid_hello_abc_metadata',
        metadataName: 'Alice',
        metadata: {
          title: 'Hello from Q-Tube',
          videoImage: 'data:image/png;base64,abc',
        },
        videoUrl: '/arbitrary/VIDEO/Alice/qtube_vid_hello_abc',
      },
    ],
    isLoading: false,
  }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const qortalRequestMock = vi.fn();

function renderComposer(
  onPost?: (content: { text: string; plainLinks?: string[] }) => void,
  isReplying = false
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput
          userName="bob"
          onPost={onPost}
          isReplying={isReplying}
        />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput Q-Tube paste', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    qortalRequestMock.mockResolvedValue({
      videoReference: {
        name: 'Alice',
        identifier: 'qtube_vid_hello_abc',
        service: 'VIDEO',
      },
      title: 'Hello from Q-Tube',
    });
    (global as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
  });

  it('embeds a pasted Q-Tube link as a playable video attachment', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'Watch qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'FETCH_QDN_RESOURCE',
        name: 'Alice',
        service: 'DOCUMENT',
        identifier: 'qtube_vid_hello_abc_metadata',
      });
    });

    await waitFor(() => {
      expect(screen.getByAltText('Hello from Q-Tube')).toBeInTheDocument();
    });
    expect(showSuccess).toHaveBeenCalledWith('Q-Tube video attached');
    expect(editor.textContent).not.toContain('qortal://APP/Q-Tube');
  });

  it('embeds the public Q-Tube copy-link format', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'qortal://APP/Q-Tube/video/JonahQ/qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'FETCH_QDN_RESOURCE',
        name: 'JonahQ',
        service: 'DOCUMENT',
        identifier:
          'qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata',
      });
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Remove video 1')).toBeInTheDocument();
    });
    expect(showSuccess).toHaveBeenCalledWith('Q-Tube video attached');
  });

  it('keeps a blue Q-Tube link when the embed is closed before publish', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    const url =
      'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    editor.textContent = `Watch ${url}`;
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByAltText('Hello from Q-Tube')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByLabelText('Remove video 1'));

    expect(screen.queryByAltText('Hello from Q-Tube')).toBeNull();
    expect(editor.textContent).toContain(url);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByAltText('Hello from Q-Tube')).toBeNull();
    expect(editor.textContent).toContain(url);
  });

  it('publishes a dismissed video as a text link from a reply', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost, true);
    const editor = screen.getByTestId('new-post-composer');
    const url =
      'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    editor.textContent = url;
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByLabelText('Remove video 1')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByLabelText('Remove video 1'));

    await waitFor(() => {
      expect(editor.textContent).toContain(url);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: url,
          plainLinks: [url],
          media: [],
        })
      );
    });
  });

  const dialogPostButton = () => {
    const buttons = screen.getAllByRole('button', { name: 'Post' });
    return buttons[buttons.length - 1];
  };

  async function attachAndPublish() {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'Watch qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    fireEvent.input(editor);
    await waitFor(() => {
      expect(screen.getByLabelText('Remove video 1')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await screen.findByRole('dialog', {
      name: 'How should this Q-Tube video appear?',
    });
    return onPost;
  }

  it('asks how to show a linked Q-Tube video and publishes the card choice', async () => {
    localStorage.removeItem('torq-qtube-share-display');
    const onPost = await attachAndPublish();

    expect(onPost).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', {
      name: 'How should this Q-Tube video appear?',
    });
    expect(within(dialog).getByText('Hello from Q-Tube')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Video card/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );

    fireEvent.click(dialogPostButton());
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    const [content] = onPost.mock.calls[0] as [
      { media: Array<{ existingVideo?: Record<string, unknown> }> },
    ];
    expect(content.media[0].existingVideo).toMatchObject({
      name: 'Alice',
      identifier: 'qtube_vid_hello_abc_metadata',
      display: 'card',
    });
    expect(localStorage.getItem('torq-qtube-share-display')).toBe('card');
  });

  it('publishes only the player when Just the video is chosen', async () => {
    const onPost = await attachAndPublish();

    fireEvent.click(screen.getByRole('radio', { name: /Just the video/ }));
    fireEvent.click(dialogPostButton());
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    const [content] = onPost.mock.calls[0] as [
      { media: Array<{ existingVideo?: Record<string, unknown> }> },
    ];
    expect(content.media[0].existingVideo).not.toHaveProperty('display');
    expect(localStorage.getItem('torq-qtube-share-display')).toBe('video');
  });

  it('keeps the draft when the Q-Tube choice is cancelled', async () => {
    const onPost = await attachAndPublish();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', {
          name: 'How should this Q-Tube video appear?',
        })
      ).toBeNull();
    });
    expect(onPost).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Remove video 1')).toBeInTheDocument();
  });
});
