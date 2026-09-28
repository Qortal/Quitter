import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { QortalAvatar } from './QortalAvatar';
import { QTUBE_SUPER_LIKE_MIN } from '../utils/qtubeStats';

const GOLD = '#E4B83F';
const PRESETS = [1, 5, 10, 25];
const MAX_MESSAGE = 500;

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    width: 'min(440px, calc(100% - 32px))',
    margin: 16,
    borderRadius: 18,
    border: `1px solid ${theme.palette.divider}`,
    backgroundImage: 'none',
  },
}));

const Preset = styled('button')<{ $selected: boolean }>(
  ({ theme, $selected }) => ({
    flex: '1 1 0',
    minWidth: 0,
    padding: theme.spacing(1, 0.5),
    borderRadius: 12,
    font: 'inherit',
    fontSize: 15,
    fontWeight: 800,
    cursor: 'pointer',
    color: $selected ? '#1A1406' : theme.palette.text.primary,
    background: $selected ? GOLD : 'transparent',
    border: `1.5px solid ${$selected ? GOLD : theme.palette.divider}`,
    transition: 'background-color 120ms ease, border-color 120ms ease',
    '&:hover': { borderColor: GOLD },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
  })
);

/** Choose an amount and a message for a Q-Tube SuperLike. */
export function QTubeSuperLikeDialog({
  open,
  channel,
  title,
  onClose,
  onSend,
}: {
  open: boolean;
  channel: string;
  title: string;
  onClose: () => void;
  onSend: (amount: number, comment: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(String(QTUBE_SUPER_LIKE_MIN));
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(String(QTUBE_SUPER_LIKE_MIN));
    setComment('');
    setSending(false);
  }, [open]);

  const value = Number(amount);
  const valid =
    /^\d+$/.test(amount) &&
    Number.isInteger(value) &&
    value >= QTUBE_SUPER_LIKE_MIN;

  const send = async () => {
    if (!valid || sending) return;
    setSending(true);
    try {
      await onSend(value, comment.trim());
    } finally {
      setSending(false);
    }
  };

  return (
    <StyledDialog
      open={open}
      onClose={sending ? undefined : onClose}
      aria-labelledby="qtube-superlike-title"
      onClick={(event) => event.stopPropagation()}
    >
      <DialogTitle
        id="qtube-superlike-title"
        sx={{ alignItems: 'center', display: 'flex', gap: 1, fontWeight: 800 }}
      >
        <AutoAwesomeRoundedIcon sx={{ color: GOLD }} />
        SuperLike on Q-Tube
      </DialogTitle>
      <DialogContent>
        <Box
          sx={{
            alignItems: 'center',
            bgcolor: (theme) =>
              alpha(GOLD, theme.palette.mode === 'dark' ? 0.1 : 0.12),
            borderRadius: '12px',
            display: 'flex',
            gap: 1.25,
            mb: 2,
            p: 1.25,
          }}
        >
          <QortalAvatar name={channel} sx={{ width: 36, height: 36 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 14, fontWeight: 750 }}>
              {channel}
            </Typography>
            <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12.5 }}>
              {title}
            </Typography>
          </Box>
        </Box>
        <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 1 }}>
          Amount in QORT
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
          {PRESETS.map((preset) => (
            <Preset
              key={preset}
              type="button"
              $selected={amount === String(preset)}
              aria-pressed={amount === String(preset)}
              onClick={() => setAmount(String(preset))}
            >
              {preset}
            </Preset>
          ))}
        </Box>
        <TextField
          fullWidth
          size="small"
          label="Other amount"
          value={amount}
          onChange={(event) =>
            setAmount(event.target.value.replace(/[^\d]/g, '').slice(0, 7))
          }
          error={Boolean(amount) && !valid}
          helperText={`Whole QORT, at least ${QTUBE_SUPER_LIKE_MIN}.`}
          inputProps={{
            inputMode: 'numeric',
            'aria-label': 'SuperLike amount',
          }}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          multiline
          minRows={2}
          maxRows={5}
          label="Message (optional)"
          value={comment}
          onChange={(event) =>
            setComment(event.target.value.slice(0, MAX_MESSAGE))
          }
          helperText={`${comment.length}/${MAX_MESSAGE} · Shown above the comments on Q-Tube.`}
        />
        <Typography
          sx={{
            color: 'text.secondary',
            fontSize: 12.5,
            lineHeight: 1.5,
            mt: 2,
          }}
        >
          Hub asks you to approve the payment to {channel}, then the SuperLike
          itself. Approve both within three minutes or Q-Tube will not count it.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ gap: 1, px: 3, pb: 2.5 }}>
        <Button
          onClick={onClose}
          disabled={sending}
          variant="outlined"
          sx={{ borderRadius: 999, fontWeight: 650, textTransform: 'none' }}
        >
          Cancel
        </Button>
        <Button
          onClick={() => void send()}
          disabled={!valid || sending}
          variant="contained"
          startIcon={
            sending ? <CircularProgress size={14} color="inherit" /> : undefined
          }
          sx={{
            bgcolor: GOLD,
            borderRadius: 999,
            color: '#1A1406',
            fontWeight: 800,
            px: 2.5,
            textTransform: 'none',
            '&:hover': { bgcolor: '#d4a92e' },
          }}
        >
          {sending ? 'Sending…' : `Send ${valid ? value : ''} QORT`}
        </Button>
      </DialogActions>
    </StyledDialog>
  );
}
