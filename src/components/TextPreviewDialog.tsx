import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Typography,
} from '@mui/material';
import TextDecreaseIcon from '@mui/icons-material/TextDecrease';
import TextIncreaseIcon from '@mui/icons-material/TextIncrease';
import { showSuccess } from 'qapp-core';
import {
  defaultAttachmentTitle,
  fetchQdnBlob,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { saveQdnFile } from '../utils/saveQdnFile';
import {
  TEXT_SIZE_DEFAULT,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_STEPS,
  clampZoom,
  scrollAfterZoom,
  stepZoom,
} from '../utils/documentZoom';
import {
  useReaderGestures,
  type ReaderPoint,
} from '../hooks/useReaderGestures';
import { useReaderChrome, useReadingMode } from '../hooks/useReadingMode';
import {
  DocumentPreviewDialog,
  ReaderButton,
  ReaderFullscreenButton,
  ReaderGroup,
  ReaderLabel,
  ReaderToolbar,
} from './DocumentPreviewDialog';
import { ParkButton, useParkAttachment } from './ParkButton';
import { showFailure } from '../utils/showFailure';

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
  const { reading, exitReading, toggleReading } = useReadingMode(open);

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
      title={
        attachment
          ? defaultAttachmentTitle(attachment.title || attachment.filename)
          : ''
      }
      onClose={onClose}
      onSave={() => void save()}
      reading={reading}
      onExitReading={exitReading}
      maxWidth="sm"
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
        <TextReader
          text={body ?? ''}
          reading={reading}
          onToggleReading={toggleReading}
        />
      )}
    </DocumentPreviewDialog>
  );
}

function TextReader({
  text,
  reading,
  onToggleReading,
}: {
  text: string;
  reading: boolean;
  onToggleReading: () => void;
}) {
  const [fontSize, setFontSize] = useState(TEXT_SIZE_DEFAULT);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLPreElement | null>(null);
  const sizeRef = useRef(fontSize);
  sizeRef.current = fontSize;
  const pinchRef = useRef<{ size: number; top: number; y: number } | null>(
    null
  );
  const chrome = useReaderChrome(reading);

  const beginPinch = useCallback(
    (focal: ReaderPoint) => {
      if (!stage) return;
      pinchRef.current = {
        size: sizeRef.current,
        top: stage.scrollTop,
        y: focal.y - stage.getBoundingClientRect().top,
      };
    },
    [stage]
  );

  /** Resize the text straight away and keep the line under the fingers. */
  const resizeText = useCallback(
    (ratio: number) => {
      const start = pinchRef.current;
      if (!start) return null;
      const size =
        Math.round(
          clampZoom(start.size * ratio, TEXT_SIZE_MIN, TEXT_SIZE_MAX) * 2
        ) / 2;
      if (textRef.current) textRef.current.style.fontSize = `${size}px`;
      if (stage) {
        stage.scrollTop = scrollAfterZoom(
          start.top,
          start.y,
          size / start.size
        );
      }
      return size;
    },
    [stage]
  );

  const finishPinch = useCallback(
    (ratio: number) => {
      const size = resizeText(ratio);
      pinchRef.current = null;
      if (size != null) setFontSize(size);
    },
    [resizeText]
  );

  const resizeTo = (size: number) => {
    if (!stage) return;
    const box = stage.getBoundingClientRect();
    beginPinch({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    finishPinch(size / sizeRef.current);
  };

  useReaderGestures(stage, {
    onPinchStart: beginPinch,
    onPinch: (ratio) => {
      resizeText(ratio);
    },
    onPinchEnd: (ratio) => finishPinch(ratio),
    onTap: () => {
      if (reading) chrome.toggle();
    },
  });

  const controls = (
    <ReaderToolbar
      reading={reading}
      shown={chrome.shown}
      onActivity={chrome.wake}
    >
      <ReaderGroup>
        <ReaderButton
          label="Smaller text"
          disabled={fontSize <= TEXT_SIZE_MIN}
          onClick={() => resizeTo(stepZoom(fontSize, -1, TEXT_SIZE_STEPS))}
        >
          <TextDecreaseIcon />
        </ReaderButton>
        <ReaderLabel
          label={
            fontSize === TEXT_SIZE_DEFAULT ? 'Text size' : 'Default text size'
          }
          onClick={
            fontSize === TEXT_SIZE_DEFAULT
              ? undefined
              : () => resizeTo(TEXT_SIZE_DEFAULT)
          }
        >
          {Math.round((fontSize / TEXT_SIZE_DEFAULT) * 100)}%
        </ReaderLabel>
        <ReaderButton
          label="Larger text"
          disabled={fontSize >= TEXT_SIZE_MAX}
          onClick={() => resizeTo(stepZoom(fontSize, 1, TEXT_SIZE_STEPS))}
        >
          <TextIncreaseIcon />
        </ReaderButton>
      </ReaderGroup>
      <ReaderGroup>
        <ReaderFullscreenButton reading={reading} onToggle={onToggleReading} />
      </ReaderGroup>
    </ReaderToolbar>
  );

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        position: 'relative',
      }}
    >
      {reading ? null : controls}
      <Box
        ref={setStage}
        data-testid="text-preview-stage"
        onPointerMove={(event) => {
          if (reading && event.pointerType === 'mouse') chrome.wake();
        }}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          touchAction: 'pan-x pan-y',
          overscrollBehavior: 'contain',
          ...(reading
            ? { px: 2, pt: 2, pb: 10, bgcolor: 'background.paper' }
            : { pb: 1 }),
        }}
      >
        <Typography
          ref={textRef}
          component="pre"
          style={{ fontSize: `${fontSize}px` }}
          sx={{
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            m: 0,
            mx: 'auto',
            lineHeight: 1.6,
            maxWidth: reading ? '72ch' : undefined,
          }}
        >
          {text}
        </Typography>
      </Box>
      {reading ? controls : null}
    </Box>
  );
}
