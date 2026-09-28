import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import {
  defaultAttachmentTitle,
  fetchQdnBlob,
  typedQdnBlob,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { prefetchPdfJsWorker } from '../utils/pdfJsHub';
import { saveQdnFile } from '../utils/saveQdnFile';
import { showError, showSuccess } from 'qapp-core';
import { PdfJsCanvasViewer } from './PdfJsCanvasViewer';
import { ParkButton, useParkAttachment } from './ParkButton';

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
  const fullScreen = useMediaQuery('(max-width:600px)');

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      fullScreen={fullScreen}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          pr: fullScreen ? 1 : undefined,
        }}
      >
        <Typography component="span" noWrap fontWeight={700}>
          {title}
        </Typography>
        {fullScreen ? (
          <IconButton aria-label="Close PDF" onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        ) : null}
      </DialogTitle>
      <DialogContent
        sx={{
          minHeight: { xs: 0, sm: 420 },
          flex: 1,
        }}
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
          <PdfJsCanvasViewer data={data} title={attachment?.filename || title} />
        ) : null}
      </DialogContent>
      <DialogActions>
        {parkable && loading && attachment ? (
          <ParkButton
            variant="text"
            onClick={() => {
              park(attachment);
              onClose();
            }}
          />
        ) : null}
        <Button
          onClick={async () => {
            if (!attachment) return;
            try {
              await saveQdnFile(attachment);
              showSuccess('Saved');
            } catch (err) {
              showError(err instanceof Error ? err.message : 'Could not save');
            }
          }}
        >
          Save
        </Button>
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
