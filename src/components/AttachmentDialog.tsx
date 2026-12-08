import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  TextField,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import {
  attachmentKind,
  defaultAttachmentTitle,
  humanizeAttachmentFilename,
  formatFileSize,
  guessMimeFromFilename,
  normalizeAttachmentFilename,
  PUBLISH_FILES_ACCEPT,
} from '../utils/qdnAttachments';
import {
  isAttachmentThumbnailFile,
  prepareAttachmentThumbnail,
} from '../utils/attachmentThumbnail';

const ThumbButton = styled('label')(({ theme }) => ({
  position: 'relative',
  width: 88,
  height: 88,
  borderRadius: 16,
  border: `1px dashed ${theme.palette.divider}`,
  background: 'transparent',
  color: theme.palette.text.secondary,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
  cursor: 'pointer',
  padding: 0,
  flexShrink: 0,
}));

export type AttachmentEditResult = {
  title: string;
  filename: string;
  thumbnailFile?: File;
  thumbnailPreview?: string;
  applyToAll?: boolean;
};

type DetailsProps = {
  open: boolean;
  mode?: 'create' | 'edit';
  file?: File | null;
  title?: string;
  filename?: string;
  size?: number;
  mimeType?: string;
  thumbnailPreview?: string;
  fileCount?: number;
  onCancel: () => void;
  onConfirm: (details: AttachmentEditResult) => void;
};

