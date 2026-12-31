import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ImageViewer } from '../../components/ImageViewer';
import { lockScreenOrientation } from '../../utils/screenOrientation';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';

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

function mockPhone() {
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

  it('fills the phone’s screen in Qortal GO while open', async () => {
    const restore = phoneInGo(['1000px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      renderViewer();
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
      cleanup();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, false])
      );
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('closes on Android Back in Qortal GO', () => {
    const restore = phoneInGo(['1000px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const { onClose } = renderViewer();
      goEndsFullScreen();
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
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

  it('keeps the post page back button on a phone and closes with it', () => {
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
    const { onClose } = renderViewer();
    const back = screen.getByRole('button', { name: 'Back' });
    fireEvent.pointerDown(back, { pointerId: 9 });
    fireEvent.pointerUp(back, { pointerId: 9 });
    expect(screen.queryByRole('button', { name: 'Close image' })).toBeNull();
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('keeps the photo count up on a phone without a tap', () => {
    mockPhone();
    renderViewer();
    expect(screen.getByText('1 / 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next image' })).toBeNull();
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('hides the back button and photo count on a phone while zoomed', () => {
    mockPhone();
    renderViewer();
    const stage = screen.getByTestId('image-reel').parentElement as HTMLElement;
    const doubleTap = (pointerId: number) => {
      for (let tap = 0; tap < 2; tap += 1) {
        fireEvent.pointerDown(stage, { pointerId, clientX: 100, clientY: 80 });
        fireEvent.pointerUp(stage, { pointerId, clientX: 100, clientY: 80 });
      }
    };

    doubleTap(1);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.queryByText('1 / 3')).toBeNull();

    doubleTap(2);
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('hides the back button and photo count on a phone during a pinch', () => {
    mockPhone();
    renderViewer();
    const stage = screen.getByTestId('image-reel').parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 100, clientY: 200 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 200, clientY: 200 });
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.queryByText('1 / 3')).toBeNull();

    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 200, clientY: 200 });
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('fades the back button and photo count on a phone left alone', () => {
    mockPhone();
    vi.useFakeTimers();
    renderViewer();
    const back = screen.getByRole('button', { name: 'Back' });
    const counter = screen.getByText('1 / 3').parentElement as HTMLElement;
    expect(back.getAttribute('data-idle')).toBe('false');

    act(() => vi.advanceTimersByTime(5000));
    expect(back.getAttribute('data-idle')).toBe('true');
    expect(counter.getAttribute('data-idle')).toBe('true');

    const stage = screen.getByTestId('image-reel').parentElement as HTMLElement;
    fireEvent.pointerDown(stage, { pointerId: 3, clientX: 200, clientY: 200 });
    expect(back.getAttribute('data-idle')).toBe('false');
    expect(counter.getAttribute('data-idle')).toBe('false');

    // Held fingers keep them up; the wait starts again once they lift.
    act(() => vi.advanceTimersByTime(6000));
    expect(back.getAttribute('data-idle')).toBe('false');
    fireEvent.pointerMove(stage, { pointerId: 3, clientX: 40, clientY: 200 });
    fireEvent.pointerUp(stage, { pointerId: 3, clientX: 40, clientY: 200 });
    act(() => vi.advanceTimersByTime(4999));
    expect(counter.getAttribute('data-idle')).toBe('false');
    act(() => vi.advanceTimersByTime(1));
    expect(counter.getAttribute('data-idle')).toBe('true');
    vi.useRealTimers();
    vi.mocked(window.matchMedia).mockRestore?.();
  });

  it('never fades the photo count on a computer', () => {
    vi.useFakeTimers();
    renderViewer();
    act(() => vi.advanceTimersByTime(10000));
    const counter = screen.getByText('1 / 3').parentElement as HTMLElement;
    expect(counter.getAttribute('data-idle')).toBe('false');
    vi.useRealTimers();
  });

  it('leaves the back button to phones', () => {
    renderViewer();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  function layOutPhoto(photo: HTMLElement) {
    // A 400 x 200 picture drawn at 800 x 400, from (100, 200).
    vi.spyOn(photo, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 200,
      right: 900,
      bottom: 600,
      width: 800,
      height: 400,
      x: 100,
      y: 200,
      toJSON: () => ({}),
    });
    Object.defineProperty(photo, 'naturalWidth', { value: 400 });
    Object.defineProperty(photo, 'naturalHeight', { value: 200 });
  }

  function clickStage(stage: HTMLElement, x: number, y: number) {
    fireEvent.pointerDown(stage, { pointerId: 4, clientX: x, clientY: y });
    fireEvent.pointerUp(stage, { pointerId: 4, clientX: x, clientY: y });
  }

  it('closes on a click on the black beside the photo', () => {
    const { onClose } = renderViewer();
    const photo = screen.getByAltText('Photo 1');
    layOutPhoto(photo);
    clickStage(stageFor(photo), 40, 400);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open on a click on the photo', () => {
    const { onClose } = renderViewer();
    const photo = screen.getByAltText('Photo 1');
    layOutPhoto(photo);
    clickStage(stageFor(photo), 500, 400);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open after a drag that ends beside the photo', () => {
    const { onClose } = renderViewer();
    const photo = screen.getByAltText('Photo 1');
    layOutPhoto(photo);
    const stage = stageFor(photo);
    fireEvent.pointerDown(stage, { pointerId: 5, clientX: 500, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 5, clientX: 40, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 5, clientX: 40, clientY: 400 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps a phone tap beside the photo for the controls', () => {
    mockPhone();
    const { onClose } = renderViewer();
    const photo = screen.getByAltText('Photo 1');
    layOutPhoto(photo);
    clickStage(stageFor(photo), 40, 400);
    expect(onClose).not.toHaveBeenCalled();
    vi.mocked(window.matchMedia).mockRestore?.();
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
