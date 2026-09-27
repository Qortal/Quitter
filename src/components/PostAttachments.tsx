import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import AudioFileIcon from '@mui/icons-material/AudioFile';
import FolderZipIcon from '@mui/icons-material/FolderZip';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { showError, showSuccess } from 'qapp-core';
import {
  attachmentKind,
  defaultAttachmentTitle,
  humanizeAttachmentFilename,
  fetchQdnText,
  formatFileSize,
  qdnArbitraryUrl,
  attachmentQshareLink,
  canOpenQshareShare,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { saveQdnFile } from '../utils/saveQdnFile';
import { prefetchPdfJsWorker } from '../utils/pdfJsHub';
import { AttachmentCover } from './AttachmentCover';
import { ThemedAudioPlayer } from './ThemedAudioPlayer';
import { PdfPreviewDialog } from './PdfPreviewDialog';
import { ImageViewer } from './ImageViewer';

const Card = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact' && prop !== '$bare',
})<{ $compact?: boolean; $bare?: boolean }>(({ theme, $compact, $bare }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing($compact ? 0.5 : 1),
  padding: theme.spacing($compact ? 0.75 : 1.25),
  borderRadius: $compact ? 12 : 16,
  width: '100%',
  maxWidth: $compact ? 320 : 560,
  marginLeft: 'auto',
  marginRight: 'auto',
  boxSizing: 'border-box',
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.03)'
      : 'rgba(0, 0, 0, 0.02)',
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1),
  },
  ...($bare
    ? {
        gap: 0,
        padding: 0,
        border: 'none',
        background: 'transparent',
        backgroundColor: 'transparent',
        maxWidth: '100%',
        [theme.breakpoints.down('sm')]: {
          padding: 0,
        },
      }
    : {}),
}));

const FileRow = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-start',
  flexWrap: 'wrap',
  gap: theme.spacing(1.25),
  minWidth: 0,
  width: '100%',
}));

const FileActions = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: theme.spacing(0.5),
  flexShrink: 0,
  [theme.breakpoints.down('sm')]: {
    width: '100%',
    justifyContent: 'flex-start',
    paddingTop: theme.spacing(0.25),
  },
}));

const Cover = styled('div')(({ theme }) => ({
  width: 56,
  height: 56,
  borderRadius: 12,
  overflow: 'hidden',
  flexShrink: 0,
  background: theme.palette.action.hover,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: theme.palette.primary.main,
}));

function KindIcon({ kind }: { kind: ReturnType<typeof attachmentKind> }) {
  if (kind === 'pdf') return <PictureAsPdfIcon />;
  if (kind === 'audio') return <AudioFileIcon />;
  if (kind === 'archive') return <FolderZipIcon />;
  if (kind === 'image') return <ImageOutlinedIcon />;
  if (kind === 'text') return <DescriptionOutlinedIcon />;
  return <InsertDriveFileOutlinedIcon />;
}

async function saveAttachment(attachment: PostAttachment) {
  try {
    await saveQdnFile(attachment);
    showSuccess('Saved');
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Could not save file');
  }
}

function openQshare(attachment: PostAttachment) {
  if (typeof qortalRequest !== 'function') return;
  void qortalRequest({
    action: 'OPEN_NEW_TAB',
    qortalLink: attachmentQshareLink(attachment),
  }).catch(() => undefined);
}

