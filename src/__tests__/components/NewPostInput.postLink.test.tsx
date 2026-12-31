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

import { EMBED_DISMISS_NOTE } from '../../components/EmbedDismissButton';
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
    (globalThis as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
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

  it('turns a dismissed quote back into a text link', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost, true);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'qortal://APP/Torq/post/alice/POST_9';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByTestId('quoted-post-card')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove quoted post' }));

    await waitFor(() => {
      expect(screen.queryByTestId('quoted-post-card')).not.toBeInTheDocument();
    });
    expect(editor.textContent).toContain('qortal://APP/Torq/post/alice/POST_9');
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'qortal://APP/Torq/post/alice/POST_9',
          plainLinks: ['qortal://APP/Torq/post/alice/POST_9'],
          quotedPost: undefined,
        })
      );
    });
  });

  it.each([
    ['post', false],
    ['reply', true],
  ])(
    'embeds a Qortal channel link while composing a %s and keeps it as text after dismiss',
    async (_label, isReplying) => {
      const onPost = vi.fn().mockResolvedValue(undefined);
      renderComposer(onPost, isReplying);
      const editor = screen.getByTestId('new-post-composer');
      const link = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
      editor.textContent = link;
      fireEvent.input(editor);

      expect(await screen.findByTestId('qtube-channel-card')).toBeInTheDocument();
      await waitFor(() => {
        expect(editor.textContent || '').not.toContain('qortal://');
      });

      fireEvent.click(screen.getByRole('button', { name: EMBED_DISMISS_NOTE }));

      await waitFor(() => {
        expect(screen.queryByTestId('qtube-channel-card')).not.toBeInTheDocument();
      });
      expect(editor.textContent).toContain(link);

      fireEvent.click(screen.getByRole('button', { name: 'Post' }));
      await waitFor(() => {
        expect(onPost).toHaveBeenCalledWith(
          expect.objectContaining({
            text: link,
            plainLinks: [link],
          })
        );
      });
    }
  );

  it('lets a link kept as text be edited key by key without a card coming back', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const editor = screen.getByTestId('new-post-composer');
    const link = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
    editor.textContent = `Look ${link}`;
    fireEvent.input(editor);

    expect(await screen.findByTestId('qtube-channel-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: EMBED_DISMISS_NOTE }));
    await waitFor(() => {
      expect(
        screen.queryByTestId('qtube-channel-card')
      ).not.toBeInTheDocument();
    });
    // The link comes back on its own line under the words.
    const lead = (editor.textContent || '').slice(
      0,
      (editor.textContent || '').indexOf(link)
    );
    expect(lead.trim()).toBe('Look');

    // Take "/videos" off one letter at a time, then type "/shorts" back.
    const steps: string[] = [];
    for (let cut = 1; cut <= '/videos'.length; cut++) {
      steps.push(link.slice(0, link.length - cut));
    }
    const base = link.slice(0, link.length - '/videos'.length);
    for (let typed = 1; typed <= '/shorts'.length; typed++) {
      steps.push(base + '/shorts'.slice(0, typed));
    }
    for (const step of steps) {
      editor.textContent = `${lead}${step}`;
      fireEvent.input(editor);
      // Give the card effect its turn before checking nothing came back.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(
        screen.queryByTestId('qtube-channel-card')
      ).not.toBeInTheDocument();
      expect(editor.textContent).toBe(`${lead}${step}`);
    }

    const edited = `${base}/shorts`;
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: `${lead}${edited}`,
          plainLinks: [edited],
        })
      );
    });
  });

  it('publishes an embedded Qortal link with the post when the card stays', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost, true);
    const editor = screen.getByTestId('new-post-composer');
    const link = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
    editor.textContent = `Watch this\n\n${link}`;
    fireEvent.input(editor);

    expect(await screen.findByTestId('qtube-channel-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining(link),
          plainLinks: [],
        })
      );
    });
  });

  it('keeps text typed under an embed card under that card', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const editor = screen.getByTestId('new-post-composer');
    const link = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';
    editor.textContent = `Above the card\n\n${link}\n\nUnder the card`;
    fireEvent.input(editor);

    const below = await screen.findByTestId('composer-text-after-embed');
    expect(below).toHaveTextContent('Under the card');
    expect(editor.textContent || '').not.toContain('Under the card');
    expect(screen.getByRole('button', { name: EMBED_DISMISS_NOTE })).toBeInTheDocument();

    below.textContent = 'Under the card\nAnd another line';
    fireEvent.input(below);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: `Above the card\n\n${link}\n\nUnder the card\nAnd another line`,
          plainLinks: [],
        })
      );
    });
  });

  it("opens from Repost's Quote with the post attached and words added over it", async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    const link = {
      url: 'qortal://APP/Torq/post/alice/POST_9',
      name: 'alice',
      identifier: 'POST_9',
    };
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="bob" onPost={onPost} initialQuotedPost={link} />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.getByTestId('quoted-post-card')).toBeInTheDocument();
    expect(await screen.findByText('Hello from Alice')).toBeInTheDocument();
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'alice', identifier: 'POST_9' })
    );
    // Nothing written yet: it would go out as a plain repost.
    expect(screen.getByRole('button', { name: 'Repost' })).toBeEnabled();

    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'So true';
    fireEvent.input(editor);
    const post = await screen.findByRole('button', { name: 'Post' });
    fireEvent.click(post);

    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          quotedPost: link,
          text: expect.stringContaining('So true'),
        })
      );
    });
    expect(onPost.mock.calls[0][0].text).toContain(link.url);
  });
});
