import { useEffect, useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';

export type QTubeShareDisplay = 'card' | 'video';

const QTUBE_RED = '#e23d3d';

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    width: 'min(560px, calc(100% - 32px))',
    margin: 16,
    borderRadius: 18,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
    backgroundImage: 'none',
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 16px 48px rgba(0, 0, 0, 0.5)'
        : '0 16px 48px rgba(0, 0, 0, 0.14)',
  },
}));

const Option = styled('button')<{ $selected: boolean }>(
  ({ theme, $selected }) => ({
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.25),
    width: '100%',
    padding: theme.spacing(1.5),
    textAlign: 'left',
    font: 'inherit',
    color: theme.palette.text.primary,
    cursor: 'pointer',
    borderRadius: 14,
    border: `1.5px solid ${
      $selected ? theme.palette.primary.main : theme.palette.divider
    }`,
    background: $selected
      ? alpha(theme.palette.primary.main, 0.08)
      : 'transparent',
    boxShadow: $selected
      ? `0 0 0 3px ${alpha(theme.palette.primary.main, 0.18)}`
      : 'none',
    transition:
      'border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease',
    '&:hover': {
      borderColor: $selected
        ? theme.palette.primary.main
        : theme.palette.text.secondary,
    },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
  })
);

/** A small drawing of the post: the player, with or without the card around it. */
function Preview({ poster, card }: { poster?: string; card: boolean }) {
  const player = (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: '16 / 9',
        overflow: 'hidden',
        bgcolor: '#000',
        borderRadius: card ? 0 : '8px',
      }}
    >
      {poster ? (
        <Box
          component="img"
          src={poster}
          alt=""
          sx={{
            display: 'block',
            height: '100%',
            objectFit: 'cover',
            opacity: 0.85,
            width: '100%',
          }}
        />
      ) : null}
      <PlayArrowRoundedIcon
        sx={{
          color: '#fff',
          fontSize: 26,
          left: '50%',
          position: 'absolute',
          top: '50%',
          transform: 'translate(-50%, -50%)',
        }}
      />
    </Box>
  );
  if (!card) return <Box sx={{ pt: 0.5 }}>{player}</Box>;
  const line = (width: string, strong = false) => (
    <Box
      sx={{
        bgcolor: strong ? 'text.primary' : 'text.disabled',
        borderRadius: 999,
        height: strong ? 6 : 4,
        opacity: strong ? 0.75 : 0.5,
        width,
      }}
    />
  );
  return (
    <Box
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          backgroundImage: `linear-gradient(90deg, ${alpha(QTUBE_RED, 0.16)}, transparent 70%)`,
          display: 'flex',
          gap: 0.5,
          height: 14,
          px: 0.75,
        }}
      >
        <Box
          sx={{ bgcolor: QTUBE_RED, borderRadius: '3px', height: 7, width: 12 }}
        />
        {line('30%')}
      </Box>
      {player}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, p: 0.9 }}>
        {line('72%', true)}
        {line('46%')}
        <Box sx={{ display: 'flex', gap: 0.5, mt: 0.25 }}>
          <Box
            sx={{
              bgcolor: alpha(QTUBE_RED, 0.25),
              borderRadius: 999,
              height: 8,
              width: 26,
            }}
          />
          <Box
            sx={{
              bgcolor: 'rgba(228, 184, 63, 0.35)',
              borderRadius: 999,
              height: 8,
              width: 34,
            }}
          />
        </Box>
      </Box>
    </Box>
  );
}

function Choice({
  selected,
  title,
  body,
  preview,
  onSelect,
}: {
  selected: boolean;
  title: string;
  body: string;
  preview: ReactNode;
  onSelect: () => void;
}) {
  return (
    <Option
      type="button"
      role="radio"
      aria-checked={selected}
      $selected={selected}
      onClick={onSelect}
    >
      {preview}
      <Box>
        <Typography sx={{ fontSize: 14.5, fontWeight: 750, pr: 3 }}>
          {title}
        </Typography>
        <Typography
          sx={{ color: 'text.secondary', fontSize: 12.5, lineHeight: 1.45 }}
        >
          {body}
        </Typography>
      </Box>
      {selected ? (
        <CheckCircleRoundedIcon
          color="primary"
          sx={{ fontSize: 20, position: 'absolute', right: 10, bottom: 12 }}
        />
      ) : null}
    </Option>
  );
}

/**
 * Asked when a post with a linked Q-Tube video is published: show a card with
 * the video's details and Q-Tube reactions, or only the player.
 */
export function QTubeShareDialog({
  open,
  initial,
  title,
  poster,
  confirmLabel = 'Post',
  onCancel,
  onChoose,
}: {
  open: boolean;
  initial: QTubeShareDisplay;
  title?: string;
  poster?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onChoose: (display: QTubeShareDisplay) => void;
}) {
  const [choice, setChoice] = useState<QTubeShareDisplay>(initial);
  useEffect(() => {
    if (open) setChoice(initial);
  }, [initial, open]);

  return (
    <StyledDialog
      open={open}
      onClose={onCancel}
      aria-labelledby="qtube-share-title"
      onClick={(event) => event.stopPropagation()}
    >
      <DialogTitle
        id="qtube-share-title"
        sx={{ fontSize: 19, fontWeight: 800, pb: 0.5 }}
      >
        How should this Q-Tube video appear?
      </DialogTitle>
      <DialogContent sx={{ pb: 1 }}>
        {title ? (
          <Typography
            noWrap
            sx={{ color: 'text.secondary', fontSize: 13.5, mb: 2 }}
          >
            {title}
          </Typography>
        ) : (
          <Box sx={{ mb: 2 }} />
        )}
        <Box
          role="radiogroup"
          aria-label="Q-Tube video display"
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          }}
        >
          <Choice
            selected={choice === 'card'}
            onSelect={() => setChoice('card')}
            title="Video card"
            body="Title, channel, description, Q-Tube likes and SuperLikes, and a Watch on Q-Tube button."
            preview={<Preview poster={poster} card />}
          />
          <Choice
            selected={choice === 'video'}
            onSelect={() => setChoice('video')}
            title="Just the video"
            body="Only the player, like any other video in a post."
            preview={<Preview poster={poster} card={false} />}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={{ gap: 1, px: 3, pb: 2.5, pt: 1.5 }}>
        <Button
          onClick={onCancel}
          variant="outlined"
          sx={{
            borderRadius: 999,
            fontWeight: 650,
            px: 2.5,
            textTransform: 'none',
          }}
        >
          Cancel
        </Button>
        <Button
          onClick={() => onChoose(choice)}
          variant="contained"
          sx={{
            borderRadius: 999,
            fontWeight: 750,
            px: 3,
            textTransform: 'none',
          }}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </StyledDialog>
  );
}
