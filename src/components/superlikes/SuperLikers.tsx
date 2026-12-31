import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import {
  Box,
  ButtonBase,
  Drawer,
  Popper,
  Skeleton,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { QortalAvatar } from '../QortalAvatar';
import { useBottomSheetDrag } from '../../hooks/useBottomSheetDrag';
import { useSuperLikeMessages } from '../../hooks/useSuperLikes';
import {
  stopPostCardNavigation,
  suppressPostNavigation,
} from '../../utils/textSelection';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { plainMentionText } from '../../utils/plainMentions';
import {
  formatSuperLikeQort,
  type SuperLiker,
  type SuperLikeRecord,
} from '../../utils/superLikes';
import { SUPER_GOLD, superGoldText } from './superLikeStyle';

const HOVER = '(hover: hover) and (pointer: fine)';
const CLOSE_DELAY_MS = 140;
/**
 * Messages read once a pointer reaches the row, so the card that follows has
 * them. Not before: on Discover every post has SuperLikes.
 */
const PRELOAD_MESSAGES = 12;

const Row = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  marginTop: theme.spacing(1),
  paddingTop: theme.spacing(1),
  borderTop: `1px dashed ${alpha(SUPER_GOLD, theme.palette.mode === 'dark' ? 0.28 : 0.35)}`,
  '@keyframes torqSuperLikerIn': {
    '0%': { opacity: 0, transform: 'translateY(6px) scale(0.5)' },
    '65%': { opacity: 1, transform: 'translateY(-2px) scale(1.12)' },
    '100%': { opacity: 1, transform: 'none' },
  },
  '@keyframes torqSuperLikerWait': {
    from: { opacity: 0.55 },
    to: { opacity: 1 },
  },
}));

const Chip = styled(ButtonBase)(({ theme }) => ({
  position: 'relative',
  borderRadius: '50%',
  width: 28,
  height: 28,
  flexShrink: 0,
  transition: 'transform 0.18s ease',
  '&[data-new]': {
    animation: 'torqSuperLikerIn 520ms cubic-bezier(0.2, 0.85, 0.2, 1) both',
  },
  '&[data-pending] .MuiAvatar-root': {
    animation: 'torqSuperLikerWait 900ms ease-in-out infinite alternate',
  },
  '& .MuiAvatar-root': {
    width: 28,
    height: 28,
    fontSize: 13,
    boxShadow: `0 0 0 1.5px ${alpha(SUPER_GOLD, 0.75)}`,
  },
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': { transform: 'translateY(-2px) scale(1.06)' },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '@media (pointer: coarse)': {
    // A fingertip's worth to tap, without spacing the row out.
    '&::after': { content: '""', position: 'absolute', inset: -6 },
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-new], &[data-pending] .MuiAvatar-root': { animation: 'none' },
  },
}));

const EmojiBadge = styled('span')(({ theme }) => ({
  position: 'absolute',
  right: -5,
  bottom: -4,
  width: 17,
  height: 17,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '50%',
  fontSize: 11,
  lineHeight: 1,
  backgroundColor: theme.palette.background.paper,
  boxShadow: `0 0 0 1px ${alpha(SUPER_GOLD, 0.55)}`,
  pointerEvents: 'none',
}));

const More = styled(ButtonBase)(({ theme }) => ({
  height: 28,
  minWidth: 28,
  padding: '0 8px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 700,
  color: superGoldText(theme),
  backgroundColor: alpha(
    SUPER_GOLD,
    theme.palette.mode === 'dark' ? 0.14 : 0.12
  ),
}));

const Total = styled(ButtonBase)(({ theme }) => ({
  marginLeft: 'auto',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 8px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 700,
  color: superGoldText(theme),
  fontVariantNumeric: 'tabular-nums',
  '@media (hover: hover) and (pointer: fine)': {
    '&:hover': {
      backgroundColor: alpha(
        SUPER_GOLD,
        theme.palette.mode === 'dark' ? 0.14 : 0.1
      ),
    },
  },
}));

