import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import {
  copyPdfBytes,
  loadPdfJs,
  resetPdfjsMainThreadHandlerCache,
  type PdfJsDocument,
  type PdfJsLoadingTask,
} from '../utils/pdfJsHub';

type PdfPreviewTheme = 'light' | 'dim' | 'smart';

function hslSaturation255(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === min) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
}

function applySmartPaperInvert(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  satThreshold: number
) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    if (hslSaturation255(r, g, b) < satThreshold) {
      d[i] = 255 - r;
      d[i + 1] = 255 - g;
      d[i + 2] = 255 - b;
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

const SMART_INVERT_SAT_THRESHOLD = 0.15;
const PDF_STALL_MS = 240_000;

/**
 * Canvas PDF reader used by Web Builder Folders. Native iframe/embed PDF
 * plugins fail inside Hub's already-iframed Q-App.
 */
export function PdfJsCanvasViewer({
  data,
  title,
}: {
  data: ArrayBuffer;
  title: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PdfJsDocument | null>(null);
  const renderTaskRef = useRef<{ cancel?: () => void } | null>(null);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [loadPct, setLoadPct] = useState<number | null>(null);
  const [previewTheme, setPreviewTheme] = useState<PdfPreviewTheme>('dim');
  const [pdfRetryKey, setPdfRetryKey] = useState(0);

  const renderCurrentPage = useCallback(async () => {
    const doc = pdfRef.current;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!doc || !canvas || !stage) return;
    const maxP = doc.numPages || 1;
    if (maxP < 1) return;

    const clamped = Math.min(Math.max(1, page), maxP);
    if (clamped !== page) setPage(clamped);

    const pdfPage = await doc.getPage(clamped);
    const baseVp = pdfPage.getViewport({ scale: 1 });
    const usableW = Math.max(280, stage.clientWidth - 16);
    const fit = usableW / baseVp.width;
    const scale = fit * Math.max(0.5, zoom / 100);
    const viewport = pdfPage.getViewport({ scale });

    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (renderTaskRef.current?.cancel) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        /* */
      }
    }

    const task = pdfPage.render({ canvasContext: ctx, viewport });
    renderTaskRef.current = task;
    try {
      await task.promise;
    } catch (error: unknown) {
      const name =
        error && typeof error === 'object' && 'name' in error
          ? String((error as { name: string }).name)
          : '';
      if (name !== 'RenderingCancelledException') throw error;
    }

    if (previewTheme === 'smart') {
      applySmartPaperInvert(
        ctx,
        canvas.width,
        canvas.height,
        SMART_INVERT_SAT_THRESHOLD
      );
    }
  }, [page, zoom, previewTheme]);

  useEffect(() => {
    let alive = true;
    let loadingTask: PdfJsLoadingTask | null = null;
    let tid: ReturnType<typeof setTimeout> | null = null;

    const armTimeout = () => {
      if (tid !== null) window.clearTimeout(tid);
      tid = window.setTimeout(() => {
        if (!alive) return;
        try {
          loadingTask?.destroy?.();
        } catch {
          /* */
        }
        setErr('PDF preview timed out in this viewer. Try Save below.');
        setLoading(false);
        setLoadPct(null);
      }, PDF_STALL_MS);
    };

    setLoading(true);
    setErr(null);
    setLoadPct(null);
    armTimeout();

    void (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const bytes = copyPdfBytes(data);
        loadingTask = pdfjs.getDocument({
          data: bytes,
          disableStream: true,
          disableAutoFetch: true,
          useWorkerFetch: false,
          isOffscreenCanvasSupported: false,
        });
        loadingTask.onProgress = (progress) => {
          if (!alive || !progress?.total) return;
          armTimeout();
          setLoadPct(Math.min(100, Math.round((100 * progress.loaded) / progress.total)));
        };
        const pdf = await loadingTask.promise;
        if (tid !== null) {
          window.clearTimeout(tid);
          tid = null;
        }
        if (!alive) {
          pdf.destroy();
          return;
        }
        pdfRef.current = pdf;
        setNumPages(pdf.numPages || 1);
        setPage(1);
        setLoadPct(null);
        setLoading(false);
      } catch (error) {
        if (tid !== null) {
          window.clearTimeout(tid);
          tid = null;
        }
        if (!alive) return;
        setErr(
          error instanceof Error
            ? error.message
            : 'Could not open PDF. Try Save below.'
        );
        setLoadPct(null);
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
      if (tid !== null) window.clearTimeout(tid);
      try {
        loadingTask?.destroy?.();
      } catch {
        /* */
      }
      if (renderTaskRef.current?.cancel) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          /* */
        }
      }
      renderTaskRef.current = null;
      pdfRef.current?.destroy();
      pdfRef.current = null;
    };
  }, [data, pdfRetryKey]);

  useEffect(() => {
    if (loading || err || !pdfRef.current) return;
    void renderCurrentPage().catch((error) => {
      setErr(error instanceof Error ? error.message : 'Render failed');
    });
  }, [loading, err, renderCurrentPage, numPages]);

  useEffect(() => {
    const onResize = () => {
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      resizeTimerRef.current = setTimeout(() => {
        void renderCurrentPage().catch(() => undefined);
      }, 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    };
  }, [renderCurrentPage]);

  const canPrev = page > 1;
  const canNext = numPages > 0 && page < numPages;

  return (
    <Box>
      {loading ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1.5,
            py: 8,
          }}
        >
          <CircularProgress />
          <Typography color="text.secondary">
            Opening PDF…
            {loadPct != null && loadPct >= 0 ? ` ${loadPct}%` : ''}
          </Typography>
        </Box>
      ) : err ? (
        <Box sx={{ py: 3 }}>
          <Typography color="error" sx={{ mb: 2 }}>
            {err}
          </Typography>
          <Button
            variant="outlined"
            onClick={() => {
              resetPdfjsMainThreadHandlerCache();
              setPdfRetryKey((key) => key + 1);
            }}
          >
            Retry
          </Button>
        </Box>
      ) : (
        <>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 1,
              mb: 1,
            }}
          >
            <Button
              size="small"
              disabled={!canPrev}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Prev
            </Button>
            <Typography variant="body2">
              Page {page}
              {numPages ? ` / ${numPages}` : ''}
            </Typography>
            <Button
              size="small"
              disabled={!canNext}
              onClick={() =>
                setPage((current) =>
                  numPages ? Math.min(numPages, current + 1) : current
                )
              }
            >
              Next
            </Button>
            <Button
              size="small"
              aria-label="Zoom out"
              onClick={() => setZoom((current) => Math.max(50, current - 10))}
            >
              −
            </Button>
            <Typography variant="body2">{zoom}%</Typography>
            <Button
              size="small"
              aria-label="Zoom in"
              onClick={() => setZoom((current) => Math.min(200, current + 10))}
            >
              +
            </Button>
            <Typography variant="body2" color="text.secondary" sx={{ ml: 0.5 }}>
              Theme
            </Typography>
            {(
              [
                ['light', 'Light'],
                ['dim', 'Dim'],
                ['smart', 'Smart'],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="small"
                variant={previewTheme === id ? 'contained' : 'text'}
                aria-pressed={previewTheme === id}
                onClick={() => setPreviewTheme(id)}
                title={
                  id === 'light'
                    ? 'Light frame and white page'
                    : id === 'dim'
                      ? 'Dark frame, page unchanged'
                      : 'Dark frame; invert text/lines, mostly keep colourful areas'
                }
              >
                {label}
              </Button>
            ))}
          </Box>
          <Box
            ref={stageRef}
            sx={{
              overflow: 'auto',
              maxHeight: 'calc(var(--torq-app-height) * 0.65)',
              borderRadius: 2,
              p: 1,
              bgcolor: previewTheme === 'light' ? 'grey.200' : '#12151c',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <canvas
              ref={canvasRef}
              aria-label={title}
              data-testid="pdf-preview-canvas"
            />
          </Box>
        </>
      )}
    </Box>
  );
}
