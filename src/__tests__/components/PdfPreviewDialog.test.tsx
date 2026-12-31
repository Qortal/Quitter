import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const fetchQdnBlob = vi.hoisted(() => vi.fn());
const loadPdfJs = vi.hoisted(() => vi.fn());
const prefetchPdfJsWorker = vi.hoisted(() => vi.fn());

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../utils/saveQdnFile', () => ({
  saveQdnFile: vi.fn(),
}));

vi.mock('../../utils/qdnAttachments', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/qdnAttachments')>();
  return {
    ...actual,
    fetchQdnBlob,
  };
});

vi.mock('../../utils/pdfJsHub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/pdfJsHub')>();
  return {
    ...actual,
    loadPdfJs,
    prefetchPdfJsWorker,
    resetPdfjsMainThreadHandlerCache: vi.fn(),
  };
});

import { PdfPreviewDialog } from '../../components/PdfPreviewDialog';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';

const attachment = {
  name: 'PixelMage',
  service: 'FILE',
  identifier: 'qshare_file_book_7gJUg3',
  filename: 'book.pdf',
  mimeType: 'application/pdf',
  title: 'Pyramids',
};

function renderDialog(onClose: () => void = () => undefined) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <PdfPreviewDialog open attachment={attachment} onClose={onClose} />
    </ThemeProvider>
  );
}

function mockPdfDocument(pages = 2) {
  loadPdfJs.mockResolvedValue({
    GlobalWorkerOptions: { workerPort: null },
    getDocument: () => ({
      onProgress: undefined,
      destroy: vi.fn(),
      promise: Promise.resolve({
        numPages: pages,
        destroy: vi.fn(),
        getPage: async () => ({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 400 * scale,
            height: 500 * scale,
          }),
          render: () => ({
            promise: Promise.resolve(),
            cancel: vi.fn(),
          }),
        }),
      }),
    }),
  });
}