const Card = styled(Box)(({ theme }) => ({
  width: 'min(320px, calc(100vw - 32px))',
  maxHeight: 'min(420px, calc(var(--torq-app-height, 100vh) - 120px))',
  overflowY: 'auto',
  backgroundColor: theme.palette.background.paper,
  borderRadius: theme.spacing(2),
  border: `1px solid ${alpha(SUPER_GOLD, 0.45)}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? `0 6px 22px rgba(0, 0, 0, 0.45), 0 0 0 4px ${alpha(SUPER_GOLD, 0.06)}`
      : `0 6px 22px rgba(0, 0, 0, 0.12), 0 0 0 4px ${alpha(SUPER_GOLD, 0.08)}`,
  '@keyframes torqSuperLikeCardIn': {
    from: { opacity: 0, transform: 'translateY(4px) scale(0.98)' },
    to: { opacity: 1, transform: 'none' },
  },
  animation: 'torqSuperLikeCardIn 160ms ease-out',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));

const Sheet = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  borderTop: `2px solid ${alpha(SUPER_GOLD, 0.7)}`,
  boxShadow: theme.shadows[16],
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 'calc(var(--torq-app-height, 100vh) * 0.75)',
  overflow: 'hidden',
  paddingBottom: 'env(safe-area-inset-bottom)',
}));

const Handle = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: '12px 0 4px',
  touchAction: 'none',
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

const Person = styled('div')(({ theme }) => ({
  padding: theme.spacing(1.5, 1.75),
  '& + &': { borderTop: `1px solid ${theme.palette.divider}` },
}));

const NameButton = styled(ButtonBase)({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  justifyContent: 'flex-start',
  textAlign: 'left',
  borderRadius: 12,
});

const Message = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  marginTop: theme.spacing(1),
  padding: theme.spacing(0.75, 1),
  borderRadius: 12,
  backgroundColor: alpha(
    SUPER_GOLD,
    theme.palette.mode === 'dark' ? 0.08 : 0.07
  ),
}));

function countLabel(liker: SuperLiker): string {
  const qort = `${formatSuperLikeQort(liker.total)} QORT`;
  return liker.count > 1 ? `${qort} · ${liker.count} SuperLikes` : qort;
}

function SupporterDetails({
  liker,
  messageFor,
  onUserClick,
}: {
  liker: SuperLiker;
  messageFor: (record: SuperLikeRecord) => string | undefined;
  onUserClick?: (name: string) => void;
}) {
  return (
    <Person data-testid="superliker-details">
      <NameButton
        disabled={!onUserClick}
        onClick={(event) => {
          event.stopPropagation();
          onUserClick?.(liker.name);
        }}
      >
        <QortalAvatar
          name={liker.name}
          alt=""
          revRing={false}
          sx={{ width: 36, height: 36 }}
        >
          {liker.name[0]?.toUpperCase()}
        </QortalAvatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 14.5, fontWeight: 750 }}>
            {liker.name}
          </Typography>
          <Typography
            noWrap
            sx={{
              alignItems: 'center',
              color: superGoldText,
              display: 'flex',
              fontSize: 12.5,
              fontWeight: 700,
              gap: 0.5,
            }}
          >
            <AutoAwesomeRoundedIcon sx={{ fontSize: 13 }} />
            {liker.pending ? 'Sending…' : countLabel(liker)}
          </Typography>
        </Box>
      </NameButton>
      {liker.superLikes.map((record) => {
        const message = messageFor(record);
        return (
          <Message key={record.identifier}>
            <Box component="span" sx={{ fontSize: 17, lineHeight: 1.3 }}>
              {record.emoji}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {message === undefined ? (
                <Skeleton width="80%" sx={{ fontSize: 14 }} />
              ) : (
                <Typography
                  sx={{
                    fontSize: 14,
                    lineHeight: 1.4,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    ...(message
                      ? {}
                      : { color: 'text.secondary', fontStyle: 'italic' }),
                  }}
                >
                  {plainMentionText(message) || 'No message'}
                </Typography>
              )}
              <Typography
                sx={{ color: 'text.secondary', fontSize: 12, mt: 0.25 }}
              >
                {record.amount != null
                  ? `${formatSuperLikeQort(record.amount)} QORT · `
                  : ''}
                {record.pending
                  ? 'sending'
                  : formatNotificationTimestamp(record.created)}
              </Typography>
            </Box>
          </Message>
        );
      })}
    </Person>
  );
}

/**
 * Who SuperLiked a post, under it: one avatar per person wearing the emoji
 * they chose. Hovering one (tapping, on a phone) shows what they sent and
 * what they said.
 */
export function SuperLikers({
  supporters,
  total,
  onUserClick,
}: {
  supporters: SuperLiker[];
  total: number;
  onUserClick?: (name: string) => void;
}) {
  const canHover = useMediaQuery(HOVER);
  const phoneWidth = useMediaQuery('(max-width: 600px)');
  const limit = phoneWidth ? 6 : 9;
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? supporters : supporters.slice(0, limit);
  const extra = supporters.length - shown.length;

  // Avatars that arrive while you watch pop in; those already there don't.
  const initial = useRef<Set<string> | null>(null);
  if (initial.current === null) {
    initial.current = new Set(supporters.map((liker) => liker.name));
  }

  const [hovered, setHovered] = useState<{
    name: string;
    anchor: HTMLElement;
  } | null>(null);
  const [listAnchor, setListAnchor] = useState<HTMLElement | null>(null);
  const [sheetFirst, setSheetFirst] = useState<string | null | undefined>(
    undefined
  );
  const closeTimer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);

  const preload = useMemo(
    () =>
      supporters
        .flatMap((liker) => liker.superLikes)
        .slice(0, PRELOAD_MESSAGES),
    [supporters]
  );
  const everyRecord = useMemo(
    () => supporters.flatMap((liker) => liker.superLikes),
    [supporters]
  );
  const listOpen = Boolean(listAnchor) || sheetFirst !== undefined;
  const [warm, setWarm] = useState(false);
  const messageFor = useSuperLikeMessages(
    listOpen ? everyRecord : preload,
    warm || listOpen
  );

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // A press anywhere else closes the breakdown. It is caught on the way down:
  // a post card stops its clicks before they reach the page, so a click-away
  // listener never hears a click on the post.
  useEffect(() => {
    if (!listAnchor) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (listRef.current?.contains(target) || listAnchor.contains(target)) {
        return;
      }
      setListAnchor(null);
      // The click that closes it doesn't also open the post under it.
      suppressPostNavigation();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setListAnchor(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [listAnchor]);

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(
      () => setHovered(null),
      CLOSE_DELAY_MS
    );
  };

  const sheetDrag = useBottomSheetDrag(() => setSheetFirst(undefined));

  const openList = (
    event: SyntheticEvent<HTMLElement>,
    first: string | null
  ) => {
    stopPostCardNavigation(event);
    if (canHover) {
      setHovered(null);
      setListAnchor(event.currentTarget);
    } else {
      setSheetFirst(first);
    }
  };

  const sheetOrder = useMemo(() => {
    if (!sheetFirst) return supporters;
    const first = supporters.find((liker) => liker.name === sheetFirst);
    return first
      ? [first, ...supporters.filter((liker) => liker !== first)]
      : supporters;
  }, [sheetFirst, supporters]);

  if (supporters.length === 0) return null;

  const hoveredLiker = hovered
    ? supporters.find((liker) => liker.name === hovered.name)
    : undefined;
  const stop = (event: SyntheticEvent) => event.stopPropagation();

  return (
    <Row
      data-testid="superlikers"
      onClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
      onPointerEnter={() => setWarm(true)}
      onFocus={() => setWarm(true)}
    >
      {shown.map((liker) => (
        <Chip
          key={liker.name}
          aria-label={`${liker.name} SuperLiked ${liker.emoji}, ${countLabel(liker)}`}
          data-testid="superliker"
          data-new={initial.current?.has(liker.name) ? undefined : ''}
          data-pending={liker.pending ? '' : undefined}
          onMouseEnter={(event: MouseEvent<HTMLElement>) => {
            if (!canHover) return;
            cancelClose();
            setHovered({ name: liker.name, anchor: event.currentTarget });
          }}
          onMouseLeave={() => {
            if (canHover) scheduleClose();
          }}
          onFocus={(event) => {
            if (canHover)
              setHovered({ name: liker.name, anchor: event.currentTarget });
          }}
          onBlur={() => {
            if (canHover) scheduleClose();
          }}
          onClick={(event) => {
            if (canHover) {
              stopPostCardNavigation(event);
              onUserClick?.(liker.name);
              return;
            }
            openList(event, liker.name);
          }}
        >
          <QortalAvatar name={liker.name} alt="" revRing={false}>
            {liker.name[0]?.toUpperCase()}
          </QortalAvatar>
          <EmojiBadge aria-hidden>{liker.emoji}</EmojiBadge>
        </Chip>
      ))}
      {extra > 0 ? (
        <More
          aria-label={`${extra} more`}
          onClick={(event) => {
            stopPostCardNavigation(event);
            setExpanded(true);
          }}
        >
          +{extra}
        </More>
      ) : null}
      <Total
        aria-label={`SuperLikes: ${formatSuperLikeQort(total)} QORT. Show all`}
        data-testid="superlike-total"
        aria-expanded={Boolean(listAnchor) || sheetFirst !== undefined}
        onClick={(event) => {
          // A second click on the total closes the breakdown again.
          if (listAnchor) {
            stopPostCardNavigation(event);
            setListAnchor(null);
            return;
          }
          openList(event, null);
        }}
      >
        <AutoAwesomeRoundedIcon sx={{ fontSize: 14 }} />
        {formatSuperLikeQort(total)} QORT
      </Total>

      {canHover ? (
        <Popper
          open={Boolean(hovered && hoveredLiker) && !listAnchor}
          anchorEl={hovered?.anchor}
          placement="top-start"
          modifiers={[{ name: 'offset', options: { offset: [-8, 10] } }]}
          sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
        >
          {hoveredLiker ? (
            <Card
              data-testid="superliker-card"
              onMouseEnter={cancelClose}
              onMouseLeave={scheduleClose}
              onClick={stop}
            >
              <SupporterDetails
                liker={hoveredLiker}
                messageFor={messageFor}
                onUserClick={onUserClick}
              />
            </Card>
          ) : (
            <span />
          )}
        </Popper>
      ) : null}

      {canHover ? (
        <Popper
          open={Boolean(listAnchor)}
          anchorEl={listAnchor}
          placement="top-end"
          modifiers={[{ name: 'offset', options: { offset: [0, 8] } }]}
          sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
        >
          <Card
            ref={listRef}
            data-testid="superlikers-list"
            onMouseLeave={() => setListAnchor(null)}
            onClick={stop}
          >
            {supporters.map((liker) => (
              <SupporterDetails
                key={liker.name}
                liker={liker}
                messageFor={messageFor}
                onUserClick={onUserClick}
              />
            ))}
          </Card>
        </Popper>
      ) : (
        <Drawer
          anchor="bottom"
          open={sheetFirst !== undefined}
          onClose={() => setSheetFirst(undefined)}
          disableScrollLock
          slotProps={{
            backdrop: {
              onPointerDown: (event) => {
                event.preventDefault();
                event.stopPropagation();
                suppressPostNavigation();
              },
            },
            paper: {
              onClick: stop,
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
            data-testid="superlikers-sheet"
            onClick={stop}
          >
            <Handle />
            <Typography
              sx={{
                alignItems: 'center',
                display: 'flex',
                fontSize: 16,
                fontWeight: 800,
                gap: 0.75,
                px: 2,
                pb: 1,
              }}
            >
              <AutoAwesomeRoundedIcon
                sx={{ color: SUPER_GOLD, fontSize: 20 }}
              />
              SuperLikes
              <Box
                component="span"
                sx={{
                  color: superGoldText,
                  fontSize: 14,
                  fontWeight: 700,
                  ml: 'auto',
                }}
              >
                {formatSuperLikeQort(total)} QORT
              </Box>
            </Typography>
            <Box sx={{ overflowY: 'auto', overscrollBehavior: 'contain' }}>
              {sheetOrder.map((liker) => (
                <SupporterDetails
                  key={liker.name}
                  liker={liker}
                  messageFor={messageFor}
                  onUserClick={
                    onUserClick
                      ? (name) => {
                          setSheetFirst(undefined);
                          onUserClick(name);
                        }
                      : undefined
                  }
                />
              ))}
            </Box>
          </Sheet>
        </Drawer>
      )}
    </Row>
  );
}
