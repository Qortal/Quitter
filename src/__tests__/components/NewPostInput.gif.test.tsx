import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../components/GifImage', () => ({
  GifImage: ({ gif }: { gif: { identifier: string } }) => (
    <img alt={`gif-${gif.identifier}`} src={`/gifs/${gif.identifier}`} />
  ),
  GifViewportContext: {
    Provider: ({ children }: { children: unknown }) => children,
  },
}));

vi.mock('../../utils/libraryGifs', async () => {
  const actual = await vi.importActual<
    typeof import('../../utils/libraryGifs')
  >('../../utils/libraryGifs');
  return {
    ...actual,
    getLibraryGifCatalog: vi.fn(async () => [
      {
        name: 'Alice',
        identifier: 'gif-dance1',
        service: 'IMAGE',
        description: 'dance happy',
      },
    ]),
  };
});

import { NewPostInput } from '../../components/NewPostInput';
import { createLibraryGifAttachment } from '../../utils/libraryGifs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(onPost: (content: unknown) => void = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput GIFs', () => {
  beforeEach(() => {
    vi.spyOn(window, 'alert').mockImplementation(() => undefined);
  });

  it('attaches a library GIF from the picker', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);

    fireEvent.click(screen.getByLabelText('Add GIF'));
    const tile = await screen.findByLabelText('GIF dance happy');
    fireEvent.click(tile);

    await waitFor(() => {
      expect(screen.getByAltText('gif-gif-dance1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [
          expect.objectContaining({
            type: 'gif',
            libraryGif: expect.objectContaining({
              identifier: 'gif-dance1',
              name: 'Alice',
              libraryGif: true,
            }),
          }),
        ],
      })
    );
  });

  it('removes one of two GIFs while editing a post', () => {
    const onPost = vi.fn();
    const gif = (identifier: string) =>
      createLibraryGifAttachment({
        name: 'Alice',
        identifier,
        service: 'IMAGE',
      });
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput
            userName="alice"
            onPost={onPost}
            isEditing
            initialText="Someone: asks about crypto"
            initialMedia={[gif('gif-jordan'), gif('gif-picard')]}
          />
        </ThemeProvider>
      </Wrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove gif 1' }));
    expect(screen.queryByAltText('gif-gif-jordan')).not.toBeInTheDocument();
    expect(screen.getByAltText('gif-gif-picard')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Post|Save/ }));
    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [
          expect.objectContaining({
            type: 'gif',
            libraryGif: expect.objectContaining({ identifier: 'gif-picard' }),
          }),
        ],
      })
    );
  });

  it('turns a pasted Q-MEME link into a meme tile and publishes its link', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const meme =
      'qortal://use-embed/IMAGE?name=IronFixXxeR&identifier=meme-9233bb012bd1&service=IMAGE&mimeType=image%2Fjpeg&timestamp=1790974180529';
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = `lol ${meme}`;
    fireEvent.input(editor);

    const tile = await screen.findByAltText('Meme');
    expect(tile.getAttribute('src')).toBe(
      '/arbitrary/IMAGE/IronFixXxeR/meme-9233bb012bd1'
    );
    expect(editor.textContent).not.toContain('qortal://');

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'lol',
          media: [
            expect.objectContaining({
              type: 'gif',
              sourceUrl: meme,
              qdnImage: expect.objectContaining({
                name: 'IronFixXxeR',
                identifier: 'meme-9233bb012bd1',
              }),
            }),
          ],
        })
      );
    });
  });

  it('drops a closed meme tile and attaches it again when re-pasted', async () => {
    renderComposer();
    const meme =
      'qortal://use-embed/IMAGE?name=IronFixXxeR&identifier=meme-9233bb012bd1&service=IMAGE';
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = meme;
    fireEvent.input(editor);

    await screen.findByAltText('Meme');
    fireEvent.click(screen.getByLabelText('Remove gif 1'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByAltText('Meme')).toBeNull();
    expect(editor.textContent).not.toContain('qortal://');

    // Pasting the same link again attaches it again.
    editor.textContent = meme;
    fireEvent.input(editor);
    await screen.findByAltText('Meme');
    expect(editor.textContent).not.toContain('qortal://');
  });
});
