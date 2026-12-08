import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { styled } from '@mui/system';
import { useAtomValue } from 'jotai';
import { editHistoryEnabledAtom } from '../state/global/settings';
import { postImageDisplayUrls } from '../utils/postImageUrl';
import { stopPostCardNavigation } from '../utils/textSelection';
import {
  buildEditView,
  formatRevisionDate,
  loadChainRevisions,
  type ChainPoint,
} from '../utils/editHistory';

const EditedButton = styled('button')(({ theme }) => ({
  border: 0,
  margin: 0,
  padding: '1px 6px',
  borderRadius: 999,
  background: 'transparent',
  color: theme.palette.text.secondary,
  font: 'inherit',
  fontSize: 13,
  fontWeight: 500,
  lineHeight: 1.4,
  cursor: 'pointer',
  flexShrink: 0,
  textDecoration: 'none',
  transition: 'background-color 160ms ease, color 160ms ease',
  '&:hover': {
    textDecoration: 'none',
    backgroundColor: theme.palette.action.selected,
    color: theme.palette.text.primary,
  },
}));

const Timeline = styled('ol')({
  listStyle: 'none',
  margin: 0,
  padding: 0,
});

const Entry = styled('li')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '16px 1fr',
  columnGap: theme.spacing(1.5),
}));

const Rail = styled('div')<{ $last?: boolean }>(({ theme, $last }) => ({
  position: 'relative',
  '&::before': {
    content: '""',
    position: 'absolute',
    left: 5,
    top: 8,
    bottom: $last ? 'auto' : 0,
    width: 2,
    height: $last ? 0 : 'auto',
    background: theme.palette.divider,
  },
}));

const Dot = styled('span')(({ theme }) => ({
  position: 'absolute',
  left: 1,
  top: 6,
  width: 10,
  height: 10,
  borderRadius: '50%',
  background: theme.palette.background.paper,
  border: `2px solid ${theme.palette.text.secondary}`,
}));

const Message = styled('div')(({ theme }) => ({
  marginTop: theme.spacing(1),
  padding: theme.spacing(1.25, 1.5),
  borderRadius: 12,
  background: theme.palette.action.hover,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  fontSize: 15,
  lineHeight: 1.45,
  cursor: 'text',
  userSelect: 'text',
  WebkitUserSelect: 'text',
}));

const Note = styled('p')(({ theme }) => ({
  margin: theme.spacing(1, 0, 0),
  color: theme.palette.text.secondary,
  fontSize: 14,
  lineHeight: 1.45,
}));

const MediaRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  marginTop: theme.spacing(1),
}));

const Thumb = styled('img')({
  display: 'block',
  width: 148,
  maxWidth: '100%',
  maxHeight: 148,
  objectFit: 'cover',
  borderRadius: 10,
});

interface EditHistoryButtonProps {
  created?: number;
  updated?: number;
  name?: string;
  identifier?: string;
  text?: string;
  images?: unknown;
  videos?: Array<{ identifier?: string }> | null;
  gifs?: Array<{ description?: string }> | null;
  attachments?: Array<{ title?: string; filename?: string }> | null;
}

export function EditHistoryButton({
  created,
  updated,
  name = '',
  identifier = '',
  text = '',
  images,
  videos,
  gifs,
  attachments,
}: EditHistoryButtonProps) {
  const enabled = useAtomValue(editHistoryEnabledAtom);
  const [open, setOpen] = useState(false);
  const [chain, setChain] = useState<ChainPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const createdAt = Number(created) || 0;
  const updatedAt = Number(updated) || 0;
  const edited = enabled && createdAt > 0 && updatedAt - createdAt > 1500;

  useEffect(() => {
    if (!open || !edited) return;
    let cancelled = false;
    setLoading(true);
    loadChainRevisions(name, identifier, createdAt)
      .then((points) => {
        if (!cancelled) setChain(points);
      })
      .catch(() => {
        if (!cancelled) setChain([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, edited, name, identifier, createdAt]);

  // Only read when the history opens: every card has this button.
  const pictures = useMemo(
    () => (open && edited ? postImageDisplayUrls(images) : []),
    [open, edited, images]
  );
  const files = useMemo(() => fileLabels(videos, gifs, attachments), [
    videos,
    gifs,
    attachments,
  ]);
  const entries = useMemo(
    () =>
      buildEditView({
        created: createdAt,
        updated: updatedAt,
        text,
        pictures,
        files,
        chain,
      }),
    [createdAt, updatedAt, text, pictures, files, chain]
  );

  if (!edited) return null;

  const hold = (event: { stopPropagation(): void; preventDefault?: () => void }) => {
    stopPostCardNavigation(event);
  };
  const keepSelection = (event: { stopPropagation(): void }) => {
    event.stopPropagation();
  };

  return (
    <>
      <EditedButton
        type="button"
        aria-label="Edited"
        aria-haspopup="dialog"
        data-post-control=""
        onPointerDown={hold}
        onMouseDown={hold}
        onClick={(event) => {
          hold(event);
          setOpen(true);
        }}
      >
        · Edited
      </EditedButton>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
        aria-labelledby="edit-history-title"
        onClick={keepSelection}
        onPointerDown={keepSelection}
        onMouseDown={keepSelection}
      >
        <DialogTitle
          id="edit-history-title"
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            pr: 1,
          }}
        >
          Edit history
          <IconButton
            aria-label="Close"
            onClick={() => setOpen(false)}
            size="small"
            data-close-x="plain"
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{ userSelect: 'text', WebkitUserSelect: 'text' }}
        >
          {loading ? (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mb: 2,
                color: 'text.secondary',
              }}
            >
              <CircularProgress size={14} />
              <Typography variant="body2" color="text.secondary">
                Looking for earlier versions
              </Typography>
            </Box>
          ) : null}
          <Timeline>
            {entries.map((entry, index) => (
              <Entry key={`${entry.at}-${entry.title}-${index}`}>
                <Rail $last={index === entries.length - 1}>
                  <Dot />
                </Rail>
                <Box sx={{ pb: 2.5, minWidth: 0 }}>
                  <Typography fontWeight={700}>{entry.title}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {formatRevisionDate(entry.at)}
                  </Typography>
                  {entry.missing ? null : (
                    <Message
                      onPointerDown={keepSelection}
                      onMouseDown={keepSelection}
                    >
                      {entry.text || 'No message'}
                    </Message>
                  )}
                  {entry.pictures.length > 0 ? (
                    <MediaRow>
                      {entry.pictures.map((src, pictureIndex) => (
                        <Thumb key={`${pictureIndex}-${src}`} src={src} alt="Photo" />
                      ))}
                    </MediaRow>
                  ) : null}
                  {entry.files.map((label, fileIndex) => (
                    <Note key={`${label}-${fileIndex}`}>{label}</Note>
                  ))}
                </Box>
              </Entry>
            ))}
          </Timeline>
        </DialogContent>
      </Dialog>
    </>
  );
}

function fileLabels(
  videos?: Array<{ identifier?: string }> | null,
  gifs?: Array<{ description?: string }> | null,
  attachments?: Array<{ title?: string; filename?: string }> | null
): string[] {
  const labels: string[] = [];
  for (const video of videos || []) {
    if (video) labels.push('Video');
  }
  for (const gif of gifs || []) {
    labels.push(gif?.description?.trim() || 'GIF');
  }
  for (const file of attachments || []) {
    const label = file?.title?.trim() || file?.filename?.trim();
    if (label) labels.push(label);
  }
  return labels;
}
