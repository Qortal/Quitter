import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false, getMediaInfo: async () => null }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

// Torq was published again while it stayed open: the video details dialog
// (and the editor it loads) are gone.
vi.mock('../../components/common/TextEditor', () => {
  throw new TypeError(
    'Failed to fetch dynamically imported module: /assets/VideoMetadataDialog-old.js'
  );
});

import { showError } from 'qapp-core';
import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { HUB_VIDEO_ACCEPT } from '../../utils/videoPlayback';

describe('NewPostInput video details download', () => {
  it('drops the video but keeps the composer and its draft', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clip');
    const revoke = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined);
    const Wrapper = jotaiWrapper(createTestStore());
    const { container } = render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'A draft worth keeping';
    fireEvent.input(editor);

    const input = container.querySelector(
      `input[type="file"][accept="${HUB_VIDEO_ACCEPT}"]`
    ) as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File(['video'], 'clip.mp4', { type: 'video/mp4' })],
    });
    fireEvent.change(input);

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Video details could not load. Reload Torq to add a video.'
      )
    );
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:clip'));
    expect(showError).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent(
      'A draft worth keeping'
    );
  });
});
