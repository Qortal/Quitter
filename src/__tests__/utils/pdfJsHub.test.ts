import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('pdfjs-dist/build/pdf.worker.mjs', () => ({
  WorkerMessageHandler: { id: 'fake-handler' },
}));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerPort: null },
  getDocument: vi.fn(),
}));

import {
  copyPdfBytes,
  loadPdfJs,
  resetPdfjsMainThreadHandlerCache,
} from '../../utils/pdfJsHub';

describe('pdfJsHub', () => {
  beforeEach(() => {
    resetPdfjsMainThreadHandlerCache();
    delete (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker;
  });

  it('copies PDF bytes so the source buffer is not detached', () => {
    const source = new Uint8Array([1, 2, 3]).buffer;
    const copy = copyPdfBytes(source);
    expect(copy).toEqual(new Uint8Array([1, 2, 3]));
    expect(copy.buffer).not.toBe(source);
  });

  it('installs the main-thread WorkerMessageHandler for Hub', async () => {
    await loadPdfJs();
    expect(
      (globalThis as { pdfjsWorker?: { WorkerMessageHandler?: { id: string } } })
        .pdfjsWorker?.WorkerMessageHandler
    ).toEqual({ id: 'fake-handler' });
  });
});
