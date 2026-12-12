import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';

export type SuperLikeWho = 'video' | 'post' | 'both';

const GOLD = '#E4B83F';

function Choice({
  title,
  detail,
  onClick,
}: {
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        alignItems: 'flex-start',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.25,
        px: 1.75,
        py: 1.25,
        textAlign: 'left',
        width: '100%',
        '&:hover, &:focus-visible': {
          bgcolor: (theme) =>
            alpha(GOLD, theme.palette.mode === 'dark' ? 0.16 : 0.12),
          borderColor: alpha(GOLD, 0.6),
        },
      }}
    >
      <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
      <Typography variant="body2" color="text.secondary">
        {detail}
      </Typography>
    </ButtonBase>
  );
}

/**
 * A post that carries someone else's Q-Tube video: a SuperLike can go to the
 * video's creator on Q-Tube, to whoever posted it on Torq, or to both, as
 * two SuperLikes each with its own amount and message.
 */
export function SuperLikeWhoDialog({
  open,
  channel,
  poster,
  onChoose,
  onClose,
}: {
  open: boolean;
  /** Who made the video: a Q-Tube SuperLike pays them. */
  channel: string;
  /** Who posted it: a Torq SuperLike pays them. */
  poster: string;
  onChoose: (who: SuperLikeWho) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      onClick={(event) => event.stopPropagation()}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle sx={{ pb: 1 }}>Who gets your SuperLike?</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Choice
            title={`${channel}, who made the video`}
            detail="A Q-Tube SuperLike: it shows on Q-Tube and here."
            onClick={() => onChoose('video')}
          />
          <Choice
            title={`${poster}, who posted it`}
            detail="A SuperLike on this post."
            onClick={() => onChoose('post')}
          />
          <Choice
            title="Both"
            detail="Two SuperLikes, one after the other, each with its own amount and message."
            onClick={() => onChoose('both')}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}
