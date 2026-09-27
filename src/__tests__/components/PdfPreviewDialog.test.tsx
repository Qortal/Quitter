import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  const actual = await importOriginal<typeof import('../../utils/qdnAttachments')>();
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

const attachment = {
  name: 'PixelMage',
  service: 'FILE',
  identifier: 'qshare_file_book_7gJUg3',
  filename: 'book.pdf',
  mimeType: 'application/pdf',
  title: 'Pyramids',
};

function renderDialog() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <PdfPreviewDialog open attachment={attachment} onClose={() => undefined} />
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
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it('shows QDN fetch progress then a canvas reader, not an iframe', async () => {
    let resolveBlob: ((blob: Blob) => void) | undefined;
    fetchQdnBlob.mockImplementation(
      async (_n, _s, _i, _a, options?: { onProgress?: (p: { percent: number; ready: boolean; status: string }) => void }) => {
        options?.onProgress?.({ percent: 42, ready: false, status: 'DOWNLOADING' });
        return new Promise<Blob>((resolve) => {
          resolveBlob = resolve;
        });
      }
    );
    mockPdfDocument();

    renderDialog();
    expect(prefetchPdfJsWorker).toHaveBeenCalled();
    expect(await screen.findByText(/Fetching from QDN… 42%/)).toBeInTheDocument();
    expect(screen.getByLabelText('Fetching PDF from QDN')).toBeInTheDocument();

    resolveBlob?.(
      new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
        type: 'application/octet-stream',
      })
    );

    await waitFor(() => {
      expect(screen.getByTestId('pdf-preview-canvas')).toBeInTheDocument();
    });
    expect(screen.getByText('Page 1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prev' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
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
    fetchQdnBlob.mockRejectedValue(new Error('Could not load that file from QDN'));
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
});
