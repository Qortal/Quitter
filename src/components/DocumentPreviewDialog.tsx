import type { MouseEvent, ReactNode } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import { useQortalFullScreen } from '../hooks/useQortalFullScreen';

/**
 * Frame shared by the PDF and text previews. A phone gets the whole app with
 * Save and Close as icons in the title row, so the reader keeps the height.
 * Reading mode drops the title and footer and leaves only the document.
 */
export function DocumentPreviewDialog({
  open,
  title,
  onClose,
  onSave,
  park,
  reading,
  onExitReading,
  fill = false,
  maxWidth = 'md',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSave: () => void;
  /** Footer control offered while the file is still fetching. */
  park?: ReactNode;
  reading: boolean;
  onExitReading: () => void;
  /** Give the reader the full dialog height on a computer, as a PDF wants. */
  fill?: boolean;
  maxWidth?: 'sm' | 'md';
  children: ReactNode;
}) {
  const phone = useMediaQuery('(max-width:600px)');
  // PDFs and other documents fill a phone's screen in Qortal GO. Android
  // Back leaves reading mode first, as Escape does, then closes.
  const keepFullScreen = useQortalFullScreen(open, () => {
    if (!reading) {
      onClose();
      return;
    }
    onExitReading();
    keepFullScreen();
  });

  return (
    <Dialog
      open={open}
      onClose={(_event, reason) => {
        if (reading && reason === 'escapeKeyDown') {
          onExitReading();
          return;
        }
        onClose();
      }}
      fullWidth
      maxWidth={maxWidth}
      fullScreen={phone || reading}
      slotProps={{
        paper: {
          sx: reading
            ? // The app themes round and outline dialogs; a page edge to
              // edge reads better square.
              { borderRadius: 0, border: 'none' }
            : fill && !phone
              ? { height: 'calc(100% - 64px)' }
              : undefined,
        },
      }}
    >
      {reading ? null : (
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            py: phone ? 0.75 : 2,
            pl: phone ? 2 : 3,
            pr: phone ? 0.5 : 3,
          }}
        >
          <Typography
            component="span"
            noWrap
            fontWeight={700}
            sx={{ flex: 1, minWidth: 0, fontSize: phone ? '1rem' : undefined }}
          >
            {title}
          </Typography>
          {phone ? (
            <>
              <IconButton aria-label="Save" title="Save" onClick={onSave}>
                <DownloadIcon />
              </IconButton>
              <IconButton
                aria-label="Close preview"
                data-close-x="plain"
                title="Close"
                onClick={onClose}
              >
                <CloseIcon />
              </IconButton>
            </>
          ) : null}
        </DialogTitle>
      )}
      <DialogContent
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
          ...(reading ? { p: 0 } : { px: phone ? 1 : 3, pb: phone ? 1 : 2 }),
        }}
      >
        {children}
      </DialogContent>
      {reading ? null : phone ? (
        park ? (
          <DialogActions>{park}</DialogActions>
        ) : null
      ) : (
        <DialogActions>
          {park}
          <Button onClick={onSave}>Save</Button>
          <Button variant="contained" onClick={onClose}>
            Close
          </Button>
        </DialogActions>
      )}
    </Dialog>
  );
}

/**
 * One slim row above the document. In reading mode the same controls float
 * over the page as a pill that fades when left alone.
 */
export function ReaderToolbar({
  reading,
  shown,
  onActivity,
  children,
}: {
  reading: boolean;
  shown: boolean;
  onActivity: () => void;
  children: ReactNode;
}) {
  return (
    <Box
      role="toolbar"
      aria-label="Reader controls"
      aria-hidden={reading && !shown ? true : undefined}
      data-shown={shown ? 'true' : 'false'}
      onPointerDown={onActivity}
      sx={
        reading
          ? {
              position: 'absolute',
              left: '50%',
              bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
              transform: 'translateX(-50%)',
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              px: 0.75,
              py: 0.25,
              maxWidth: 'calc(100% - 16px)',
              overflowX: 'auto',
              whiteSpace: 'nowrap',
              borderRadius: 999,
              color: '#fff',
              bgcolor: 'rgba(16, 19, 26, 0.86)',
              backdropFilter: 'blur(8px)',
              boxShadow: '0 4px 18px rgba(0, 0, 0, 0.35)',
              transition: 'opacity 250ms ease',
              opacity: shown ? 1 : 0,
              pointerEvents: shown ? 'auto' : 'none',
              '& .Mui-disabled': { color: 'rgba(255, 255, 255, 0.32)' },
            }
          : {
              display: 'flex',
              alignItems: 'center',
              justifyContent: { xs: 'space-between', sm: 'center' },
              flexWrap: 'wrap',
              columnGap: { xs: 0.5, sm: 3 },
              flexShrink: 0,
              pb: 0.75,
              color: 'text.primary',
            }
      }
    >
      {children}
    </Box>
  );
}

export function ReaderGroup({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
      {children}
    </Box>
  );
}

export function ReaderButton({
  label,
  onClick,
  disabled,
  popup,
  children,
}: {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** Opens a menu. */
  popup?: boolean;
  children: ReactNode;
}) {
  return (
    <IconButton
      aria-label={label}
      aria-haspopup={popup ? 'menu' : undefined}
      title={label}
      color="inherit"
      disabled={disabled}
      onClick={onClick}
      sx={{ p: 0.875, '& svg': { fontSize: 22 } }}
    >
      {children}
    </IconButton>
  );
}

/** Page count or zoom level between two buttons; tappable when it resets. */
export function ReaderLabel({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const sx = {
    minWidth: 48,
    px: 0.5,
    py: 0.5,
    borderRadius: 1,
    justifyContent: 'center',
    fontSize: '0.875rem',
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'center',
    color: 'inherit',
  } as const;
  if (onClick) {
    return (
      <ButtonBase aria-label={label} title={label} onClick={onClick} sx={sx}>
        {children}
      </ButtonBase>
    );
  }
  return (
    <Typography component="span" aria-label={label} sx={sx}>
      {children}
    </Typography>
  );
}

export function ReaderFullscreenButton({
  reading,
  onToggle,
}: {
  reading: boolean;
  onToggle: () => void;
}) {
  return (
    <ReaderButton
      label={reading ? 'Exit full screen' : 'Full screen'}
      onClick={onToggle}
    >
      {reading ? <FullscreenExitIcon /> : <FullscreenIcon />}
    </ReaderButton>
  );
}
