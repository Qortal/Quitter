import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ImageViewer } from '../../components/ImageViewer';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../utils/saveImage', async () => {
  const actual = await vi.importActual<typeof import('../../utils/saveImage')>(
    '../../utils/saveImage'
  );
  return {
    ...actual,
    saveImageFromDataUrl: vi.fn().mockResolvedValue(undefined),
  };
});

import { saveImageFromDataUrl } from '../../utils/saveImage';

const images = [
  'data:image/jpeg;base64,one',
  'data:image/jpeg;base64,two',
  'data:image/png;base64,three',
];

function renderViewer(
  overrides: {
    index?: number;
    onClose?: ReturnType<typeof vi.fn>;
    onIndexChange?: ReturnType<typeof vi.fn>;
  } = {}
) {
  const onClose = overrides.onClose ?? vi.fn();
  const onIndexChange = overrides.onIndexChange ?? vi.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <ImageViewer
        open
        images={images}
        index={overrides.index ?? 0}
        onClose={onClose}
        onIndexChange={onIndexChange}
      />
    </ThemeProvider>
  );
  return { onClose, onIndexChange };
}

describe('ImageViewer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('moves to the next and previous photo', () => {
    const { onIndexChange } = renderViewer({ index: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Next image' }));
    expect(onIndexChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: 'Previous image' }));
    expect(onIndexChange).toHaveBeenCalledWith(0);
  });

  it('saves the current photo from the download icon', async () => {
    renderViewer({ index: 2 });

    fireEvent.click(screen.getByRole('button', { name: 'Save image' }));

    await waitFor(() => {
      expect(saveImageFromDataUrl).toHaveBeenCalledWith(
        images[2],
        'torq-photo-3.png'
      );
    });
  });

  it('zooms in from the toolbar', () => {
    renderViewer();
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    fireEvent.click(zoomIn);
    expect(screen.getByRole('button', { name: 'Zoom out' })).not.toBeDisabled();
    expect(Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))).toBeGreaterThan(1);
  });

  it('closes from the X button after a pointer press', () => {
    const { onClose } = renderViewer();
    const close = screen.getByRole('button', { name: 'Close image' });
    fireEvent.pointerDown(close, { pointerId: 9, clientX: 12, clientY: 12 });
    fireEvent.pointerUp(close, { pointerId: 9, clientX: 12, clientY: 12 });
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalled();
  });

  it('zooms toward the cursor on wheel', async () => {
    renderViewer();
    const photo = screen.getByAltText('Photo 1');
    fireEvent.wheel(window, {
      deltaY: -180,
      clientX: 40,
      clientY: 40,
    });
    await waitFor(() => {
      expect(Number(photo.getAttribute('data-scale'))).toBeGreaterThan(1);
    });
  });

  it('zooms with a ctrl-wheel touchpad pinch', async () => {
    renderViewer();
    const photo = screen.getByAltText('Photo 1');
    fireEvent.wheel(window, {
      deltaY: -90,
      ctrlKey: true,
      clientX: 80,
      clientY: 60,
    });
    await waitFor(() => {
      expect(Number(photo.getAttribute('data-scale'))).toBeGreaterThan(1);
    });
  });

  it('double-taps to zoom in and back out', () => {
    renderViewer();
    const stage = screen.getByAltText('Photo 1').parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    expect(Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))).toBeGreaterThan(2);

    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    expect(Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))).toBe(1);
  });
});
