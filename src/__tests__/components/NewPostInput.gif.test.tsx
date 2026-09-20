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
  const actual = await vi.importActual<typeof import('../../utils/libraryGifs')>(
    '../../utils/libraryGifs'
  );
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
});
