import {
  useEffect,
  useMemo,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import {
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Collapse,
  Dialog,
  Drawer,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, styled, useTheme } from '@mui/material/styles';
import type {
  EmojiClickData,
  EmojiStyle,
  Theme as PickerTheme,
} from 'emoji-picker-react';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import AddReactionOutlinedIcon from '@mui/icons-material/AddReactionOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { QortalAvatar } from '../QortalAvatar';
import { EmojiPickerLoader, preloadEmojiPicker } from '../EmojiPickerLoader';
import { useBottomSheetDrag } from '../../hooks/useBottomSheetDrag';
import { useTextFieldMentions } from '../../hooks/useTextFieldMentions';
import {
  unfinishedStillCounts,
  useSendSuperLike,
  usableUnfinished,
  type SuperLikeStage,
} from '../../hooks/useSuperLikes';
import {
  DEFAULT_SUPER_LIKE_EMOJI,
  formatSuperLikeQort,
  loadQortBalance,
  SUPER_LIKE_EMOJI_CHOICES,
  SUPER_LIKE_MESSAGE_MAX,
  SUPER_LIKE_MIN,
  SUPER_LIKE_PRESETS,
  SUPER_LIKE_WINDOW_MS,
} from '../../utils/superLikes';
import { suppressPostNavigation } from '../../utils/textSelection';
import { plainMentionText } from '../../utils/plainMentions';
import {
  SUPER_GOLD,
  SUPER_GOLD_GRADIENT,
  superGoldText,
} from './superLikeStyle';
import { showFailure } from '../../utils/showFailure';
import { isHubDecline } from '../../utils/hubDecline';
import { recordError } from '../../utils/errorLog';

/** A payment costs a small fee on top of the amount. */
const FEE_ROOM = 0.01;

const SectionLabel = styled(Typography)({
  fontSize: 13,
  fontWeight: 750,
  letterSpacing: 0.1,
  marginBottom: 8,
});

const EmojiChoice = styled(ButtonBase)(({ theme }) => ({
  width: 42,
  height: 42,
  borderRadius: 14,
  fontSize: 23,
  lineHeight: 1,
  transition:
    'transform 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease',
  '&[aria-checked="true"]': {
    backgroundColor: alpha(
      SUPER_GOLD,
      theme.palette.mode === 'dark' ? 0.18 : 0.16
    ),
    boxShadow: `inset 0 0 0 2px ${SUPER_GOLD}`,
    transform: 'scale(1.06)',
  },
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': { backgroundColor: alpha(SUPER_GOLD, 0.1) },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

const Preset = styled(ButtonBase)(({ theme }) => ({
  flex: '1 1 0',
  minWidth: 0,
  height: 40,
  borderRadius: 12,
  fontSize: 15,
  fontWeight: 800,
  fontVariantNumeric: 'tabular-nums',
  color: theme.palette.text.primary,
  border: `1.5px solid ${theme.palette.divider}`,
  transition:
    'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
  '&[aria-pressed="true"]': {
    color: '#1A1406',
    background: SUPER_GOLD_GRADIENT,
    borderColor: SUPER_GOLD,
  },
  '&.Mui-disabled': { opacity: 0.45 },
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': { borderColor: SUPER_GOLD },
  },
}));

const PreviewCard = styled(Box)(({ theme }) => ({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: theme.spacing(1.5, 1.75),
  borderRadius: 16,
  overflow: 'hidden',
  backgroundColor: alpha(
    SUPER_GOLD,
    theme.palette.mode === 'dark' ? 0.08 : 0.08
  ),
  border: `1px solid ${alpha(SUPER_GOLD, 0.35)}`,
  '&::after': {
    // The same gold edge a SuperLiked post gets.
    content: '""',
    position: 'absolute',
    inset: -1,
    borderRadius: 'inherit',
    border: `1.5px solid ${SUPER_GOLD}`,
    WebkitMaskImage:
      'linear-gradient(to top, #000 0, #000 10px, transparent 34px)',
    maskImage: 'linear-gradient(to top, #000 0, #000 10px, transparent 34px)',
    pointerEvents: 'none',
  },
  '@keyframes torqSuperLikeEmojiPop': {
    '0%': { transform: 'scale(0.4) rotate(-20deg)' },
    '60%': { transform: 'scale(1.25) rotate(6deg)' },
    '100%': { transform: 'scale(1) rotate(0deg)' },
  },
  '& .preview-emoji': {
    animation: 'torqSuperLikeEmojiPop 380ms cubic-bezier(0.2, 0.85, 0.2, 1)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    '& .preview-emoji': { animation: 'none' },
  },
}));

const Sheet = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderTopLeftRadius: 22,
  borderTopRightRadius: 22,
  borderTop: `2px solid ${alpha(SUPER_GOLD, 0.75)}`,
  boxShadow: theme.shadows[16],
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 'calc(var(--torq-app-height, 100vh) * 0.92)',
  overflow: 'hidden',
  paddingBottom: 'env(safe-area-inset-bottom)',
}));

