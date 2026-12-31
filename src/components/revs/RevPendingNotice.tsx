import { Button, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import { keyframes } from '@mui/system';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { useAtomValue, useSetAtom } from 'jotai';
import { QortalAvatar } from '../QortalAvatar';
import {
  describeRevPending,
  pendingTotal,
  revPendingAtom,
  revPendingSummaryAtom,
  type PendingRevActions,
} from '../../state/global/revPending';
import { accentWash } from '../../styles/theme/theme';
import { REV_EASE_OUT } from '../../utils/revMotion';

const FACES = 3;

const arrive = keyframes({
  from: { opacity: 0, transform: 'translateY(-6px) scale(0.98)' },
  to: { opacity: 1, transform: 'none' },
});

const beat = keyframes({
  '0%, 100%': { transform: 'scale(1)' },
  '12%': { transform: 'scale(1.16)' },
  '24%': { transform: 'scale(1)' },
  '36%': { transform: 'scale(1.1)' },
  '48%': { transform: 'scale(1)' },
});

const Card = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  margin: theme.spacing(1.5, 2),
  padding: theme.spacing(1.25, 1.25, 1.25, 1.5),
  borderRadius: 16,
  border: `1px solid ${accentWash(theme, 0.28)}`,
  backgroundColor: accentWash(theme, 0.08),
  animation: `${arrive} 0.32s ${REV_EASE_OUT} both`,
  '&[data-dense]': {
    margin: theme.spacing(1, 1.25),
    padding: theme.spacing(1, 1, 1, 1.25),
    borderRadius: 14,
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));

const Open = styled('button')(({ theme }) => ({
  appearance: 'none',
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: 0,
  border: 'none',
  background: 'none',
  color: theme.palette.text.primary,
  textAlign: 'left',
  font: 'inherit',
  cursor: 'pointer',
  borderRadius: 10,
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

const Badge = styled('span')({
  position: 'relative',
  flexShrink: 0,
  width: 34,
  height: 34,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  color: '#fff',
  background: 'var(--torq-like, #f91880)',
  '& svg': {
    fontSize: 18,
    animation: `${beat} 2.4s ease-in-out 0.4s 2`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '& svg': { animation: 'none' },
  },
});

const Faces = styled('span')(({ theme }) => ({
  display: 'flex',
  flexShrink: 0,
  '& .MuiAvatar-root': {
    width: 22,
    height: 22,
    fontSize: 11,
    border: `2px solid ${theme.palette.background.paper}`,
  },
  '& .MuiAvatar-root + .MuiAvatar-root': { marginLeft: -7 },
  // Narrow phones keep the room for the words.
  '@media (max-width: 400px)': { display: 'none' },
}));

function names(actions: PendingRevActions): string[] {
  const seen = new Set<string>();
  const ordered = [...Object.values(actions.likes), ...actions.reactions].sort(
    (a, b) => b.at - a.at
  );
  for (const item of ordered) {
    seen.add(item.revName);
    if (seen.size === FACES) break;
  }
  return [...seen];
}

/**
 * "Rev likes need your approval": shows while likes or reactions from
 * watching Revs wait to be saved. Approve asks Qortal once for all of them;
 * the rest of the card opens the list to look first.
 */
export function RevPendingNotice({
  dense = false,
  onOpen,
}: {
  /** Tighter, for the notifications panel. */
  dense?: boolean;
  /** Called after it opens the summary (to close a panel, say). */
  onOpen?: () => void;
}) {
  const pending = useAtomValue(revPendingAtom);
  const openSummary = useSetAtom(revPendingSummaryAtom);
  if (!pendingTotal(pending)) return null;

  const onlyReactions = !Object.keys(pending.likes).length;
  const show = (auto: boolean) => {
    openSummary({ auto });
    onOpen?.();
  };

  return (
    <Card
      role="region"
      aria-label="Waiting for your approval"
      data-testid="rev-pending-notice"
      data-dense={dense ? '' : undefined}
    >
      <Open type="button" onClick={() => show(false)}>
        <Badge aria-hidden>
          <FavoriteIcon />
        </Badge>
        <span style={{ minWidth: 0, flex: 1 }}>
          <Typography
            component="span"
            sx={{
              display: 'block',
              fontSize: dense ? 13 : 14,
              fontWeight: 700,
              lineHeight: 1.3,
            }}
          >
            {onlyReactions
              ? 'Rev reactions need your approval'
              : 'Rev likes need your approval'}
          </Typography>
          <Typography
            component="span"
            noWrap
            sx={{
              display: 'block',
              fontSize: dense ? 12 : 13,
              color: 'text.secondary',
            }}
          >
            {describeRevPending(pending)}
          </Typography>
        </span>
        <Faces aria-hidden>
          {names(pending).map((name) => (
            <QortalAvatar key={name} name={name} alt="" revRing={false}>
              {name[0]?.toUpperCase()}
            </QortalAvatar>
          ))}
        </Faces>
      </Open>
      <Button
        variant="contained"
        size="small"
        onClick={() => show(true)}
        sx={{ flexShrink: 0, borderRadius: 999, px: 1.75, fontWeight: 700 }}
      >
        Approve
      </Button>
    </Card>
  );
}
