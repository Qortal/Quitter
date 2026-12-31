import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Box, Typography, useMediaQuery } from '@mui/material';
import HowToVoteRoundedIcon from '@mui/icons-material/HowToVoteRounded';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import type { PollVote } from '../hooks/usePollVotes';
import {
  POLL_VOTERS_COMPACT_WIDTH,
  POLL_VOTERS_LONG_PRESS_MS,
  estimatePollVotersPanelHeight,
  placePollVotersPanel,
  pollVotersPanelWidth,
} from '../utils/pollVotersPanel';
import { suppressPostNavigation } from '../utils/textSelection';

const MAX_VISIBLE_AVATARS = 3;

function formatPollVoteTime(timestamp: number): string {
  if (!timestamp) return '';
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.max(1, Math.round(seconds / 3600))}h ago`;
  return `${Math.max(1, Math.round(seconds / 86400))}d ago`;
}

function VoterRow({
  vote,
  compact,
  onSelect,
}: {
  vote: PollVote;
  compact?: boolean;
  onSelect?: (userName: string) => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onSelect?.(vote.userName);
      }}
      sx={{
        alignItems: 'center',
        bgcolor: 'transparent',
        border: 0,
        color: 'inherit',
        cursor: onSelect ? 'pointer' : 'default',
        display: 'flex',
        gap: 1.25,
        minHeight: compact ? 48 : 44,
        px: compact ? 1.75 : 2,
        py: compact ? 1.125 : 1,
        textAlign: 'left',
        width: '100%',
        '&:hover, &:focus-visible': {
          bgcolor: 'action.hover',
          outline: 'none',
        },
      }}
    >
      <QortalAvatar
        name={vote.userName}
        alt={`${vote.userName} avatar`}
        revRingTap
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
          fontSize: compact ? 14 : 13,
          height: compact ? 36 : 32,
          width: compact ? 36 : 32,
        }}
      >
        {vote.userName[0]?.toUpperCase()}
      </QortalAvatar>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography noWrap sx={{ fontSize: compact ? 14 : 13, fontWeight: 700, lineHeight: 1.25 }}>
          <QortalDisplayName name={vote.userName} />
        </Typography>
        <Typography noWrap sx={{ color: 'text.secondary', fontSize: compact ? 13 : 12 }}>
          <QortalDisplayName name={vote.userName} prefix="@" />
        </Typography>
      </Box>
      {vote.timestamp ? (
        <Typography
          sx={{ color: 'text.secondary', flexShrink: 0, fontSize: compact ? 12 : 11 }}
        >
          {formatPollVoteTime(vote.timestamp)}
        </Typography>
      ) : null}
    </Box>
  );
}

export function PollVoters({
  optionText,
  voters,
  percent,
  onUserClick,
}: {
  optionText: string;
  voters: PollVote[];
  percent?: number;
  onUserClick?: (userName: string) => void;
}) {
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [coords, setCoords] = useState({
    left: 12,
    top: 12,
    width: 280,
    maxHeight: 280,
    placement: 'above' as 'above' | 'below',
  });
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const longPressTimerRef = useRef<number | undefined>(undefined);
  const longPressFiredRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = undefined;
    }
    pointerStartRef.current = null;
  }, []);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  }, []);

  const closePanel = useCallback(() => {
    cancelClose();
    clearLongPress();
    setOpen(false);
  }, [cancelClose, clearLongPress]);

  const openPanel = useCallback(() => {
    cancelClose();
    setOpen(true);
  }, [cancelClose]);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 180);
  }, [cancelClose]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    if (!trigger) return;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const measured = panelRef.current?.getBoundingClientRect();
    const next = placePollVotersPanel({
      trigger,
      viewportWidth,
      viewportHeight,
      panelWidth: pollVotersPanelWidth(viewportWidth),
      panelHeight:
        measured?.height || estimatePollVotersPanelHeight(voters.length),
    });
    setCompact(viewportWidth <= POLL_VOTERS_COMPACT_WIDTH);
    setCoords(next);
  }, [voters.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onReposition = () => updatePosition();
    const onKeyDown = (event: Event) => {
      if ((event as globalThis.KeyboardEvent).key === 'Escape') {
        closePanel();
      }
    };
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closePanel, open, updatePosition]);

  useEffect(() => () => {
    cancelClose();
    clearLongPress();
  }, [cancelClose, clearLongPress]);

  if (voters.length === 0) {
    if (typeof percent !== 'number') return null;
    return (
      <Typography
        component="span"
        sx={{
          color: percent > 0 ? 'primary.main' : 'text.secondary',
          fontSize: 13,
          fontWeight: 700,
        }}
      >
        {percent}%
      </Typography>
    );
  }

  const visible = voters.slice(0, MAX_VISIBLE_AVATARS);
  const extra = voters.length - visible.length;
  const title =
    voters.length === 1
      ? `1 vote for ${optionText}`
      : `${voters.length} votes for ${optionText}`;
  const showBackdrop = open && (compact || !canHover);

  const handleSelect = (userName: string) => {
    closePanel();
    onUserClick?.(userName);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.stopPropagation();
    longPressFiredRef.current = false;
    clearLongPress();
    const touchLike =
      event.pointerType === 'touch' || event.pointerType === 'pen' || !canHover;
    if (!touchLike) return;
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      openPanel();
    }, POLL_VOTERS_LONG_PRESS_MS);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!pointerStartRef.current) return;
    const dx = event.clientX - pointerStartRef.current.x;
    const dy = event.clientY - pointerStartRef.current.y;
    if (dx * dx + dy * dy > 100) {
      clearLongPress();
    }
  };

  const handleClick = (event: { stopPropagation(): void; preventDefault(): void }) => {
    event.stopPropagation();
    event.preventDefault();
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    openPanel();
  };

  const panel = (
    <Box
      ref={panelRef}
      data-testid="poll-voters-panel"
      onClick={(event) => event.stopPropagation()}
      onMouseEnter={cancelClose}
      onMouseLeave={() => {
        if (canHover && !compact) scheduleClose();
      }}
      role="dialog"
      aria-label={title}
      sx={{
        left: coords.left,
        maxHeight: coords.maxHeight,
        position: 'fixed',
        top: coords.top,
        width: coords.width,
        zIndex: 1400,
      }}
    >
      <Box
        sx={{
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: compact ? '16px' : 2,
          boxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? '0 1px 3px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.3)'
              : '0 1px 3px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: coords.maxHeight,
          overflow: 'hidden',
          pb: compact ? 'env(safe-area-inset-bottom, 0px)' : 0,
        }}
      >
        <Box
          sx={{
            alignItems: 'center',
            borderBottom: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            gap: 1,
            px: compact ? 1.75 : 2,
            py: compact ? 1.5 : 1.25,
          }}
        >
          <HowToVoteRoundedIcon sx={{ color: 'primary.main', fontSize: compact ? 18 : 16 }} />
          <Typography
            sx={{
              fontSize: compact ? 14 : 13,
              fontWeight: 700,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {title}
          </Typography>
        </Box>
        <Box sx={{ flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
          {voters.map((vote) => (
            <VoterRow
              key={vote.userName}
              vote={vote}
              compact={compact}
              onSelect={handleSelect}
            />
          ))}
        </Box>
      </Box>
    </Box>
  );

  return (
    <>
      <Box
        ref={triggerRef}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={title}
        component="span"
        data-testid="poll-voters"
        onClick={handleClick}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            openPanel();
          }
        }}
        onMouseEnter={() => {
          if (canHover) openPanel();
        }}
        onMouseLeave={() => {
          if (canHover) scheduleClose();
        }}
        onPointerCancel={clearLongPress}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearLongPress}
        role="button"
        tabIndex={0}
        sx={{
          alignItems: 'center',
          cursor: 'pointer',
          display: 'inline-flex',
          flexShrink: 0,
          position: 'relative',
          touchAction: 'manipulation',
          userSelect: 'none',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          zIndex: open ? 6 : 1,
        }}
      >
        {visible.map((vote, index) => (
          <QortalAvatar
            key={vote.userName}
            name={vote.userName}
            alt=""
            // Overlapping faces: rings would run into each other.
            revRing={false}
            sx={{
              border: '2px solid',
              borderColor: 'background.paper',
              fontSize: 11,
              height: 22,
              ml: index === 0 ? 0 : '-6px',
              width: 22,
              zIndex: index + 1,
            }}
          >
            {vote.userName[0]?.toUpperCase()}
          </QortalAvatar>
        ))}
        {extra > 0 && (
          <Box
            sx={{
              alignItems: 'center',
              bgcolor: 'action.selected',
              border: '2px solid',
              borderColor: 'background.paper',
              borderRadius: '999px',
              color: 'text.secondary',
              display: 'flex',
              fontSize: 10,
              fontWeight: 800,
              height: 22,
              justifyContent: 'center',
              ml: '-6px',
              minWidth: 22,
              px: 0.5,
              position: 'relative',
              zIndex: visible.length + 1,
            }}
          >
            +{extra}
          </Box>
        )}
        {typeof percent === 'number' ? (
          <Typography
            component="span"
            sx={{
              color: percent > 0 ? 'primary.main' : 'text.secondary',
              fontSize: 13,
              fontWeight: 700,
              ml: 0.75,
            }}
          >
            {percent}%
          </Typography>
        ) : null}
      </Box>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <>
              {showBackdrop ? (
                <Box
                  data-testid="poll-voters-backdrop"
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    suppressPostNavigation();
                    closePanel();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    suppressPostNavigation();
                  }}
                  sx={{
                    bgcolor: 'rgba(0, 0, 0, 0.32)',
                    inset: 0,
                    position: 'fixed',
                    zIndex: 1399,
                  }}
                />
              ) : null}
              {panel}
            </>,
            document.body
          )
        : null}
    </>
  );
}
