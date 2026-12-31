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
    videosWithMetadata: [
      {
        metadataIdentifier: 'qtube_vid_hello_abc_metadata',
        metadataName: 'Alice',
        metadata: {
          title: 'Hello from Q-Tube',
          videoImage: 'data:image/png;base64,abc',
          fullDescription: 'A walk by the sea',
          videoReference: {
            name: 'Alice',
            identifier: 'qtube_vid_hello_abc',
            service: 'VIDEO',
          },
        },
        videoUrl: '/arbitrary/VIDEO/Alice/qtube_vid_hello_abc',
      },
    ],
    isLoading: false,
  }),
}));

// The card and the player have their own tests; here, which one shows.
vi.mock('../../components/QTubeVideoCard', () => ({
  LocalVideo: () => null,
  QTubeVideoCard: ({
    metadata,
    preview,
    onDismiss,
    dismissLabel,
  }: {
    metadata: { title: string; fullDescription?: string };
    preview?: boolean;
    onDismiss?: () => void;
    dismissLabel?: string;
  }) => (
    <div data-testid="qtube-video-card" data-preview={String(preview)}>
      {metadata.title} {metadata.fullDescription}
      <button type="button" aria-label={dismissLabel} onClick={onDismiss} />
    </div>
  ),
}));

vi.mock('../../components/InlinePostVideo', () => ({
  InlinePostVideo: ({ title }: { title: string }) => (
    <div data-testid="inline-video">{title}</div>
  ),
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
        <NewPostInput userName="bob" onPost={onPost} isReplying={isReplying} />
      </ThemeProvider>
    </Wrapper>
  );
}

const REMOVE_LINKED = 'Remove the video. Its link stays in your text.';

describe('NewPostInput Q-Tube paste', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('torq-qtube-share-display');
    qortalRequestMock.mockResolvedValue({
      videoReference: {
        name: 'Alice',
        identifier: 'qtube_vid_hello_abc',
        service: 'VIDEO',
      },
      title: 'Hello from Q-Tube',
    });
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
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

    // Shown as the post will show it: the card, its description and all.
    const card = await screen.findByTestId('qtube-video-card');
    expect(card).toHaveTextContent('Hello from Q-Tube A walk by the sea');
    expect(card).toHaveAttribute('data-preview', 'true');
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
        identifier: 'qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata',
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId('composer-video')).toBeInTheDocument();
    });
    expect(showSuccess).toHaveBeenCalledWith('Q-Tube video attached');
  });

  it('keeps a blue Q-Tube link when the embed is closed before publish', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    const url = 'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    editor.textContent = `Watch ${url}`;
    fireEvent.input(editor);

    await screen.findByTestId('qtube-video-card');
    fireEvent.click(screen.getByLabelText(REMOVE_LINKED));

    expect(screen.queryByTestId('composer-video')).toBeNull();
    expect(editor.textContent).toContain(url);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('composer-video')).toBeNull();
    expect(editor.textContent).toContain(url);
  });

  it('publishes a dismissed video as a text link from a reply', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost, true);
    const editor = screen.getByTestId('new-post-composer');
    const url = 'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    editor.textContent = url;
    fireEvent.input(editor);

    await screen.findByTestId('qtube-video-card');
    fireEvent.click(screen.getByLabelText(REMOVE_LINKED));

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

  async function attach() {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'Watch qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    fireEvent.input(editor);
    await screen.findByTestId('composer-video');
    return onPost;
  }

  function publishedVideo(onPost: ReturnType<typeof vi.fn>) {
    const [content] = onPost.mock.calls[0] as [
      { media: Array<{ existingVideo?: Record<string, unknown> }> },
    ];
    return content.media[0].existingVideo;
  }

  it('shows a linked Q-Tube video as its card and publishes that, no questions', async () => {
    const onPost = await attach();

    expect(screen.getByRole('button', { name: 'With comments & likes' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(publishedVideo(onPost)).toMatchObject({
      name: 'Alice',
      identifier: 'qtube_vid_hello_abc_metadata',
      display: 'card',
    });
  });

  it('switches to just the video, shows the player, and publishes that', async () => {
    const onPost = await attach();

    fireEvent.click(screen.getByRole('button', { name: 'Just the video' }));
    expect(screen.queryByTestId('qtube-video-card')).toBeNull();
    expect(screen.getByTestId('inline-video')).toHaveTextContent(
      'Hello from Q-Tube'
    );
    expect(localStorage.getItem('torq-qtube-share-display')).toBe('video');

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalledTimes(1));
    expect(publishedVideo(onPost)).not.toHaveProperty('display');
  });

  it('starts the next video the way the last one was shown', async () => {
    localStorage.setItem('torq-qtube-share-display', 'video');
    await attach();

    expect(
      screen.getByRole('button', { name: 'Just the video' })
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('inline-video')).toBeInTheDocument();
  });
});