const Handle = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: '10px 0 2px',
  touchAction: 'none',
  flexShrink: 0,
  '&::after': {
    content: '""',
    width: 36,
    height: 4,
    borderRadius: 999,
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(0, 0, 0, 0.18)',
  },
}));

/** The sheet is portaled, but React still bubbles its events to the post card. */
const stopBubble = (event: SyntheticEvent) => event.stopPropagation();

export interface SuperLikeTarget {
  postId: string;
  author: string;
  /** A line of the post, to show what is being SuperLiked. */
  snippet?: string;
  /** Reply rather than post, for the wording. */
  isReply?: boolean;
  /**
   * A Rev rather than a post: its message stays in the SuperLike, since a
   * post reply to a Rev would show nowhere.
   */
  isRev?: boolean;
}

function targetWord(target: SuperLikeTarget): string {
  return target.isRev ? 'Rev' : target.isReply ? 'reply' : 'post';
}

// Hub may never answer (its window closed, or the node went quiet), so after
// this long the dialog can be closed. That doesn't withdraw Hub's request.
const CANCEL_AFTER_MS = 20_000;

/**
 * Pick an emoji, an amount and a message, then send: Hub asks to approve the
 * payment, then the SuperLike. The SuperLike shows on the post as soon as
 * the payment is approved.
 */
