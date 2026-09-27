import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ImageViewer } from '../../components/ImageViewer';
import { lockScreenOrientation } from '../../utils/screenOrientation';

vi.mock('../../utils/screenOrientation', () => ({
  lockScreenOrientation: vi.fn(),
}));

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
    authorName?: string;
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
        authorName={overrides.authorName}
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
    renderViewer({ index: 2, authorName: 'Alice' });

    fireEvent.click(screen.getByRole('button', { name: 'Save image' }));

    await waitFor(() => {
      expect(saveImageFromDataUrl).toHaveBeenCalledWith(
        images[2],
        'torq-photo-Alice-3.png'
      );
    });
  });

  it('zooms in from the toolbar', () => {
    renderViewer();
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    fireEvent.click(zoomIn);
    expect(screen.getByRole('button', { name: 'Zoom out' })).not.toBeDisabled();
    expect(
      Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))
    ).toBeGreaterThan(1);
  });

  it('closes from the X button after a pointer press', () => {
    const { onClose } = renderViewer();
    const close = screen.getByRole('button', { name: 'Close image' });
    fireEvent.pointerDown(close, { pointerId: 9, clientX: 12, clientY: 12 });
    fireEvent.pointerUp(close, { pointerId: 9, clientX: 12, clientY: 12 });
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalled();
  });

  function stageFor(photo: HTMLElement) {
    const stage = photo.closest('.image-stage');
    if (!(stage instanceof HTMLElement)) {
      throw new Error('image stage missing');
    }
    return stage;
  }

  it('zooms toward the cursor on wheel', async () => {
    renderViewer();
    const photo = screen.getByAltText('Photo 1');
    fireEvent.wheel(stageFor(photo), {
      deltaY: -180,
      clientX: 40,
      clientY: 40,
    });
    await waitFor(() => {
      expect(Number(photo.getAttribute('data-scale'))).toBeGreaterThan(1);
    });
  });

  it('zooms in when a touchpad pinch spreads and blocks page zoom', async () => {
    renderViewer();
    const photo = screen.getByAltText('Photo 1');
    const stage = stageFor(photo);
    const event = new WheelEvent('wheel', {
      deltaY: -90,
      ctrlKey: true,
      clientX: 80,
      clientY: 60,
      bubbles: true,
      cancelable: true,
    });
    stage.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => {
      expect(Number(photo.getAttribute('data-scale'))).toBeGreaterThan(1);
    });
  });

  it('slides to the next photo on a phone swipe', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('1000px') || query.includes('coarse'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }));
    vi.useFakeTimers();
    const { onIndexChange } = renderViewer({ index: 0 });
    const reel = screen.getByTestId('image-reel');
    const stage = reel.parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 4, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(stage, { pointerId: 4, clientX: 40, clientY: 200 });
    expect(reel.style.transform).toContain('-160px');
    fireEvent.pointerUp(stage, { pointerId: 4, clientX: 40, clientY: 200 });
    expect(onIndexChange).not.toHaveBeenCalled();
    expect(reel.style.transition).toContain('380ms');
    vi.advanceTimersByTime(380);
    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.queryByRole('button', { name: 'Close image' })).toBeNull();
    vi.useRealTimers();
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('shows phone controls only after a tap on the photo', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('1000px') || query.includes('coarse'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }));
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    renderViewer();
    expect(screen.queryByRole('button', { name: 'Close image' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next image' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save image' })).toBeNull();
    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(lockScreenOrientation).toHaveBeenCalledWith('portrait');

    const stage = screen.getByTestId('image-reel').parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 7, clientX: 120, clientY: 140 });
    fireEvent.pointerUp(stage, { pointerId: 7, clientX: 120, clientY: 140 });

    expect(screen.getByRole('button', { name: 'Close image' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next image' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save image' })).toBeTruthy();
    vi.mocked(window.matchMedia).mockRestore?.();
    delete (HTMLElement.prototype as { requestFullscreen?: unknown })
      .requestFullscreen;
  });

  it('double-taps to zoom in and back out', () => {
    renderViewer();
    const stage = screen.getByAltText('Photo 1').parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 80 });
    expect(
      Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))
    ).toBeGreaterThan(2);

    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 100, clientY: 80 });
    expect(
      Number(screen.getByAltText('Photo 1').getAttribute('data-scale'))
    ).toBe(1);
  });
});
