import { useCallback, useEffect, useId, useRef } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { keyframes, styled } from '@mui/system';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import { REV_GOLD } from '../../styles/revRing';
import type { RevRow } from '../../utils/revQdn';
import { RevGrid, RevTile, type OpenSheet, type RevTileMenu } from './RevGrid';
import { REV_GOLD_FRAME } from './RevPosterFace';
import { createWatcher, type Watch } from './tileWatcher';

// The featured Rev in a gold frame, like the ring on an avatar. Its badge
// asks how wide the frame is (see FeaturedBadge in RevGrid).
const Frame = styled('div')({
  containerType: 'inline-size',
  containerName: 'featured-rev',
  alignSelf: 'center',
  padding: 2,
  borderRadius: 18,
  background: REV_GOLD_FRAME,
  boxShadow: '0 14px 30px -18px rgba(212, 172, 79, 0.8)',
});

const Inner = styled('div')({
  position: 'relative',
  borderRadius: 16,
  overflow: 'hidden',
  isolation: 'isolate',
});

// Your own profile with no Rev featured: room for one, and a way to pick it.
const Invite = styled('button')(({ theme }) => {
  const dark = theme.palette.mode === 'dark';
  return {
    alignSelf: 'center',
    boxSizing: 'border-box',
    width: '100%',
    aspectRatio: '9 / 16',
    margin: 0,
    padding: theme.spacing(1.5),
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing(1),
    borderRadius: 18,
    border: `1.5px dashed ${alpha(REV_GOLD, 0.75)}`,
    background: `linear-gradient(160deg, ${alpha(REV_GOLD, dark ? 0.2 : 0.16)}, ${alpha(REV_GOLD, 0.04)} 65%, transparent)`,
    color: theme.palette.text.primary,
    fontFamily: 'inherit',
    textAlign: 'center',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
    transition: 'border-color 160ms ease, transform 160ms ease',
    '& .badge': {
      width: 40,
      height: 40,
      borderRadius: '50%',
      display: 'grid',
      placeItems: 'center',
      color: '#2b1f06',
      background: REV_GOLD_FRAME,
      boxShadow: '0 6px 16px rgba(212, 172, 79, 0.35)',
      '& svg': { fontSize: 22 },
    },
    '& .title': { fontSize: 13.5, fontWeight: 800, lineHeight: 1.2 },
    '& .hint': {
      fontSize: 12,
      lineHeight: 1.35,
      color: theme.palette.text.secondary,
    },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    '@media (hover: hover)': {
      '&:hover': { borderColor: REV_GOLD, transform: 'translateY(-1px)' },
    },
    '&:active': { transform: 'scale(0.98)' },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  };
});

const pulse = keyframes({
  '0%, 100%': { opacity: 0.55 },
  '50%': { opacity: 1 },
});

const Placeholder = styled('div')(({ theme }) => ({
  alignSelf: 'center',
  width: '100%',
  aspectRatio: '9 / 16',
  borderRadius: 18,
  backgroundColor: alpha(REV_GOLD, theme.palette.mode === 'dark' ? 0.12 : 0.1),
  animation: `${pulse} 1.4s ease-in-out infinite`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));

interface FeaturedRevSlotProps {
  /** The featured Rev, once known and among the person's Revs. */
  row: RevRow | null;
  own: boolean;
  /** Whether the lookup has answered. */
  known: boolean;
  /** `from` is the Rev tapped, for the viewer to grow out of. */
  onOpen: (row: RevRow, from: HTMLElement) => void;
  onOpenSheet: OpenSheet;
  /** Your own featured Rev's options. */
  onMore: RevTileMenu;
  /** Your own profile with none featured: choose one. */
  onPick: () => void;
}

/**
 * The Rev someone features next to their calendar. Your own profile keeps
 * the place even with none featured, to pick one; someone else's shows it
 * only when there is one.
 */
export function FeaturedRevSlot({
  row,
  own,
  known,
  onOpen,
  onOpenSheet,
  onMore,
  onPick,
}: FeaturedRevSlotProps) {
  const watcher = useRef<ReturnType<typeof createWatcher> | null>(null);
  const watch = useCallback<Watch>((element, onVisible) => {
    if (!watcher.current) watcher.current = createWatcher();
    return watcher.current.watch(element, onVisible);
  }, []);
  useEffect(
    () => () => {
      watcher.current?.stop();
      watcher.current = null;
    },
    []
  );

  if (row) {
    return (
      <Frame data-testid="rev-featured">
        <Inner>
          <RevTile
            row={row}
            watch={watch}
            onOpen={onOpen}
            onLongPress={own ? onMore : undefined}
            onMore={own ? onMore : undefined}
            own={own}
            onOpenSheet={onOpenSheet}
            featured
            warm
          />
        </Inner>
      </Frame>
    );
  }
  if (!own) return null;
  if (!known) {
    return <Placeholder aria-hidden data-testid="rev-featured-loading" />;
  }
  return (
    <Invite type="button" onClick={onPick} data-testid="rev-featured-empty">
      <span className="badge" aria-hidden>
        <StarRoundedIcon />
      </span>
      <span className="title">Feature a Rev</span>
      <span className="hint">Pick one to show here</span>
    </Invite>
  );
}

interface FeaturedRevPickerProps {
  open: boolean;
  /** Your Revs, newest first. */
  rows: RevRow[];
  featuredIdentifier: string | null;
  onPick: (row: RevRow) => void;
  onClose: () => void;
}

/** Your Revs to choose the featured one from. */
export function FeaturedRevPicker({
  open,
  rows,
  featuredIdentifier,
  onPick,
  onClose,
}: FeaturedRevPickerProps) {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      scroll="paper"
      aria-labelledby={titleId}
      data-testid="rev-featured-picker"
    >
      <DialogTitle id={titleId} sx={{ fontWeight: 800, pb: 0.5 }}>
        Feature a Rev
      </DialogTitle>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ px: 3, pb: 1.5 }}
      >
        It shows next to your calendar, for everyone who opens your profile.
      </Typography>
      <DialogContent dividers sx={{ px: 0, py: { xs: 0, sm: 2 } }}>
        {open ? (
          <RevGrid
            rows={rows}
            onOpen={(row) => onPick(row)}
            featuredIdentifier={featuredIdentifier}
          />
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}
