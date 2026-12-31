import { useEffect, useId, useState, type SyntheticEvent } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  TextField,
  Typography,
} from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import { loadQortBalance } from '../../utils/superLikes';
import {
  canAffordTip,
  parseTipAmount,
  TIP_PRESETS,
  tipFees,
  tipResourceCount,
  tipSendMayStillGo,
} from '../../utils/subwireTips';
import { formatTipQort } from './tipStyle';

const stop = (event: SyntheticEvent) => event.stopPropagation();

const Preset = styled(ButtonBase)(({ theme }) => ({
  flex: '1 1 0',
  minWidth: 0,
  height: 38,
  borderRadius: 12,
  fontSize: 15,
  fontWeight: 800,
  fontVariantNumeric: 'tabular-nums',
  color: theme.palette.text.primary,
  border: `1.5px solid ${theme.palette.divider}`,
  transition: 'background-color 120ms ease, border-color 120ms ease',
  '&[aria-pressed="true"]': {
    backgroundColor: alpha(theme.palette.primary.main, 0.16),
    borderColor: theme.palette.primary.main,
  },
  '&.Mui-disabled': { opacity: 0.45 },
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': { borderColor: theme.palette.primary.main },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

/**
 * The small sheet a tip is sent from: an amount (presets or typed), the
 * balance, and the comment's words, which can still be changed here. Cancel
 * changes nothing. Send waits until the balance covers the tip and every
 * fee: the payment's, and one per resource published after it.
 */
export function SubwireTipSheet({
  author,
  address,
  words,
  hasSubjectRecord,
  sending,
  error,
  onCancel,
  onSend,
}: {
  author: string;
  /** The viewer's address, whose balance pays. */
  address: string;
  /** The composer's words, to start from. */
  words: string;
  /** Whether the thread has its subject record; unknown counts as none. */
  hasSubjectRecord: boolean | null;
  sending: boolean;
  error: string | null;
  onCancel: () => void;
  onSend: (amount: number, words: string) => void;
}) {
  const titleId = useId();
  const [amount, setAmount] = useState(String(TIP_PRESETS[0]));
  const [text, setText] = useState(words);
  // undefined: still being read. null: couldn't be read.
  const [balance, setBalance] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void loadQortBalance(address).then((value) => {
      if (alive) setBalance(value);
    });
    return () => {
      alive = false;
    };
  }, [address]);

  const value = parseTipAmount(amount);
  const resources = tipResourceCount({
    words: Boolean(text.trim()),
    hasSubjectRecord: hasSubjectRecord === true,
  });
  const fees = tipFees(resources);
  const enough =
    value !== null && typeof balance === 'number'
      ? canAffordTip(balance, value, resources)
      : null;
  const canSend = enough === true && !sending;
  const helper =
    value === null
      ? 'Above 0, with at most 8 decimals.'
      : enough === false
        ? 'More than you have, with the fees.'
        : `Plus ${formatTipQort(fees)} QORT in fees. It goes straight to ${author}.`;

  return (
    <Dialog
      open
      onClose={sending ? undefined : onCancel}
      fullWidth
      maxWidth="xs"
      // Above the comments, which may be a sheet above another dialog.
      sx={{ zIndex: (theme) => theme.zIndex.modal + 2 }}
      onClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      aria-labelledby={titleId}
      slotProps={{ paper: { sx: { borderRadius: 3, m: 2 } } }}
    >
      <Box
        data-testid="subwire-tip-sheet"
        sx={{ display: 'grid', gap: 1.75, p: 2.25 }}
      >
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 1 }}>
          <VolunteerActivismIcon sx={{ color: 'primary.main' }} />
          <Typography
            id={titleId}
            sx={{ fontSize: '1.1rem', fontWeight: 750 }}
            noWrap
          >
            Tip {author}
          </Typography>
        </Box>
        <Box>
          <Box sx={{ alignItems: 'baseline', display: 'flex', mb: 1 }}>
            <Typography sx={{ fontSize: 13, fontWeight: 750 }}>
              Amount
            </Typography>
            <Typography
              data-testid="subwire-tip-balance"
              sx={{ color: 'text.secondary', fontSize: 12.5, ml: 'auto' }}
            >
              {balance === undefined
                ? 'Checking your balance…'
                : balance === null
                  ? "Your balance couldn't be read."
                  : `You have ${formatTipQort(balance)} QORT`}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1, mb: 1.25 }}>
            {TIP_PRESETS.map((preset) => (
              <Preset
                key={preset}
                aria-pressed={amount === String(preset)}
                aria-label={`${preset} QORT`}
                disabled={sending}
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
            disabled={sending}
            onChange={(event) =>
              setAmount(
                event.target.value
                  .replace(',', '.')
                  .replace(/[^\d.]/g, '')
                  .slice(0, 20)
              )
            }
            error={Boolean(amount) && (value === null || enough === false)}
            helperText={helper}
            inputProps={{ inputMode: 'decimal', 'aria-label': 'Tip amount' }}
          />
        </Box>
        <TextField
          fullWidth
          multiline
          minRows={2}
          maxRows={6}
          size="small"
          label="Your comment"
          placeholder="Optional"
          value={text}
          disabled={sending}
          onChange={(event) => setText(event.target.value)}
          helperText={
            text.trim()
              ? 'Published with your tip, as your comment on the article.'
              : 'Without words, only the tip is published.'
          }
          inputProps={{ 'aria-label': 'Words with your tip' }}
        />
        {tipSendMayStillGo() ? (
          <Typography
            data-testid="subwire-tip-may-still-go"
            sx={{ color: 'warning.main', fontSize: 13 }}
          >
            Your last tip may still go through. Check your balance before you
            tip again.
          </Typography>
        ) : null}
        {error ? (
          <Typography sx={{ color: 'error.main', fontSize: 13 }}>
            {error}
          </Typography>
        ) : null}
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
          <Button onClick={onCancel} disabled={sending}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!canSend}
            onClick={() => {
              if (canSend && value !== null) onSend(value, text);
            }}
          >
            {sending ? <CircularProgress size={18} color="inherit" /> : 'Send'}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}
