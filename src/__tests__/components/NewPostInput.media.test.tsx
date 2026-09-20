import { describe, it, expect, vi, beforeEach } from 'vitest';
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

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { MAX_POST_IMAGES } from '../../constants/media';

function renderComposer() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" />
      </ThemeProvider>
    </Wrapper>
  );
}

function imageFile(name: string) {
  return new File(['fake-image'], name, { type: 'image/png' });
}

function addImages(files: File[]) {
  const input = document.querySelector(
    'input[type="file"][accept*="image"]'
  ) as HTMLInputElement;
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: files,
  });
  fireEvent.change(input);
}

describe('NewPostInput images', () => {
  beforeEach(() => {
    vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      (value) => `blob:${(value as File).name}`
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  it('lets the user add more than two images and rearrange them', () => {
    renderComposer();
    addImages([imageFile('one.png'), imageFile('two.png'), imageFile('three.png')]);

    expect(screen.getByAltText('one.png')).toBeInTheDocument();
    expect(screen.getByAltText('two.png')).toBeInTheDocument();
    expect(screen.getByAltText('three.png')).toBeInTheDocument();

    const first = screen.getByAltText('one.png');
    const third = screen.getByAltText('three.png');
    expect(
      first.compareDocumentPosition(third) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(screen.getAllByLabelText('Move image right')[0]);

    const reorderedFirst = screen.getByAltText('two.png');
    const moved = screen.getByAltText('one.png');
    expect(
      reorderedFirst.compareDocumentPosition(moved) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it(`stops at ${MAX_POST_IMAGES} images`, () => {
    renderComposer();
    addImages(
      Array.from({ length: MAX_POST_IMAGES }, (_, index) =>
        imageFile(`pic-${index}.png`)
      )
    );

    expect(screen.getByTitle(`Maximum ${MAX_POST_IMAGES} images per post`)).toBeDisabled();
    addImages([imageFile('too-many.png')]);
    expect(screen.queryByAltText('too-many.png')).not.toBeInTheDocument();
  });
});
