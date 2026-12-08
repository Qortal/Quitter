import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import {
  Button,
  CircularProgress,
  Dialog,
  Slide,
  Typography,
  useMediaQuery,
} from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import { keyframes, styled } from '@mui/system';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import FavoriteIcon from '@mui/icons-material/Favorite';
import HeartBrokenOutlinedIcon from '@mui/icons-material/HeartBrokenOutlined';
import { useAtomValue, useSetAtom } from 'jotai';
import { ConfirmDialog } from '../ConfirmDialog';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevPendingFlush } from '../../hooks/useRevPendingFlush';
import {
  describeRevPending,
  discardRevPendingAtom,
  pendingTotal,
  revPendingAtom,
  revPendingSummaryAtom,
  type PendingRevActions,
} from '../../state/global/revPending';
import { revPosterIdentifier } from '../../utils/revQdn';
import { REV_EASE_OUT, REV_SPRING } from '../../utils/revMotion';

const SAVED_CLOSE_MS = 1400;
const MAX_ROWS = 8;
const LIKE_COLOR = 'var(--torq-like, #f91880)';

const rise = keyframes({
  from: { opacity: 0, transform: 'translateY(10px)' },
  to: { opacity: 1, transform: 'none' },
});

const pop = keyframes({
  from: { transform: 'scale(0.4)', opacity: 0 },
  to: { transform: 'scale(1)', opacity: 1 },
});

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const Header = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '18px 20px 10px',
});

const HeartBadge = styled('div')({
  flexShrink: 0,
  width: 40,
  height: 40,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  color: '#fff',
  background: LIKE_COLOR,
  boxShadow: '0 6px 16px rgba(249, 24, 128, 0.32)',
  '& svg': { fontSize: 22 },
});

const Rows = styled('ul')({
  listStyle: 'none',
  margin: 0,
  padding: '4px 12px 8px',
  maxHeight: 'min(48vh, 360px)',
  overflowY: 'auto',
});

const Row = styled('li')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '6px 8px',
  borderRadius: 12,
  animation: `${rise} 0.26s ${REV_EASE_OUT} both`,
  '&:hover': { backgroundColor: theme.palette.action.hover },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));

const Thumb = styled('div')(({ theme }) => ({
  flexShrink: 0,
  width: 30,
  height: 53,
  borderRadius: 6,
  overflow: 'hidden',
  backgroundColor: theme.palette.action.selected,
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
}));

const Mark = styled('span')({
  marginLeft: 'auto',
  flexShrink: 0,
  fontSize: 22,
  lineHeight: 1,
  '& svg': { fontSize: 22, display: 'block' },
});

const Status = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  margin: '4px 20px 0',
  padding: '10px 12px',
  borderRadius: 12,
  fontSize: 14,
  lineHeight: 1.35,
  color: theme.palette.text.secondary,
  backgroundColor: theme.palette.action.hover,
  animation: `${rise} 0.22s ${REV_EASE_OUT} both`,
  '&[data-state="saved"]': {
    color: theme.palette.success.main,
    fontWeight: 700,
  },
  '& [data-check]': {
    animation: `${pop} 0.36s ${REV_SPRING}`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    '& [data-check]': { animation: 'none' },
  },
}));

const Actions = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '14px 20px max(18px, env(safe-area-inset-bottom))',
  '& .spacer': { flex: 1 },
});

type State = 'idle' | 'saving' | 'saved' | 'declined' | 'failed';