describe('PdfPreviewDialog', () => {
  beforeEach(() => {
    fetchQdnBlob.mockReset();
    loadPdfJs.mockReset();
    prefetchPdfJsWorker.mockReset();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      getImageData: () => ({ data: new Uint8ClampedArray(16) }),
      putImageData: vi.fn(),
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (document.documentElement as { requestFullscreen?: unknown })
      .requestFullscreen;
  });

  it('shows QDN fetch progress then a canvas reader, not an iframe', async () => {
    let resolveBlob: ((blob: Blob) => void) | undefined;
    fetchQdnBlob.mockImplementation(
      async (
        _n,
        _s,
        _i,
        _a,
        options?: {
          onProgress?: (p: {
            percent: number;
            ready: boolean;
            status: string;
          }) => void;
        }
      ) => {
        options?.onProgress?.({
          percent: 42,
          ready: false,
          status: 'DOWNLOADING',
        });
        return new Promise<Blob>((resolve) => {
          resolveBlob = resolve;
        });
      }
    );
    mockPdfDocument();

    renderDialog();
    expect(prefetchPdfJsWorker).toHaveBeenCalled();
    expect(
      await screen.findByText(/Fetching from QDN… 42%/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Fetching PDF from QDN')).toBeInTheDocument();

    resolveBlob?.(
      new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
        type: 'application/octet-stream',
      })
    );

    await waitFor(() => {
      expect(screen.getByTestId('pdf-preview-canvas')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Page 1 of 2')).toHaveTextContent('1 / 2');
    expect(
      screen.getByRole('button', { name: 'Previous page' })
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.queryByTitle('PDF preview')).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(fetchQdnBlob).toHaveBeenCalledWith(
      'PixelMage',
      'FILE',
      'qshare_file_book_7gJUg3',
      expect.objectContaining({ mimeType: 'application/pdf' }),
      expect.objectContaining({ onProgress: expect.any(Function) })
    );
  });

  it('shows retry when QDN fetch fails', async () => {
    fetchQdnBlob.mockRejectedValue(
      new Error('Could not load that file from QDN')
    );
    renderDialog();
    expect(
      await screen.findByText('Could not load that file from QDN')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    fetchQdnBlob.mockResolvedValue(
      new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
        type: 'application/pdf',
      })
    );
    mockPdfDocument(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(fetchQdnBlob).toHaveBeenCalledTimes(2);
    });
  });

  it('opens full screen reading with the controls floating over the page', async () => {
    fetchQdnBlob.mockResolvedValue(pdfBlob());
    mockPdfDocument(3);
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });

    renderDialog();
    await screen.findByTestId('pdf-preview-canvas');
    expect(screen.getByText('Pyramids')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));

    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(screen.queryByText('Pyramids')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.getByRole('toolbar')).toHaveAttribute('data-shown', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }));
    expect(screen.getByText('Pyramids')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
  });

  it('fills the phone’s screen in Qortal GO while a PDF is open', async () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      fetchQdnBlob.mockResolvedValue(pdfBlob());
      mockPdfDocument(1);
      const view = renderDialog();
      await screen.findByTestId('pdf-preview-canvas');
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
      view.unmount();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, false])
      );
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('leaves reading, then closes, on Android Back in Qortal GO', async () => {
    const restore = phoneInGo(['600px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      fetchQdnBlob.mockResolvedValue(pdfBlob());
      mockPdfDocument(1);
      const onClose = vi.fn();
      renderDialog(onClose);
      await screen.findByTestId('pdf-preview-canvas');
      fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
      expect(screen.queryByText('Pyramids')).toBeNull();

      goEndsFullScreen();
      expect(screen.getByText('Pyramids')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, true])
      );

      goEndsFullScreen();
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('stays in the app on a phone instead of asking for browser fullscreen', async () => {
    mockPhone();
    fetchQdnBlob.mockResolvedValue(pdfBlob());
    mockPdfDocument(2);
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });

    renderDialog();
    await screen.findByTestId('pdf-preview-canvas');
    // Save and Close sit in the title row as icons; no footer buttons.
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Close preview' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(screen.queryByText('Pyramids')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Exit full screen' })
    ).toBeInTheDocument();
  });

  it('zooms with a two-finger pinch and a double tap', async () => {
    fetchQdnBlob.mockResolvedValue(pdfBlob());
    mockPdfDocument(2);
    renderDialog();
    const stage = await screen.findByTestId('pdf-preview-stage');
    expect(screen.getByLabelText('Zoom 100%')).toBeInTheDocument();

    fireEvent.touchStart(stage, {
      touches: [
        { clientX: 100, clientY: 200 },
        { clientX: 140, clientY: 200 },
      ],
    });
    fireEvent.touchMove(stage, {
      touches: [
        { clientX: 60, clientY: 200 },
        { clientX: 140, clientY: 200 },
      ],
    });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [] });
    expect(await screen.findByText('200%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Fit page width' }));
    expect(await screen.findByText('100%')).toBeInTheDocument();

    const tap = () => {
      fireEvent.touchStart(stage, { touches: [{ clientX: 50, clientY: 60 }] });
      fireEvent.touchEnd(stage, {
        touches: [],
        changedTouches: [{ clientX: 50, clientY: 60 }],
      });
    };
    tap();
    tap();
    expect(await screen.findByText('200%')).toBeInTheDocument();
  });

  it('turns the page with a sideways swipe and the arrow keys', async () => {
    fetchQdnBlob.mockResolvedValue(pdfBlob());
    mockPdfDocument(3);
    renderDialog();
    const stage = await screen.findByTestId('pdf-preview-stage');

    fireEvent.touchStart(stage, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchEnd(stage, {
      touches: [],
      changedTouches: [{ clientX: 120, clientY: 210 }],
    });
    expect(screen.getByLabelText('Page 2 of 3')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByLabelText('Page 3 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByLabelText('Page 2 of 3')).toBeInTheDocument();
  });

  it('picks the page theme from a compact menu', async () => {
    fetchQdnBlob.mockResolvedValue(pdfBlob());
    mockPdfDocument(1);
    renderDialog();
    await screen.findByTestId('pdf-preview-canvas');

    fireEvent.click(screen.getByRole('button', { name: 'Theme: Dim' }));
    fireEvent.click(
      await screen.findByRole('menuitemradio', { name: /Smart/ })
    );
    await act(async () => undefined);
    expect(
      screen.getByRole('button', { name: 'Theme: Smart' })
    ).toBeInTheDocument();
  });
});

function pdfBlob() {
  return new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
    type: 'application/pdf',
  });
}

function mockPhone() {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query.includes('600px') || query.includes('coarse'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  }));
}