export function SuperLikeDialog({
  open,
  target,
  onClose,
}: {
  open: boolean;
  target: SuperLikeTarget;
  onClose: () => void;
}) {
  const theme = useTheme();
  const phone = useMediaQuery('(max-width: 600px)');
  const { auth } = useGlobal();
  const viewer = auth?.name || '';
  const address = (auth as { address?: string } | null)?.address || '';
  const { send, unfinishedByPost, forgetUnfinished } = useSendSuperLike();
  const unfinished = usableUnfinished(unfinishedByPost[target.postId], viewer);
  const late = unfinished ? !unfinishedStillCounts(unfinished) : false;

  const [emoji, setEmoji] = useState(DEFAULT_SUPER_LIKE_EMOJI);
  const [emojiKey, setEmojiKey] = useState(0);
  const [amount, setAmount] = useState(String(SUPER_LIKE_PRESETS[1]));
  const [message, setMessage] = useState('');
  const [stage, setStage] = useState<SuperLikeStage | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setPickerOpen(false);
    // Closed while Hub was still asking: it opens on that SuperLike again.
    if (stage === null) {
      if (unfinished) {
        setEmoji(unfinished.emoji);
        setAmount(String(unfinished.amount));
        setMessage(unfinished.message);
      } else {
        setEmoji(DEFAULT_SUPER_LIKE_EMOJI);
        setAmount(String(SUPER_LIKE_PRESETS[1]));
        setMessage('');
      }
    }
    preloadEmojiPicker();
    let alive = true;
    void loadQortBalance(address).then((value) => {
      if (alive) setBalance(value);
    });
    return () => {
      alive = false;
    };
    // Reset only as it opens, not while the payment is being finished.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target.postId, address]);

  const value = Number(amount);
  const wholeAmount = /^\d+$/.test(amount) && Number.isInteger(value);
  const tooLittle = !wholeAmount || value < SUPER_LIKE_MIN;
  const tooMuch =
    !unfinished && balance != null && wholeAmount && value + FEE_ROOM > balance;
  const valid = Boolean(unfinished) || (!tooLittle && !tooMuch);
  const sending = stage !== null;
  const [cancelable, setCancelable] = useState(false);
  useEffect(() => {
    if (!sending) {
      setCancelable(false);
      return;
    }
    const timer = window.setTimeout(() => setCancelable(true), CANCEL_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [sending]);
  // Hub is asking, and hasn't been for long: the dialog stays.
  const locked = sending && !cancelable;
  // Typing @ lists people, and the Q-Apps, websites and widgets they publish.
  const mentions = useTextFieldMentions({
    onChange: setMessage,
    maxLength: SUPER_LIKE_MESSAGE_MAX,
    enabled: open && !sending,
    onTooLong: () =>
      showError(
        `That won’t fit: a message can be up to ${SUPER_LIKE_MESSAGE_MAX} characters.`
      ),
  });

  const choices = useMemo(
    () =>
      SUPER_LIKE_EMOJI_CHOICES.includes(emoji)
        ? SUPER_LIKE_EMOJI_CHOICES
        : [...SUPER_LIKE_EMOJI_CHOICES.slice(0, -1), emoji],
    [emoji]
  );

  const pick = (next: string) => {
    setEmoji(next);
    setEmojiKey((key) => key + 1);
  };

  const close = () => {
    if (locked) return;
    suppressPostNavigation();
    onClose();
  };

  const submit = async () => {
    if (!valid || sending) return;
    // Set from the callback, so TypeScript can't narrow it to null.
    const reached: { stage: SuperLikeStage | null } = { stage: null };
    try {
      await send(
        {
          postId: target.postId,
          author: target.author,
          asReply: !target.isRev,
          amount: unfinished ? unfinished.amount : value,
          emoji,
          message,
        },
        (next) => {
          reached.stage = next;
          setStage(next);
        }
      );
      setStage(null);
      onClose();
      showSuccess(`SuperLike sent to ${target.author}`);
    } catch (error) {
      setStage(null);
      if (reached.stage === 'publishing') {
        // Paid, so it's said even after a decline: the next try only publishes.
        if (!isHubDecline(error)) recordError(error, 'SuperLike');
        showError(
          `The QORT reached ${target.author}, but the SuperLike wasn’t published. Press Finish SuperLike to try again.`
        );
      } else {
        showFailure(
          error,
          'The SuperLike wasn’t sent. Try again.',
          'SuperLike'
        );
      }
    }
  };

  // A post's SuperLike message is posted as a reply too; a Rev's isn't.
  const andReply = message.trim() && !target.isRev ? ' and your reply' : '';

  const sendLabel =
    stage === 'paying'
      ? 'Approve the payment in Hub…'
      : stage === 'publishing'
        ? 'Approve the SuperLike in Hub…'
        : unfinished
          ? 'Finish SuperLike'
          : `SuperLike${valid ? ` · ${formatSuperLikeQort(value)} QORT` : ''}`;

  const body: ReactNode = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2.25,
        px: phone ? 2 : 3,
        pb: 1,
      }}
    >
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.25 }}>
        <QortalAvatar
          name={target.author}
          alt=""
          revRing={false}
          sx={{ width: 34, height: 34 }}
        >
          {target.author[0]?.toUpperCase()}
        </QortalAvatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 750 }}>
            To {target.author}
          </Typography>
          <Typography noWrap sx={{ color: 'text.secondary', fontSize: 12.5 }}>
            {target.snippet?.trim() || `Their ${targetWord(target)}`}
          </Typography>
        </Box>
      </Box>

      {unfinished ? (
        <Box
          role="status"
          sx={{
            bgcolor: alpha(SUPER_GOLD, 0.12),
            borderRadius: 3,
            fontSize: 13.5,
            lineHeight: 1.5,
            px: 1.5,
            py: 1.25,
          }}
        >
          Your {formatSuperLikeQort(unfinished.amount)} QORT reached{' '}
          {target.author}, but the SuperLike itself wasn’t published.{' '}
          {late
            ? `A SuperLike only counts when it’s published within ${Math.round(SUPER_LIKE_WINDOW_MS / 60_000)} minutes of its payment, so this one won’t count any more. Finishing it still posts it with that payment; nothing is paid again.`
            : `Finish it now so it shows on the ${targetWord(target)}.`}
          {late ? (
            <Box component="span" sx={{ display: 'block', mt: 0.75 }}>
              <ButtonBase
                onClick={() => forgetUnfinished(target.postId)}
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

      <Box>
        <SectionLabel>Emoji</SectionLabel>
        <Box
          role="radiogroup"
          aria-label="SuperLike emoji"
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}
        >
          {choices.map((choice) => (
            <EmojiChoice
              key={choice}
              role="radio"
              aria-checked={emoji === choice}
              aria-label={choice}
              disabled={sending}
              onClick={() => {
                pick(choice);
                setPickerOpen(false);
              }}
            >
              {choice}
            </EmojiChoice>
          ))}
          <EmojiChoice
            aria-label="More emoji"
            aria-expanded={pickerOpen}
            disabled={sending}
            onClick={() => setPickerOpen((current) => !current)}
            sx={{ color: 'text.secondary' }}
          >
            <AddReactionOutlinedIcon />
          </EmojiChoice>
        </Box>
        <Collapse in={pickerOpen} unmountOnExit>
          <Box sx={{ mt: 1.25, display: 'flex', justifyContent: 'center' }}>
            <EmojiPickerLoader
              onEmojiClick={(data: EmojiClickData) => {
                pick(data.emoji);
                setPickerOpen(false);
              }}
              autoFocusSearch={false}
              emojiStyle={'native' as EmojiStyle}
              theme={
                (theme.palette.mode === 'dark'
                  ? 'dark'
                  : 'light') as PickerTheme
              }
              height={320}
              width="100%"
              lazyLoadEmojis
              previewConfig={{ showPreview: false }}
            />
          </Box>
        </Collapse>
      </Box>

      <Box>
        <Box sx={{ alignItems: 'baseline', display: 'flex', mb: 1 }}>
          <SectionLabel sx={{ mb: 0 }}>Amount</SectionLabel>
          {balance != null ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 12.5, ml: 'auto' }}
            >
              You have {formatSuperLikeQort(Math.floor(balance * 100) / 100)}{' '}
              QORT
            </Typography>
          ) : null}
        </Box>
        <Box sx={{ display: 'flex', gap: 1, mb: 1.25 }}>
          {SUPER_LIKE_PRESETS.map((preset) => (
            <Preset
              key={preset}
              aria-pressed={amount === String(preset)}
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
          value={amount}
          disabled={sending || Boolean(unfinished)}
          onChange={(event) =>
            setAmount(event.target.value.replace(/[^\d]/g, '').slice(0, 7))
          }
          error={Boolean(amount) && !unfinished && (tooLittle || tooMuch)}
          helperText={
            tooMuch
              ? 'More than you have.'
              : `Whole QORT, at least ${SUPER_LIKE_MIN}. It goes straight to ${target.author}.`
          }
          InputProps={{
            endAdornment: <InputAdornment position="end">QORT</InputAdornment>,
          }}
          inputProps={{
            inputMode: 'numeric',
            'aria-label': 'SuperLike amount',
          }}
        />
      </Box>

      <TextField
        fullWidth
        multiline
        minRows={2}
        maxRows={5}
        label="Message (optional)"
        placeholder="Say why you loved it"
        value={message}
        disabled={sending}
        inputRef={mentions.fieldRef}
        inputProps={mentions.inputProps}
        onChange={(event) => {
          setMessage(event.target.value.slice(0, SUPER_LIKE_MESSAGE_MAX));
          mentions.follow();
        }}
        helperText={`${message.length}/${SUPER_LIKE_MESSAGE_MAX} · ${target.isRev ? 'Shown with your SuperLike on the Rev.' : 'Posted as your reply too, in gold, so people can answer it.'}`}
      />
      {/* Inside the dialog, so the list's taps stop where the dialog's do. */}
      {mentions.menu}

      <PreviewCard aria-label="Preview">
        <Box sx={{ position: 'relative', flexShrink: 0 }}>
          <QortalAvatar
            name={viewer}
            alt=""
            revRing={false}
            sx={{
              width: 40,
              height: 40,
              boxShadow: `0 0 0 2px ${alpha(SUPER_GOLD, 0.8)}`,
            }}
          >
            {viewer[0]?.toUpperCase()}
          </QortalAvatar>
          <Box
            key={emojiKey}
            className="preview-emoji"
            sx={{
              alignItems: 'center',
              bgcolor: 'background.paper',
              borderRadius: '50%',
              bottom: -5,
              boxShadow: `0 0 0 1px ${alpha(SUPER_GOLD, 0.6)}`,
              display: 'flex',
              fontSize: 15,
              height: 24,
              justifyContent: 'center',
              position: 'absolute',
              right: -7,
              width: 24,
            }}
          >
            {emoji}
          </Box>
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 750 }}>
            {viewer || 'You'}
          </Typography>
          <Typography
            noWrap
            sx={{
              color: (t) =>
                message.trim()
                  ? t.palette.text.primary
                  : t.palette.text.secondary,
              fontSize: 13,
              fontStyle: message.trim() ? 'normal' : 'italic',
            }}
          >
            {plainMentionText(message).trim() || 'No message'}
          </Typography>
        </Box>
        <Typography
          sx={{
            alignItems: 'center',
            color: superGoldText,
            display: 'flex',
            flexShrink: 0,
            fontSize: 14,
            fontWeight: 800,
            gap: 0.5,
          }}
        >
          <AutoAwesomeRoundedIcon sx={{ fontSize: 15 }} />
          {valid
            ? formatSuperLikeQort(unfinished ? unfinished.amount : value)
            : '–'}
        </Typography>
      </PreviewCard>

      <Typography
        sx={{ color: 'text.secondary', fontSize: 12.5, lineHeight: 1.5 }}
      >
        {unfinished
          ? `Hub asks you to approve the SuperLike${andReply}. The payment is already made.`
          : `Hub asks you to approve the payment to ${target.author}, then the SuperLike${andReply}. Sent QORT can’t be taken back.`}
      </Typography>
      {sending && cancelable ? (
        <Typography
          role="status"
          sx={{ color: 'text.primary', fontSize: 12.5, lineHeight: 1.5 }}
        >
          Still waiting for Hub. Closing this won’t cancel the request there.
        </Typography>
      ) : null}
    </Box>
  );

  const actions = (
    <Box
      sx={{
        display: 'flex',
        gap: 1,
        justifyContent: 'flex-end',
        px: phone ? 2 : 3,
        pt: 1.5,
        pb: phone ? 2 : 2.5,
      }}
    >
      <Button
        onClick={close}
        disabled={locked}
        variant="outlined"
        sx={{ borderRadius: 999, fontWeight: 650, textTransform: 'none' }}
      >
        Cancel
      </Button>
      <Button
        onClick={() => void submit()}
        disabled={!valid || sending}
        variant="contained"
        data-testid="superlike-send"
        startIcon={
          sending ? (
            <CircularProgress size={14} color="inherit" />
          ) : (
            <AutoAwesomeRoundedIcon />
          )
        }
        sx={{
          background: SUPER_GOLD_GRADIENT,
          borderRadius: 999,
          boxShadow: `0 4px 14px -6px ${alpha(SUPER_GOLD, 0.9)}`,
          color: '#1A1406',
          flex: phone ? 1 : undefined,
          fontWeight: 800,
          px: 2.5,
          textTransform: 'none',
          '&:hover': {
            background: SUPER_GOLD_GRADIENT,
            filter: 'brightness(1.05)',
          },
          '&.Mui-disabled': {
            background: alpha(SUPER_GOLD, 0.35),
            color: 'rgba(26,20,6,0.6)',
          },
        }}
      >
        {sendLabel}
      </Button>
    </Box>
  );

  const title = (
    <Box
      sx={{
        alignItems: 'center',
        display: 'flex',
        gap: 1,
        px: phone ? 2 : 3,
        pt: phone ? 0.5 : 2.5,
        pb: 1.5,
      }}
    >
      <AutoAwesomeRoundedIcon sx={{ color: SUPER_GOLD }} />
      <Typography
        id="superlike-title"
        component="h2"
        sx={{ fontSize: 19, fontWeight: 800, flex: 1 }}
      >
        SuperLike
      </Typography>
      <IconButton
        aria-label="Close"
        onClick={close}
        disabled={locked}
        size="small"
      >
        <CloseRoundedIcon fontSize="small" />
      </IconButton>
    </Box>
  );

  const sheetDrag = useBottomSheetDrag(close);

  if (phone) {
    return (
      <Drawer
        anchor="bottom"
        open={open}
        onClose={close}
        onClick={stopBubble}
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onTouchStart={stopBubble}
        slotProps={{
          paper: {
            sx: {
              backgroundColor: 'transparent',
              boxShadow: 'none',
              overflow: 'visible',
            },
          },
        }}
      >
        <Sheet
          ref={sheetDrag.paperRef}
          role="dialog"
          aria-labelledby="superlike-title"
        >
          <Handle />
          {title}
          <Box sx={{ overflowY: 'auto', overscrollBehavior: 'contain' }}>
            {body}
          </Box>
          {actions}
        </Sheet>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      aria-labelledby="superlike-title"
      onClick={stopBubble}
      onPointerDown={stopBubble}
      onMouseDown={stopBubble}
      onTouchStart={stopBubble}
      PaperProps={{
        sx: {
          width: 'min(460px, calc(100% - 32px))',
          margin: 2,
          borderRadius: '20px',
          border: `1px solid ${alpha(SUPER_GOLD, 0.4)}`,
          backgroundImage: 'none',
          boxShadow: `0 24px 60px -20px rgba(0,0,0,0.45), 0 0 0 4px ${alpha(SUPER_GOLD, 0.06)}`,
        },
      }}
    >
      {title}
      <Box sx={{ overflowY: 'auto' }}>{body}</Box>
      {actions}
    </Dialog>
  );
}
