import { useSyncExternalStore } from 'react';
import { Button, Snackbar } from '@mui/material';
import {
  forgetDiscardedDraft,
  readDiscardedDraft,
  subscribeDiscardedDraft,
  undoDiscardedDraft,
} from '../utils/composerDrafts';

/** How long Undo stays up after a composer's ✕. */
export const DRAFT_UNDO_MS = 6000;

/** "Draft discarded · Undo", for a few seconds after a composer's ✕. */
export function DraftUndoToast() {
  const discarded = useSyncExternalStore(
    subscribeDiscardedDraft,
    readDiscardedDraft
  );

  return (
    <Snackbar
      // A new discard starts its own few seconds.
      key={discarded?.id}
      open={Boolean(discarded)}
      autoHideDuration={DRAFT_UNDO_MS}
      onClose={(_event, reason) => {
        // A tap elsewhere isn't a no to Undo.
        if (reason !== 'clickaway') forgetDiscardedDraft();
      }}
      message="Draft discarded"
      action={
        <Button
          color="inherit"
          size="small"
          sx={{ fontWeight: 800 }}
          onClick={undoDiscardedDraft}
        >
          Undo
        </Button>
      }
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{
        // Phones: lower left, clear of the post button at the lower right.
        '@media (max-width: 1000px)': {
          left: 12,
          right: 'auto',
          // Centred, MUI shifts it back by half its width from 600px up.
          transform: 'none',
          bottom:
            'calc(var(--torq-mobile-nav-height) + var(--torq-safe-bottom) + 12px)',
          maxWidth: 'calc(100vw - 96px)',
        },
      }}
    />
  );
}