function Poster({
  name,
  revIdentifier,
}: {
  name: string;
  revIdentifier: string;
}) {
  const poster = useQdnImageSrc(
    name,
    'IMAGE',
    revPosterIdentifier(revIdentifier)
  );
  return (
    <Thumb aria-hidden>
      {!poster.failed && (
        <img
          src={poster.src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={poster.onError}
        />
      )}
    </Thumb>
  );
}

/**
 * What you liked and reacted to while watching Revs, saved to QDN in one
 * go. After watching it asks Hub straight away; from Notifications it waits
 * for a tap. Anything not saved keeps waiting in Notifications. It can be
 * put away while Hub asks: the request carries on without it.
 */
export function RevPendingSummary() {
  const request = useAtomValue(revPendingSummaryAtom);
  const setRequest = useSetAtom(revPendingSummaryAtom);
  const pending = useAtomValue(revPendingAtom);
  const discard = useSetAtom(discardRevPendingAtom);
  const { flush } = useRevPendingFlush();
  const phone = useMediaQuery('(max-width:600px)');
  const [open, setOpen] = useState(true);
  const [state, setState] = useState<State>('idle');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // While saving, the list stays as it was asked for.
  const [asked, setAsked] = useState<PendingRevActions>(pending);
  const startedRef = useRef(false);
  const aliveRef = useRef(true);

  const busy = state === 'saving' || state === 'saved';
  const list = busy ? asked : pending;
  const close = () => setOpen(false);

  const save = async () => {
    setAsked(pending);
    setState('saving');
    const result = await flush();
    if (!aliveRef.current) return;
    if (result === 'nothing') close();
    else setState(result);
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!request?.auto || startedRef.current) return;
    startedRef.current = true;
    void save();
    // Asks once, as it opens after watching.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.auto]);

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = window.setTimeout(() => setOpen(false), SAVED_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  // Nothing left to look at (saved or discarded elsewhere).
  useEffect(() => {
    if (!busy && !pendingTotal(pending)) setOpen(false);
  }, [busy, pending]);

  const likes = Object.values(list.likes).sort((a, b) => a.at - b.at);
  const rows = [
    ...likes.map((like) => ({
      key: `like-${like.revIdentifier}`,
      name: like.revName,
      revIdentifier: like.revIdentifier,
      text: like.liked ? 'Liked' : 'Unliked',
      mark: like.emoji ? (
        <span
          role="img"
          aria-label={like.liked ? 'Like' : 'Unlike'}
          style={
            like.liked ? undefined : { filter: 'grayscale(1)', opacity: 0.55 }
          }
        >
          {like.emoji}
        </span>
      ) : like.liked ? (
        <FavoriteIcon sx={{ color: LIKE_COLOR }} aria-label="Like" />
      ) : (
        <HeartBrokenOutlinedIcon
          sx={{ color: 'text.secondary' }}
          aria-label="Unlike"
        />
      ),
    })),
    ...list.reactions.map((reaction) => ({
      key: `reaction-${reaction.id}`,
      name: reaction.revName,
      revIdentifier: reaction.revIdentifier,
      text: 'Reacted to',
      mark: (
        <span role="img" aria-label={`Reaction ${reaction.emoji}`}>
          {reaction.emoji}
        </span>
      ),
    })),
  ];
  const visible = rows.slice(0, MAX_ROWS);

  return (
    <Dialog
      open={open}
      onClose={close}
      fullWidth
      maxWidth="xs"
      slots={phone ? { transition: SlideUp } : undefined}
      slotProps={{ transition: { onExited: () => setRequest(null) } }}
      aria-labelledby="rev-pending-title"
      data-testid="rev-pending-summary"
      sx={
        phone
          ? {
              '& .MuiDialog-container': { alignItems: 'flex-end' },
              '& .MuiDialog-paper': {
                m: 0,
                width: '100%',
                maxWidth: '100%',
                borderRadius: '22px 22px 0 0',
              },
            }
          : { '& .MuiDialog-paper': { borderRadius: '20px' } }
      }
    >
      <Header>
        <HeartBadge aria-hidden>
          <FavoriteIcon />
        </HeartBadge>
        <div style={{ minWidth: 0 }}>
          <Typography
            id="rev-pending-title"
            sx={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}
          >
            From watching Revs
          </Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
            {describeRevPending(list) || 'Nothing waiting'}
          </Typography>
        </div>
      </Header>

      <Rows aria-label="Likes and reactions">
        {visible.map((row, index) => (
          <Row
            key={row.key}
            style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
          >
            <Poster name={row.name} revIdentifier={row.revIdentifier} />
            <Typography sx={{ fontSize: 15, minWidth: 0 }} noWrap>
              <strong>{row.text}</strong> {row.name}’s Rev
            </Typography>
            <Mark>{row.mark}</Mark>
          </Row>
        ))}
        {rows.length > visible.length && (
          <Typography
            component="li"
            sx={{ px: 1, py: 0.75, fontSize: 14, color: 'text.secondary' }}
          >
            and {rows.length - visible.length} more
          </Typography>
        )}
      </Rows>

      {state !== 'idle' && (
        <Status key={state} data-state={state} role="status">
          {state === 'saving' && (
            <>
              <CircularProgress size={18} aria-hidden />
              Approve in Qortal to save them all at once.
            </>
          )}
          {state === 'saved' && (
            <>
              <CheckRoundedIcon data-check="" aria-hidden />
              Saved
            </>
          )}
          {state === 'declined' && (
            <>Not saved yet. They’ll wait in your notifications.</>
          )}
          {state === 'failed' && (
            <>Couldn’t save them. They’ll wait in your notifications.</>
          )}
        </Status>
      )}

      <Actions>
        {!busy && (
          <Button
            color="inherit"
            onClick={() => setConfirmDiscard(true)}
            sx={{ color: 'text.secondary' }}
          >
            Discard
          </Button>
        )}
        <span className="spacer" />
        {state === 'saving' && <Button onClick={close}>Hide</Button>}
        {!busy && <Button onClick={close}>Later</Button>}
        {!busy && (
          <Button
            variant="contained"
            onClick={() => void save()}
            sx={{ borderRadius: 999, px: 2.5 }}
          >
            {state === 'declined' || state === 'failed'
              ? 'Try again'
              : 'Approve'}
          </Button>
        )}
      </Actions>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard these?"
        message="Your likes and reactions from watching Revs won't be saved."
        confirmText="Discard"
        onConfirm={() => {
          setConfirmDiscard(false);
          discard();
          close();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </Dialog>
  );
}
