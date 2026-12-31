import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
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
import {
  QTUBE_SUPER_LIKE_MIN,
  QTUBE_SUPER_LIKE_WINDOW_MS,
  qtubeSuperLikeStillCounts,
  type QTubeSuperLikeStage,
} from '../utils/qtubeStats';
import type { UnfinishedQTubeSuperLike } from '../state/global/superLikes';

const GOLD = '#E4B83F';
const PRESETS = [1, 5, 10, 25];
const MAX_MESSAGE = 500;
// Hub may never answer, so after this long the dialog can be closed. That
// doesn't withdraw Hub's request.
const CANCEL_AFTER_MS = 20_000;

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
    '&:hover:not(:disabled)': { borderColor: GOLD },
    '&:disabled': { cursor: 'default', opacity: 0.45 },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
  })
);

/**
 * Choose an amount and a message for a Q-Tube SuperLike. Once a payment for
 * it has gone out, the dialog only finishes that one: same payment, never a
 * second.
 */
export function QTubeSuperLikeDialog({
  open,
  channel,
  title,
  unfinished,
  onClose,
  onSend,
  onForget,
}: {
  open: boolean;
  channel: string;
  title: string;
  /** A payment made for this video whose SuperLike wasn't published. */
  unfinished?: UnfinishedQTubeSuperLike | null;
  onClose: () => void;
  onSend: (
    amount: number,
    comment: string,
    onStage: (stage: QTubeSuperLikeStage) => void
  ) => Promise<void>;
  /** Let a payment too old to count go, so a new SuperLike can be made. */
  onForget?: () => void;
}) {
  const [amount, setAmount] = useState(String(QTUBE_SUPER_LIKE_MIN));
  const [comment, setComment] = useState('');
  const [stage, setStage] = useState<QTubeSuperLikeStage | null>(null);
  const [cancelable, setCancelable] = useState(false);
  const sending = stage !== null;

  useEffect(() => {
    if (!open) return;
    // Closed while Hub was still asking: it opens on that SuperLike again.
    if (stage !== null) return;
    setAmount(String(unfinished?.amount ?? QTUBE_SUPER_LIKE_MIN));
    setComment(unfinished?.comment ?? '');
    // Reset only as it opens, not while the payment is being finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unfinished?.signature]);

  useEffect(() => {
    if (!sending) {
      setCancelable(false);
      return;
    }
    const timer = window.setTimeout(() => setCancelable(true), CANCEL_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [sending]);

  const value = unfinished ? unfinished.amount : Number(amount);
  const valid =
    Boolean(unfinished) ||
    (/^\d+$/.test(amount) &&
      Number.isInteger(value) &&
      value >= QTUBE_SUPER_LIKE_MIN);
  const late = unfinished
    ? !qtubeSuperLikeStillCounts(unfinished.paidAt)
    : false;
  const minutes = Math.round(QTUBE_SUPER_LIKE_WINDOW_MS / 60_000);
  // Hub is asking, and hasn't been for long: the dialog stays.
  const locked = sending && !cancelable;

  const send = async () => {
    if (!valid || sending) return;
    setStage(unfinished ? 'publishing' : 'paying');
    try {
      await onSend(value, comment.trim(), setStage);
    } finally {
      setStage(null);
    }
  };

  const close = () => {
    if (locked) return;
    onClose();
  };

  const sendLabel =
    stage === 'paying'
      ? 'Approve the payment in Hub…'
      : stage === 'publishing'
        ? 'Approve the SuperLike in Hub…'
        : unfinished
          ? 'Finish SuperLike'
          : `Send ${valid ? value : ''} QORT`;

  return (
    <StyledDialog
      open={open}
      onClose={close}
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
        {unfinished ? (
          <Box
            role="status"
            sx={{
              bgcolor: alpha(GOLD, 0.12),
              borderRadius: '12px',
              fontSize: 13.5,
              lineHeight: 1.5,
              mb: 2,
              px: 1.5,
              py: 1.25,
            }}
          >
            Your {unfinished.amount} QORT reached {channel}, but the SuperLike
            itself wasn’t published.{' '}
            {late
              ? `Q-Tube only counts a SuperLike published within ${minutes} minutes of its payment, so this one won’t count any more. Finishing it still publishes it with that payment; nothing is paid again.`
              : `Finish it now: Q-Tube only counts it when it’s published within ${minutes} minutes of the payment.`}
            {late && onForget ? (
              <Box component="span" sx={{ display: 'block', mt: 0.75 }}>
                <ButtonBase
                  onClick={onForget}
                  disabled={sending}
                  sx={{
                    color: 'text.secondary',
                    fontSize: 12.5,
                    fontWeight: 650,
                    textDecoration: 'underline',
                  }}
                >
                  Forget that payment and start a new SuperLike
                </ButtonBase>
              </Box>
            ) : null}
          </Box>
        ) : null}
        <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 1 }}>
          Amount in QORT
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
          {PRESETS.map((preset) => (
            <Preset
              key={preset}
              type="button"
              $selected={String(value) === String(preset)}
              aria-pressed={String(value) === String(preset)}
              disabled={sending || Boolean(unfinished)}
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
          value={unfinished ? String(unfinished.amount) : amount}
          disabled={sending || Boolean(unfinished)}
          onChange={(event) =>
            setAmount(event.target.value.replace(/[^\d]/g, '').slice(0, 7))
          }
          error={!unfinished && Boolean(amount) && !valid}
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
          disabled={sending}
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
          {unfinished
            ? 'Hub asks you to approve the SuperLike. The payment is already made.'
            : `Hub asks you to approve the payment to ${channel}, then the SuperLike itself. Approve both within ${minutes} minutes or Q-Tube will not count it.`}
        </Typography>
        {sending && cancelable ? (
          <Typography
            role="status"
            sx={{ fontSize: 12.5, lineHeight: 1.5, mt: 1 }}
          >
            Still waiting for Hub. Closing this won’t cancel the request there.
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ gap: 1, px: 3, pb: 2.5 }}>
        <Button
          onClick={close}
          disabled={locked}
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
          {sendLabel}
        </Button>
      </DialogActions>
    </StyledDialog>
  );
}
