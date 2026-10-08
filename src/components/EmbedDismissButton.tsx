import CloseIcon from '@mui/icons-material/Close';
import { IconButton, Tooltip } from '@mui/material';

export const EMBED_DISMISS_NOTE =
  'This removes the card. The link stays in your text.';

export function EmbedDismissButton({
  onDismiss,
  label = EMBED_DISMISS_NOTE,
}: {
  onDismiss: () => void;
  /** What removing it does, when not leaving a link behind. */
  label?: string;
}) {
  return (
    <Tooltip arrow placement="top" title={label}>
      <IconButton
        aria-label={label}
        data-close-x="plain"
        data-post-control=""
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          onDismiss();
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        size="small"
        sx={{
          color: 'text.secondary',
          position: 'absolute',
          right: 4,
          top: 4,
          zIndex: 2,
        }}
      >
        <CloseIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}