export function PostAttachments({
  attachments,
  compact = false,
}: {
  attachments: PostAttachment[];
  /** Fit inside a reply quote instead of the full post column. */
  compact?: boolean;
}) {
  const [pdf, setPdf] = useState<PostAttachment | null>(null);
  const [image, setImage] = useState<PostAttachment | null>(null);
  const [text, setText] = useState<{ attachment: PostAttachment; body: string } | null>(
    null
  );

  useEffect(() => {
    if (attachments.some((item) => attachmentKind(item) === 'pdf')) {
      prefetchPdfJsWorker();
    }
  }, [attachments]);

  const previewText = async (attachment: PostAttachment) => {
    try {
      const body = await fetchQdnText(
        attachment.name,
        attachment.service,
        attachment.identifier,
        20_000,
        attachment
      );
      setText({ attachment, body });
    } catch (error) {
      showError(
        error instanceof Error ? error.message : 'Could not preview file'
      );
    }
  };

  const openAttachment = (attachment: PostAttachment) => {
    const kind = attachmentKind(attachment);
    if (kind === 'pdf') setPdf(attachment);
    else if (kind === 'image') setImage(attachment);
    else if (kind === 'text') void previewText(attachment);
  };

  if (!attachments.length) return null;

  const audioTracks = attachments.filter(
    (attachment) => attachmentKind(attachment) === 'audio'
  );
  const otherAttachments = attachments.filter(
    (attachment) => attachmentKind(attachment) !== 'audio'
  );

  return (
    <Box
      data-testid="post-attachments"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
        mt: compact ? 0.5 : 0.75,
        mb: compact ? 0.25 : 1.5,
        width: '100%',
        boxSizing: 'border-box',
        ...(compact
          ? {}
          : {
              '@media (min-width: 1001px)': {
                width: 'calc(100% + 52px)',
                ml: '-52px',
              },
            }),
      }}
      data-post-attachments
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      {audioTracks.length > 0 ? (
        <Card $compact={compact} $bare={compact}>
          <ThemedAudioPlayer
            compact={compact}
            tracks={audioTracks}
            onSave={(attachment) => void saveAttachment(attachment)}
          />
        </Card>
      ) : null}
      {otherAttachments.map((attachment) => {
        const kind = attachmentKind(attachment);
        const filename = humanizeAttachmentFilename(attachment.filename);
        const title = defaultAttachmentTitle(
          attachment.title || attachment.filename
        );

        return (
          <Card $compact={compact} key={`${attachment.name}:${attachment.identifier}`}>
            <FileRow
              onClick={(event) => {
                const target = event.target;
                if (target instanceof Element && target.closest('button, a')) {
                  return;
                }
                openAttachment(attachment);
              }}
              style={
                kind === 'pdf' || kind === 'image' || kind === 'text'
                  ? { cursor: 'pointer' }
                  : undefined
              }
            >
              <Cover>
                <AttachmentCover
                  thumbnail={attachment.thumbnail}
                  fallback={<KindIcon kind={kind} />}
                />
              </Cover>
              <Box sx={{ minWidth: 0, flex: '1 1 160px' }}>
                <Typography noWrap fontWeight={700}>
                  {title}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {filename}
                  {attachment.size ? ` · ${formatFileSize(attachment.size)}` : ''}
                  {` · ${attachment.name}`}
                </Typography>
              </Box>
              <FileActions data-testid="attachment-actions">
                {kind === 'pdf' ? (
                  <Button size="small" onClick={() => setPdf(attachment)}>
                    Preview
                  </Button>
                ) : kind === 'image' ? (
                  <Button size="small" onClick={() => setImage(attachment)}>
                    Preview
                  </Button>
                ) : kind === 'text' ? (
                  <Button size="small" onClick={() => void previewText(attachment)}>
                    Preview
                  </Button>
                ) : null}
                <Button size="small" onClick={() => void saveAttachment(attachment)}>
                  Save
                </Button>
                {canOpenQshareShare(attachment) ? (
                  <IconButton
                    size="small"
                    aria-label="Open in Q-Share"
                    onClick={() => openQshare(attachment)}
                  >
                    <OpenInNewIcon fontSize="small" />
                  </IconButton>
                ) : null}
              </FileActions>
            </FileRow>
          </Card>
        );
      })}

      <PdfPreviewDialog
        open={Boolean(pdf)}
        attachment={pdf}
        onClose={() => setPdf(null)}
      />
      <ImageViewer
        open={Boolean(image)}
        images={
          image
            ? [
                qdnArbitraryUrl(
                  image.name,
                  image.service,
                  image.identifier,
                  { key: image.key }
                ),
              ]
            : []
        }
        index={0}
        authorName={image?.name}
        onClose={() => setImage(null)}
        onIndexChange={() => undefined}
      />
      <Dialog
        open={Boolean(text)}
        onClose={() => setText(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {text
            ? defaultAttachmentTitle(
                text.attachment.title || text.attachment.filename
              )
            : ''}
        </DialogTitle>
        <DialogContent>
          <Typography
            component="pre"
            sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', m: 0 }}
          >
            {text?.body}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => text && void saveAttachment(text.attachment)}
          >
            Save
          </Button>
          <Button variant="contained" onClick={() => setText(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
