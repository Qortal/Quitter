/**
 * Hub-safe pdf.js bootstrap, matching Qortal Web Builder Folders.
 *
 * PDF.js normally parses in a Web Worker. Hub `/render/APP/...` 503s a lazy
 * `pdf.worker-*.js` fetch, and Hub/WebView can break the worker channel so
 * `getDocument` hangs until timeout.
 *
 * The worker module is imported with PDF.js itself (pdfJsEngine.ts), which
 * loads with the first PDF. When `globalThis.pdfjsWorker.WorkerMessageHandler`
 * is set, PDF.js uses a main-thread fake worker and does not call
 * `new Worker(...)`.
 */

import { failedModuleUrl } from './staleChunks';

export type PdfJsLib = {
  GlobalWorkerOptions: { workerPort: Worker | null };
  /** Operator codes, for reading a page's drawing commands. */
  OPS: Record<string, number>;
  getDocument: (src: {
    data: Uint8Array;
    disableStream?: boolean;
    disableAutoFetch?: boolean;
    useWorkerFetch?: boolean;
    isOffscreenCanvasSupported?: boolean;
  }) => PdfJsLoadingTask;
};

export type PdfJsLoadingTask = {
  onProgress?: (progress: { loaded: number; total: number }) => void;
  destroy?: () => void;
  promise: Promise<PdfJsDocument>;
};

export type PdfJsDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPage>;
  destroy: () => void;
};

export type PdfJsViewport = {
  width: number;
  height: number;
  /** Page space to canvas pixels. */
  transform: number[];
};

export type PdfJsPage = {
  getViewport: (opts: { scale: number }) => PdfJsViewport;
  getOperatorList: () => Promise<{
    fnArray: ArrayLike<number>;
    argsArray: ArrayLike<unknown>;
  }>;
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void>; cancel?: () => void };
};

let primeMainThreadHandlerPromise: Promise<void> | null = null;
let pdfjsMod: PdfJsLib | null = null;
let engine: Promise<typeof import('./pdfJsEngine')> | null = null;
let failedEngineUrl: string | null = null;

function importEngine(): Promise<typeof import('./pdfJsEngine')> {
  if (!failedEngineUrl) return import('./pdfJsEngine');
  // The browser remembers a module file that failed (Hub's node can fail the
  // first download of a big file) and fails every later import of it at
  // once, so another try asks under a new address.
  return import(/* @vite-ignore */ `${failedEngineUrl}?retry=${Date.now()}`);
}

/** A failed download is tried once more at once, then on Retry. */
function loadEngine(): Promise<typeof import('./pdfJsEngine')> {
  if (!engine) {
    engine = importEngine()
      .catch(async (error: unknown) => {
        const url = failedModuleUrl(error);
        if (!url) throw error;
        failedEngineUrl = url;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return importEngine();
      })
      .catch((error: unknown) => {
        engine = null;
        failedEngineUrl = failedModuleUrl(error) ?? failedEngineUrl;
        throw error;
      });
  }
  return engine;
}

async function installMainThreadHandler(): Promise<PdfJsLib> {
  const { WorkerMessageHandler, pdfjsLib } = await loadEngine();
  const g = globalThis as unknown as {
    pdfjsWorker?: { WorkerMessageHandler?: unknown };
  };
  if (WorkerMessageHandler == null) {
    throw new Error('pdf.worker.mjs missing WorkerMessageHandler');
  }
  if (!g.pdfjsWorker?.WorkerMessageHandler) {
    g.pdfjsWorker = { WorkerMessageHandler };
  }
  if (!pdfjsMod) {
    pdfjsMod = pdfjsLib as unknown as PdfJsLib;
  }
  try {
    pdfjsMod.GlobalWorkerOptions.workerPort = null;
  } catch {
    /* Hub / fake-worker path */
  }
  return pdfjsMod;
}

export async function ensurePdfjsMainThreadHandler(): Promise<void> {
  if (primeMainThreadHandlerPromise) {
    try {
      await primeMainThreadHandlerPromise;
      return;
    } catch {
      primeMainThreadHandlerPromise = null;
    }
  }
  primeMainThreadHandlerPromise = Promise.resolve().then(async () => {
    await installMainThreadHandler();
  });
  try {
    await primeMainThreadHandlerPromise;
  } catch (error) {
    primeMainThreadHandlerPromise = null;
    throw error;
  }
}

export async function loadPdfJs(): Promise<PdfJsLib> {
  await ensurePdfjsMainThreadHandler();
  return installMainThreadHandler();
}

/** Install the inlined PDF engine before the first Preview click. */
export function prefetchPdfJsWorker(): void {
  void ensurePdfjsMainThreadHandler().catch(() => undefined);
}

export function resetPdfjsMainThreadHandlerCache(): void {
  primeMainThreadHandlerPromise = null;
}

/** Copy bytes so pdf.js cannot detach the source ArrayBuffer. */
export function copyPdfBytes(source: ArrayBuffer): Uint8Array {
  const raw = new Uint8Array(source);
  const data = new Uint8Array(raw.length);
  data.set(raw);
  return data;
}
