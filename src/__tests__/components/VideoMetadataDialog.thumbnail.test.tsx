import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { showError } from 'qapp-core';
import { VideoMetadataDialog } from '../../components/VideoMetadataDialog';
import { compressImage } from '../../utils/videoUtils';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

vi.mock('qapp-core', () => ({ showError: vi.fn() }));

vi.mock('../../utils/videoUtils', () => ({
  generateVideoExtracts: vi.fn(async () => ({ duration: 12, extracts: [] })),
  compressImage: vi.fn(),
}));

vi.mock('../../components/common/TextEditor', () => ({
  TextEditor: () => null,
}));

afterEach(() => {
  vi.mocked(showError).mockClear();
  vi.mocked(compressImage).mockReset();
  clearErrorLog();
});

function renderDialog() {
  render(
    <ThemeProvider theme={createTheme()}>
      <VideoMetadataDialog
        open
        videoFile={new File(['video'], 'clip.mp4', { type: 'video/mp4' })}
        videoPreview={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    </ThemeProvider>
  );
  return document.querySelector<HTMLInputElement>('input[type="file"]')!;
}

describe('a custom video thumbnail', () => {
  it("says so when the image can't be used", async () => {
    vi.mocked(compressImage).mockRejectedValue(new Error('Image load error'));
    const input = renderDialog();

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'cover.png', { type: 'image/png' })] },
    });

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Couldn't use that image. Try another one."
      )
    );
    expect(getErrorLog()).toEqual([
      expect.objectContaining({
        source: 'Video thumbnail',
        message: 'Image load error',
      }),
    ]);
  });

  it('uses an image that works, quietly', async () => {
    vi.mocked(compressImage).mockResolvedValue('data:image/webp;base64,AAAA');
    const input = renderDialog();

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'cover.png', { type: 'image/png' })] },
    });

    await waitFor(() =>
      expect(
        document.querySelector('img[src="data:image/webp;base64,AAAA"]')
      ).not.toBeNull()
    );
    expect(showError).not.toHaveBeenCalled();
  });
});
