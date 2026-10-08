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
  // As Post does: one picture says when its bottom is cut off.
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
              showCropHint={urls.length === 1}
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

  it('shows one picture whole on a phone unless extreme, and up to 9:16 on a wide screen', () => {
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

    // Then the picture sets the height. On a phone only an extreme one, past
    // 1:3, is stopped, at its middle.
    expect(getComputedStyle(cell).aspectRatio).toBe('auto');
    expect(getComputedStyle(image).height).toBe('auto');
    expect(getComputedStyle(image).maxHeight).toBe('300cqw');
    expect(getComputedStyle(image).objectPosition).toBe('center');
    expect(getComputedStyle(image).display).toBe('block');

    // Wider than a phone, it stops at 9:16 and shows its middle (jsdom does
    // not apply media queries, so read the rule).
    const wideRules = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules];
        } catch {
          return [];
        }
      })
      .filter(
        (rule): rule is CSSMediaRule =>
          rule instanceof CSSMediaRule &&
          rule.conditionText.includes('min-width: 1001px')
      )
      .map((rule) => rule.cssText)
      .join('\n');
    expect(wideRules).toContain('max-height: 178cqw');
    expect(wideRules).toContain('object-position: center');
  });

  it('says the rest of a tall picture is a tap away', () => {
    renderPostPictures([TALL_MEME]);
    const image = screen.getByAltText('Media 1');
    // Shown 600 wide and capped at 9:16, 1068 tall: most of 3600 is out of
    // view.
    Object.defineProperty(image, 'clientWidth', { value: 600 });
    Object.defineProperty(image, 'clientHeight', { value: 1068 });
    loadAs(image, 600, 3600);

    expect(screen.getByTestId('image-crop-hint')).toHaveTextContent(
      'Tap to see full image'
    );
  });

  it('says nothing of a phone screenshot, shown whole', () => {
    renderPostPictures(['/arbitrary/IMAGE/Juan%20Qortal/phone-screenshot']);
    const image = screen.getByAltText('Media 1');
    Object.defineProperty(image, 'clientWidth', { value: 600 });
    Object.defineProperty(image, 'clientHeight', { value: 1067 });
    loadAs(image, 1080, 1920);

    expect(screen.queryByTestId('image-crop-hint')).not.toBeInTheDocument();
  });

  it('says nothing of a picture shown whole', () => {
    renderPostPictures(['/arbitrary/IMAGE/Juan%20Qortal/wide-photo']);
    const image = screen.getByAltText('Media 1');
    Object.defineProperty(image, 'clientWidth', { value: 600 });
    Object.defineProperty(image, 'clientHeight', { value: 400 });
    loadAs(image, 1200, 800);

    expect(screen.queryByTestId('image-crop-hint')).not.toBeInTheDocument();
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
