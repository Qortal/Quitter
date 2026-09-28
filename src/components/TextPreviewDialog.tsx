import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Typography,
} from '@mui/material';
import { showError, showSuccess } from 'qapp-core';
import {
  defaultAttachmentTitle,
  fetchQdnBlob,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { saveQdnFile } from '../utils/saveQdnFile';
import { ParkButton, useParkAttachment } from './ParkButton';

const PREVIEW_LIMIT = 20_000;

export function TextPreviewDialog({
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
  const [body, setBody] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!open || !attachment) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBody(null);
    setPercent(0);
    void fetchQdnBlob(
      attachment.name,
      attachment.service,
      attachment.identifier,
      attachment,
      {
        onProgress: (progress) => {
          if (!cancelled) setPercent(progress.percent);
        },
      }
    )
      .then(async (blob) => {
        const text = await blob.text();
        if (!cancelled) setBody(text.slice(0, PREVIEW_LIMIT));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not preview file'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attachment, open, retryKey]);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {attachment
          ? defaultAttachmentTitle(attachment.title || attachment.filename)
          : ''}
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 1.5,
              py: 6,
            }}
          >
            <CircularProgress />
            <Typography color="text.secondary">
              {percent > 0 && percent < 100
                ? `Fetching from QDN… ${percent}%`
                : 'Loading file…'}
            </Typography>
            {percent > 0 && percent < 100 ? (
              <LinearProgress
                variant="determinate"
                value={percent}
                aria-label="Fetching file from QDN"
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
        ) : (
          <Typography
            component="pre"
            sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', m: 0 }}
          >
            {body}
          </Typography>
        )}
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
              showError(
                err instanceof Error ? err.message : 'Could not save file'
              );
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
