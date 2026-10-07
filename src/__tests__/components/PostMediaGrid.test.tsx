import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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

import { LazyImage } from '../../components/LazyImage';
import { NewPostInput } from '../../components/NewPostInput';
import {
  MediaContainer,
  MediaGrid,
  mediaCellMinHeight,
} from '../../components/PostMediaGrid';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

// A tall meme with its text at the top and the bottom.
const TALL_MEME = '/arbitrary/IMAGE/Juan%20Qortal/tall-meme-grid';

/** The pictures of a post, as Post lays them out. */
function renderPostPictures(urls: string[]) {
  render(
    <ThemeProvider theme={createTheme()}>
      <MediaContainer>
        <MediaGrid count={urls.length} data-testid="grid">
          {urls.map((url, index) => (
            <LazyImage
              key={url}
              src={url}
              alt={`Media ${index + 1}`}
              minHeight={mediaCellMinHeight(urls.length)}
            />
          ))}
        </MediaGrid>
      </MediaContainer>
    </ThemeProvider>
  );
  const grid = screen.getByTestId('grid');
  return { grid, cell: grid.firstElementChild as HTMLElement };
}

function loadAs(image: HTMLElement, width: number, height: number) {
  Object.defineProperty(image, 'naturalWidth', { value: width });
  Object.defineProperty(image, 'naturalHeight', { value: height });
  fireEvent.load(image);
}

describe('MediaGrid', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows one picture whole in Hub, at its own shape as on a phone', () => {
    const { grid, cell } = renderPostPictures([TALL_MEME]);

    // No fixed box for the picture to be cut to.
    expect(['', 'none']).toContain(getComputedStyle(grid).maxHeight);
    expect(['', 'auto']).toContain(getComputedStyle(grid).gridAutoRows);
    expect(getComputedStyle(cell).height).toBe('auto');
    expect(getComputedStyle(cell).minHeight).toBe('0px');
    // Its space is held while it loads.
    expect(getComputedStyle(cell).aspectRatio).toBe('16/9');

    const image = screen.getByAltText('Media 1');
    loadAs(image, 600, 1800);

    // Then the picture sets the height, so its top and bottom stay in view.
    expect(getComputedStyle(cell).aspectRatio).toBe('auto');
    expect(getComputedStyle(image).height).toBe('auto');
    expect(getComputedStyle(image).display).toBe('block');
  });

  it('keeps several pictures in their grid', () => {
    const { grid, cell } = renderPostPictures([
      '/arbitrary/IMAGE/Juan%20Qortal/grid-photo-1',
      '/arbitrary/IMAGE/Juan%20Qortal/grid-photo-2',
    ]);

    expect(getComputedStyle(grid).gridAutoRows).toBe('200px');
    expect(getComputedStyle(grid).maxHeight).toBe('300px');
    expect(getComputedStyle(cell).height).toBe('100%');
    expect(getComputedStyle(cell).minHeight).toBe('200px');
    expect(getComputedStyle(screen.getByAltText('Media 1')).height).toBe(
      '100%'
    );
  });

  it('shows one picture in the composer as the post will', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:tall-meme');
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" onPost={vi.fn()} />
        </ThemeProvider>
      </Wrapper>
    );
    const meme = new File(['png'], 'meme.png', { type: 'image/png' });
    fireEvent.paste(screen.getByTestId('new-post-composer'), {
      clipboardData: { files: [meme], items: [], getData: () => '' },
    });

    const grid = screen.getByTestId('composer-image-grid').firstElementChild!;
    const cell = grid.firstElementChild!;
    expect(getComputedStyle(cell).height).toBe('auto');
    expect(getComputedStyle(cell).minHeight).toBe('0px');
    expect(getComputedStyle(cell.querySelector('img')!).height).toBe('auto');
  });
});