export function AttachmentDetailsDialog({
  open,
  mode = 'create',
  file = null,
  title: initialTitle,
  filename,
  size,
  mimeType,
  thumbnailPreview: initialPreview,
  fileCount = 1,
  onCancel,
  onConfirm,
}: DetailsProps) {
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState<File | undefined>();
  const [thumbnailPreview, setThumbnailPreview] = useState<string | undefined>();
  const [preparingThumb, setPreparingThumb] = useState(false);
  const createdPreviewRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const fallbackName = humanizeAttachmentFilename(filename || file?.name || '');
    setFileName(fallbackName);
    setTitle(defaultAttachmentTitle(initialTitle || fallbackName));
    setThumbnailFile(undefined);
    setThumbnailPreview(initialPreview);
    setPreparingThumb(false);
    createdPreviewRef.current = undefined;
  }, [file, filename, initialPreview, initialTitle, open]);

  const displayName = fileName || filename || file?.name || 'Attachment';
  const displaySize = file?.size || size;
  const kind = attachmentKind({
    mimeType: mimeType || file?.type || guessMimeFromFilename(displayName),
    filename: displayName,
  });

  const revokeCreated = () => {
    if (createdPreviewRef.current) {
      URL.revokeObjectURL(createdPreviewRef.current);
      createdPreviewRef.current = undefined;
    }
  };

  const handleCancel = () => {
    revokeCreated();
    onCancel();
  };

  const confirm = (applyToAll: boolean) => {
    const nextName = normalizeAttachmentFilename(
      fileName,
      filename || file?.name || displayName
    );
    onConfirm({
      title: title.trim() || defaultAttachmentTitle(nextName),
      filename: nextName,
      thumbnailFile,
      thumbnailPreview,
      applyToAll,
    });
  };

  return (
    <Dialog open={open} onClose={handleCancel} fullWidth maxWidth="sm">
      <DialogTitle>
        {mode === 'edit' ? 'Edit attachment' : 'Attachment details'}
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          {displayName}
          {displaySize ? ` · ${formatFileSize(displaySize)}` : ''}
          {` · ${kind}`}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Change the file name before you publish. Leave the extension off to
          keep the original one.
          {mode === 'edit'
            ? ' Click the image to add a thumbnail, or use the same one for every attachment.'
            : ''}
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
          <ThumbButton htmlFor="torq-attachment-thumb" aria-label="Add attachment thumbnail">
            <input
              id="torq-attachment-thumb"
              type="file"
              accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif"
              disabled={preparingThumb}
              onChange={(event) => {
                const next = event.target.files?.[0];
                event.target.value = '';
                if (!isAttachmentThumbnailFile(next)) return;
                setPreparingThumb(true);
                void prepareAttachmentThumbnail(next)
                  .then((prepared) => {
                    revokeCreated();
                    const preview = URL.createObjectURL(prepared);
                    createdPreviewRef.current = preview;
                    setThumbnailPreview(preview);
                    setThumbnailFile(prepared);
                  })
                  .catch(() => {
                    /* keep the previous thumbnail if this one cannot be encoded */
                  })
                  .finally(() => setPreparingThumb(false));
              }}
              style={{
                position: 'absolute',
                inset: 0,
                opacity: 0,
                cursor: 'pointer',
                width: '100%',
                height: '100%',
              }}
            />
            {preparingThumb ? (
              <CircularProgress size={22} />
            ) : thumbnailPreview ? (
              <img
                src={thumbnailPreview}
                alt=""
                onError={(event) => {
                  event.currentTarget.style.visibility = 'hidden';
                }}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <AddPhotoAlternateIcon />
            )}
          </ThumbButton>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, flex: 1, minWidth: 0 }}>
            <TextField
              label="File name"
              value={fileName}
              onChange={(event) => setFileName(event.target.value)}
              fullWidth
            />
            <TextField
              label="Title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              fullWidth
            />
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={handleCancel}>Cancel</Button>
        {mode === 'edit' && fileCount > 1 ? (
          <>
            <Button disabled={preparingThumb} onClick={() => confirm(false)}>
              This file
            </Button>
            <Button
              variant="contained"
              disabled={preparingThumb}
              onClick={() => confirm(true)}
            >
              All attachments
            </Button>
          </>
        ) : (
          <>
            {mode === 'create' && fileCount > 1 ? (
              <Button onClick={() => confirm(true)}>Attach for all</Button>
            ) : null}
            <Button
              variant="contained"
              disabled={preparingThumb}
              onClick={() => confirm(false)}
            >
              {mode === 'edit' ? 'Save' : 'Attach'}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

type PublishFilesProps = {
  open: boolean;
  onCancel: () => void;
  onFiles: (files: File[]) => void;
};

export function PublishFilesDialog({
  open,
  onCancel,
  onFiles,
}: PublishFilesProps) {
  const takeFiles = (list: FileList | File[] | null) => {
    const files = Array.from(list || []);
    if (!files.length) return;
    onFiles(files);
  };

  return (
    <Dialog open={open} onClose={onCancel} fullWidth maxWidth="sm">
      <DialogTitle>Publish files</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Drag and drop files here or click to select. Documents, audio, zips,
          and other files are published to QDN with the post, the same way
          Q-Share publishes a file plus a share page.
        </Typography>
        <Box
          component="label"
          htmlFor="torq-publish-files"
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            takeFiles(event.dataTransfer.files);
          }}
          sx={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 168,
            px: 2,
            borderRadius: 2,
            border: '1px dashed',
            borderColor: 'divider',
            textAlign: 'center',
            cursor: 'pointer',
            bgcolor: 'action.hover',
          }}
        >
          <input
            id="torq-publish-files"
            type="file"
            multiple
            accept={PUBLISH_FILES_ACCEPT}
            onChange={(event) => {
              takeFiles(event.target.files);
              event.target.value = '';
            }}
            style={{
              position: 'absolute',
              inset: 0,
              opacity: 0,
              cursor: 'pointer',
              width: '100%',
              height: '100%',
            }}
          />
          <Typography variant="body2">
            Drag and drop files here or click to select files
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}

type QdnProps = {
  open: boolean;
  loading?: boolean;
  progressLabel?: string;
  onCancel: () => void;
  onSubmit: (value: string) => void;
};

export function QdnAttachmentDialog({
  open,
  loading = false,
  progressLabel,
  onCancel,
  onSubmit,
}: QdnProps) {
  const [value, setValue] = useState('');

  useEffect(() => {
    if (open) setValue('');
  }, [open]);

  const submit = () => {
    const next = value.trim();
    if (!next || loading) return;
    onSubmit(next);
  };

  return (
    <Dialog open={open} onClose={loading ? undefined : onCancel} fullWidth maxWidth="sm">
      <DialogTitle>Add from QDN</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Paste a Q-Share link, a qortal:// file link, a Web Builder folder
          link, or the identifier of any file already published on QDN.
        </Typography>
        <TextField
          autoFocus
          label="Link or identifier"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="qortal://WEBSITE/Name/files#folder-…"
          disabled={loading}
          fullWidth
        />
        {loading ? (
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {progressLabel || 'Looking up file on QDN…'}
            </Typography>
            <LinearProgress />
          </Box>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={!value.trim() || loading}
          onClick={submit}
        >
          {loading ? <CircularProgress size={18} /> : 'Add'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
