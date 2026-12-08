import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Typography,
} from '@mui/material';
import {
  defaultAttachmentTitle,
  fetchQdnBlob,
  typedQdnBlob,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { prefetchPdfJsWorker } from '../utils/pdfJsHub';
import { saveQdnFile } from '../utils/saveQdnFile';
import { showSuccess } from 'qapp-core';
import { useReadingMode } from '../hooks/useReadingMode';
import { DocumentPreviewDialog } from './DocumentPreviewDialog';
import { PdfJsCanvasViewer } from './PdfJsCanvasViewer';
import { ParkButton, useParkAttachment } from './ParkButton';
import { showFailure } from '../utils/showFailure';

export function PdfPreviewDialog({
  open,
  attachment,
  onClose,
  parkable = true,
}: {
  open: boolean;
  attachment: PostAttachment | null;
  onClose: () => void;
  /** Offer the side panel while fetching. Off inside the side panel itself. */
  parkable?: boolean;
}) {
  const park = useParkAttachment();
  const [data, setData] = useState<ArrayBuffer | null>(null);
  const [loading, setLoading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!open || !attachment) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    setPercent(0);
    prefetchPdfJsWorker();
    void fetchQdnBlob(
      attachment.name,
      attachment.service,
      attachment.identifier,
      { ...attachment, mimeType: 'application/pdf' },
      {
        onProgress: (progress) => {
          if (!cancelled) setPercent(progress.percent);
        },
      }
    )
      .then(async (blob) => {
        if (cancelled) return;
        const pdfBlob = typedQdnBlob(blob, 'application/pdf');
        const buffer = await pdfBlob.arrayBuffer();
        if (!cancelled) setData(buffer);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load PDF');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attachment, open, retryKey]);

  const title = attachment
    ? defaultAttachmentTitle(attachment.title || attachment.filename)
    : 'PDF';
  const { reading, exitReading, toggleReading } = useReadingMode(open);

  const save = async () => {
    if (!attachment) return;
    try {
      await saveQdnFile(attachment);
      showSuccess('Saved');
    } catch (err) {
      showFailure(
        err,
        "Couldn't save the file. Try again.",
        'Save file',
        /abort/i
      );
    }
  };

  return (
    <DocumentPreviewDialog
      open={open}
      title={title}
      onClose={onClose}
      onSave={() => void save()}
      reading={reading}
      onExitReading={exitReading}
      fill
      park={
        parkable && loading && attachment ? (
          <ParkButton
            variant="text"
            onClick={() => {
              park(attachment);
              onClose();
            }}
          />
        ) : null
      }
    >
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
            {percent > 0 && percent < 100
              ? `Fetching from QDN… ${percent}%`
              : 'Loading PDF…'}
          </Typography>
          {percent > 0 && percent < 100 ? (
            <LinearProgress
              variant="determinate"
              value={percent}
              aria-label="Fetching PDF from QDN"
              sx={{ width: '100%', maxWidth: 320 }}
            />
          ) : null}
        </Box>
      ) : error ? (
        <Box>
          <Typography color="error" sx={{ mb: 2 }}>
            {error}
          </Typography>
          <Button
            variant="outlined"
            onClick={() => setRetryKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Box>
      ) : data ? (
        <PdfJsCanvasViewer
          data={data}
          title={attachment?.filename || title}
          reading={reading}
          onToggleReading={toggleReading}
        />
      ) : null}
    </DocumentPreviewDialog>
  );
}
