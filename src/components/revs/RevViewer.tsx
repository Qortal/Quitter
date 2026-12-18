import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  ButtonBase,
  CircularProgress,
  Dialog,
  IconButton,
  Menu,
  MenuItem,
  SvgIcon,
  Typography,
  useMediaQuery,
  type SvgIconProps,
} from '@mui/material';
import { keyframes, styled } from '@mui/system';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import CloseIcon from '@mui/icons-material/Close';
import GridViewOutlinedIcon from '@mui/icons-material/GridViewOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import VolumeOffOutlinedIcon from '@mui/icons-material/VolumeOffOutlined';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useNavigate } from 'react-router-dom';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { ConfirmDialog } from '../ConfirmDialog';
import { ImageViewer } from '../ImageViewer';
import { LikeHeart } from '../LikeHeart';
import { QortalAvatar } from '../QortalAvatar';
import { RevStage } from './RevStage';
import {
  REV_HEART_BURST_MS,
  RevHeartBursts,
  type RevHeartBurstItem,
} from './RevHeartBurst';
import { RevOverview, type RevOverviewGroup } from './RevOverview';
import { RevRepliesSheet, type RevSheetTab } from './RevReplies';
import { RevPeek, type RevPeekKind } from './RevPeek';
import { SuperLikeDialog } from '../pageParts';
import { useSuperLikes } from '../../hooks/useSuperLikes';
import { SUPER_GOLD } from '../superlikes/superLikeStyle';
import { useHasLiked } from '../../hooks/useHasLiked';
import { useLikes } from '../../hooks/useLikes';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useQortalFullScreen } from '../../hooks/useQortalFullScreen';
import { useShownOnScreen } from '../../hooks/useShownOnScreen';
import { useSteadyHeight } from '../../hooks/useSteadyHeight';
import { useRevLike } from '../../hooks/useRevLike';
import { useRevReplies, useWaitingRevReplies } from '../../hooks/useRevReplies';
import { useDeleteRev } from '../../hooks/useDeleteRev';
import { likeBurstAtom } from '../../state/global/likes';
import {
  markRevSeenAtom,
  revEditTargetAtom,
  revSeenAtom,
  revTrayAtom,
  revTrayEntriesAtom,
  revClosingPoint,
  revDayClosingPoint,
  revViewerAtom,
  type RevViewerRequest,
} from '../../state/global/revs';
import {
  addRevReactionAtom,
  cancelRevReactionAtom,
  pendingTotal,
  revPendingAtom,
  revPendingSummaryAtom,
} from '../../state/global/revPending';
import { copyToClipboard } from '../../utils/clipboard';
import { compactCount } from '../../utils/compactCount';
import { qortalAvatarViewerSources } from '../../utils/mentionSearch';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { qdnArbitraryUrl } from '../../utils/qdnAttachments';
import {
  buildTorqRevLink,
  revPosterIdentifier,
  type RevRow,
} from '../../utils/revQdn';
import { buildRevShareLink } from '../../utils/revShareLinks';
import { revPostItemFromRow } from '../../utils/revPost';
import { composeSeedAtom } from '../../state/global/composeSeed';
import { openContentLink } from '../../utils/openContentLink';
import { parseTorqPostLink } from '../../utils/quitterCompat';
import { revPostPath } from '../../utils/revPostCard';
import {
  MAX_HIDDEN_USERS,
  addHiddenUsers,
  isHiddenUser,
} from '../../utils/contentFilters';
import { hiddenUsersAtom } from '../../state/global/settings';
import type { RevStageActions } from './revStageContext';
import {
  peekReadyRev,
  prepareRev,
  releaseRev,
  type ReadyRev,
} from '../../utils/revReadiness';
import { firstUnseenIndex } from '../../utils/revTray';
import { takeBackKeyboard } from '../../utils/hubFocus';
import { dayKey } from '../../utils/revCalendar';
import {
  REV_EASE_IN,
  REV_EASE_OUT,
  REV_SOFT_SPRING,
  canAnimate,
  playMotion,
  releaseTiming,
} from '../../utils/revMotion';

const HOLD_MS = 220;
/**
 * A second press this soon after the first tap lifts makes a double tap: a
 * like. As on Android, it counts from the first lift to the second press.
 */
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP_PX = 40;
const TAP_SLOP_PX = 12;
/** Movement before a drag picks sideways or up/down. */
const AXIS_SLOP_PX = 10;
/** A sideways drag this far across (of the width) changes person. */
const TURN_FRACTION = 0.25;
const CLOSE_DRAG_PX = 110;
const REPLY_PULL_PX = 70;
/** px/ms: a quick flick counts even when short. */
const FLICK_SPEED = 0.45;
const SPEED_WINDOW_MS = 100;
/** How far the face of a Rev turns as it leaves, like a cube. */
const TURN_DEGREES = 38;
const ORIGIN_SIZE_PX = 56;
/** Taps on the left part go back, on the right part forward; the middle
 * pauses and plays. */
const TAP_BACK_FRACTION = 0.3;
const TAP_FORWARD_FRACTION = 0.35;
const SKIP_UNAVAILABLE_MS = 2500;
/** The Revs that play next, fetched ahead of the background. */
const FETCH_AHEAD = 3;
/** How long a video loaded ahead is kept once its turn comes. */
const VIDEO_HANDOVER_MS = 1000;

// Unmuting holds for the rest of the visit, as it does on other apps.
let rememberedMuted = true;

// Something was liked or reacted to since the viewer opened. Kept outside
// the session: a link opened while watching starts a new one.
const queuedWhileOpenAtom = atom(false);

const stageIn = keyframes({
  from: { opacity: 0.35, transform: 'scale(1.015)' },
  to: { opacity: 1, transform: 'none' },
});

const comeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

// The SuperLike button springs in beside the heart once you like the Rev.
const superIn = keyframes({
  '0%': { opacity: 0, transform: 'scale(0.3) rotate(-35deg)' },
  '60%': { opacity: 1, transform: 'scale(1.18) rotate(8deg)' },
  '100%': { opacity: 1, transform: 'scale(1) rotate(0deg)' },
});

const iconPop = keyframes({
  '0%': { transform: 'scale(0.6)' },
  '60%': { transform: 'scale(1.15)' },
  '100%': { transform: 'scale(1)' },
});

const ViewerDialog = styled(Dialog)({
  '& .MuiDialog-paper': {
    margin: 0,
    width: '100vw',
    maxWidth: '100vw',
    height: 'var(--torq-app-height)',
    maxHeight: 'var(--torq-app-height)',
    borderRadius: 0,
    backgroundColor: 'transparent',
    backgroundImage: 'none',
    color: '#fff',
    overflow: 'hidden',
    boxShadow: 'none',
    perspective: 1400,
    // On a desktop the Rev stands left of the middle, as tall as the window
    // lets it, so its buttons and the lists of likes and replies they open
    // have room on its right before the up and down steps at the edge.
    '--rev-col-w':
      'min(calc((var(--torq-app-height) - 28px) * 9 / 16), calc(100vw - 320px))',
    '--rev-col-left':
      'clamp(24px, calc(40vw - var(--rev-col-w) / 2), calc(50vw - var(--rev-col-w) / 2))',
    // A press around the Rev mustn't select the blurred picture behind it,
    // which browsers tint blue.
    userSelect: 'none',
    WebkitUserSelect: 'none',
    '& img': { WebkitUserDrag: 'none' },
  },
});

const Scrim = styled('div')({
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  backgroundColor: '#000',
});

const Backdrop = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  filter: 'blur(48px) brightness(0.45)',
  transform: 'scale(1.2)',
});

const Column = styled('div')({
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
  margin: '0 auto',
  width: 'min(100vw, calc(var(--torq-app-height) * 9 / 16))',
  // An upright phone is always narrower than that, and the keyboard
  // shortens the window: the width mustn't follow it in. Neither may a
  // tablet's or a phone on its side, so every touch screen in the phone
  // layout takes the full width (the Rev fits inside, with bars).
  '@media (max-width: 600px), (max-width: 1000px) and (pointer: coarse)': {
    width: '100vw',
  },
  overflow: 'hidden',
  backgroundColor: '#000',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  WebkitTouchCallout: 'none',
  '@media (min-width: 1001px)': {
    top: 14,
    bottom: 14,
    left: 'var(--rev-col-left)',
    right: 'auto',
    margin: 0,
    width: 'var(--rev-col-w)',
    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.6)',
  },
});

const StageLayer = styled('div')({
  position: 'absolute',
  inset: 0,
  transition: 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)',
  '&[data-sheet="true"]': { transform: 'translateY(-4%) scale(0.94)' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

const StageFade = styled('div')({
  position: 'absolute',
  inset: 0,
  animation: `${stageIn} 0.24s ease-out`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Dim = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 7,
  backgroundColor: '#000',
  opacity: 0,
  pointerEvents: 'none',
  transition: 'opacity 0.3s ease',
  '&[data-on="true"]': { opacity: 0.5 },
});

const Shade = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 9,
  backgroundColor: '#000',
  opacity: 0,
  pointerEvents: 'none',
});

// The buttons on dark chips: close, sound, all Revs, and the up and down
// steps. On a desktop they sit around the Rev; on a phone, over it.
const RoundButton = styled(IconButton)({
  width: 44,
  height: 44,
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.42)',
  transition: 'background-color 0.2s ease, opacity 0.2s ease',
  '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.62)' },
  '&.Mui-disabled': { color: '#fff', opacity: 0.35 },
  '& svg': { fontSize: 24 },
  '&[data-pop] svg': {
    animation: `${iconPop} 0.28s cubic-bezier(0.34, 1.56, 0.64, 1)`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-pop] svg': { animation: 'none' },
  },
  '[data-layout="over"] &': { width: 40, height: 40 },
});

// The window's top right corner on a desktop: sound, all Revs and close,
// in the order a phone has them in the header.
const Corner = styled('div')({
  position: 'absolute',
  zIndex: 3,
  top: 14,
  right: 20,
  display: 'flex',
  gap: 8,
  pointerEvents: 'auto',
});

// Around the Rev on a desktop: they fade with the window, not the Rev.
const Surround = styled('div')({
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  animation: `${comeIn} 260ms ease-out`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Steps = styled('div')({
  position: 'absolute',
  right: 20,
  top: '50%',
  transform: 'translateY(-50%)',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  pointerEvents: 'auto',
});

// Like, replies, share, and more: beside the Rev's right edge on a desktop,
// over it on a phone, as on Q-Tube.
const Rail = styled('div')({
  position: 'absolute',
  zIndex: 3,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 12,
  pointerEvents: 'auto',
  transition:
    'opacity 0.22s ease, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
  '&[data-layout="beside"]': {
    left: 'calc(var(--rev-col-left) + var(--rev-col-w) + 14px)',
    bottom: 14,
  },
  '&[data-layout="over"]': {
    right: 8,
    bottom: 'calc(18px + env(safe-area-inset-bottom))',
  },
  '&[data-hidden="true"]': {
    opacity: 0,
    transform: 'translateY(16px)',
    pointerEvents: 'none',
  },
});

const RailButton = styled(ButtonBase)({
  flexDirection: 'column',
  gap: 5,
  minWidth: 56,
  borderRadius: 12,
  color: '#fff',
  fontSize: 13,
  fontWeight: 650,
  '& .disc': {
    display: 'grid',
    placeItems: 'center',
    width: 48,
    height: 48,
    borderRadius: '50%',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    transition: 'background-color 0.2s ease, transform 0.14s ease',
  },
  '&:hover .disc': { backgroundColor: 'rgba(255, 255, 255, 0.2)' },
  '&:active .disc': { transform: 'scale(0.9)' },
  '& .disc svg': { fontSize: 25 },
  '& .like-emoji': { fontSize: 23 },
  '& .label': {
    minHeight: 16,
    lineHeight: '16px',
    fontVariantNumeric: 'tabular-nums',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.5)',
  },
  '&[data-liked="true"] .disc': { color: '#ff3b5c' },
  // SuperLike: gold, and glowing once you have sent one.
  '&[data-super] .disc': { color: SUPER_GOLD },
  '&[data-super="sent"] .disc svg': {
    filter: `drop-shadow(0 0 5px ${SUPER_GOLD})`,
  },
  '&[data-entering] .disc': {
    animation: `${superIn} 420ms cubic-bezier(0.2, 0.85, 0.2, 1)`,
  },
  '&.Mui-disabled': { color: '#fff' },
  '&.Mui-disabled .disc': { opacity: 0.6 },
  '&.Mui-disabled[data-liked="true"] .disc': { color: '#ff3b5c' },
  // Over a bright Rev a light chip would vanish: a dark one.
  '[data-layout="over"] & .disc': {
    width: 44,
    height: 44,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
  },
  '[data-layout="over"] &:hover .disc': {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&:active .disc': { transform: 'none' },
    '&[data-entering] .disc': { animation: 'none' },
  },
});

// Around the like and replies buttons, so a mouse over one, even while it
// waits for Qortal and takes no clicks, shows who liked or replied.
const PeekSpot = styled('span')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
});

/** The grid's index for your own Revs when the viewer isn't playing them. */
const OWN_FROM_TRAY = -1;
/**
 * Someone else in the top bar the viewer isn't playing: the grid's index
 * for the person at `at` in the bar, and back.
 */
const trayIndex = (at: number) => -2 - at;
const trayPlace = (index: number) => -2 - index;

/** How long the mouse rests on a button before its list opens, and leaves. */
const PEEK_OPEN_MS = 180;
const PEEK_CLOSE_MS = 160;

// At the top of the Rev: its progress, and under it who made it and when,
// over a shade. On a phone, close, sound and all Revs sit beside the name.
const Header = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  top: 0,
  zIndex: 3,
  padding: '10px 12px 40px',
  pointerEvents: 'none',
  transition: 'opacity 0.2s ease',
  // The shade sits apart, so a pause can fade it with the name and line.
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: 0,
    zIndex: -1,
    background: 'linear-gradient(rgba(0, 0, 0, 0.5), transparent)',
    transition: 'opacity 0.25s ease',
  },
  '&[data-layout="over"]': {
    padding: 'max(8px, env(safe-area-inset-top)) 8px 36px',
  },
  '&[data-hidden="true"]': { opacity: 0 },
  '&[data-hidden="true"] *': { pointerEvents: 'none' },
  // Paused to look at it: the progress line, avatar and name step aside;
  // a phone's buttons stay, to play on or close.
  '& > [data-testid="rev-progress"], & [data-rev-who]': {
    transition: 'opacity 0.25s ease',
  },
  '&[data-clear="true"]::before, &[data-clear="true"] > [data-testid="rev-progress"], &[data-clear="true"] [data-rev-who]':
    { opacity: 0 },
  '&[data-clear="true"] [data-rev-who]': { pointerEvents: 'none' },
  '@media (prefers-reduced-motion: reduce)': {
    '&::before, & > [data-testid="rev-progress"], & [data-rev-who]': {
      transition: 'none',
    },
  },
});

const HeadRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 40,
  marginTop: 10,
});

const Who = styled('div')({
  display: 'flex',
  flex: '0 1 auto',
  alignItems: 'center',
  gap: 9,
  minWidth: 0,
  pointerEvents: 'auto',
});

const HeadButtons = styled('div')({
  display: 'flex',
  flexShrink: 0,
  gap: 6,
  marginLeft: 'auto',
  pointerEvents: 'auto',
});

const Segments = styled('div')({
  display: 'flex',
  gap: 3,
  height: 3,
});

const Segment = styled('div')({
  flex: 1,
  height: '100%',
  overflow: 'hidden',
  borderRadius: 2,
  backgroundColor: 'rgba(255, 255, 255, 0.3)',
});

const Fill = styled('div')({
  width: '100%',
  height: '100%',
  backgroundColor: '#fff',
  transformOrigin: 'left center',
  transform: 'scaleX(0)',
});

const NameButton = styled(ButtonBase)({
  minWidth: 0,
  fontSize: 16,
  fontWeight: 750,
  color: '#fff',
  textShadow: '0 1px 3px rgba(0, 0, 0, 0.5)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  justifyContent: 'flex-start',
  '&:hover': { textDecoration: 'underline' },
});

const When = styled('span')({
  flexShrink: 0,
  fontSize: 13.5,
  opacity: 0.78,
  textShadow: '0 1px 3px rgba(0, 0, 0, 0.5)',
});

/** A round speech bubble, as Q-Tube draws its comments button. */
function RepliesIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props}>
      <path
        d="M7.75 18.36A8.5 8.5 0 1 0 4.01 13.91L3 21Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}

const Center = styled('div')({
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  padding: 24,
  textAlign: 'center',
  pointerEvents: 'none',
  textShadow: '0 1px 3px rgba(0, 0, 0, 0.55)',
  '&[data-over-rev="true"]': { backgroundColor: 'rgba(0, 0, 0, 0.55)' },
});

// A photo or video still coming in gets the spinner too, after a moment,
// so one that comes at once never flashes it.
const LateCenter = styled(Center)({
  animation: `${comeIn} 200ms ease 350ms both`,
});

// While a Rev is on its way, its poster shows blurred under the spinner.
const LoadingPoster = styled('img')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  filter: 'blur(24px) brightness(0.6)',
  transform: 'scale(1.15)',
  pointerEvents: 'none',
});

const Percent = styled('span')({
  fontSize: 13,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  opacity: 0.85,
});

type Position = { person: number; rev: number };

type Sample = { x: number; y: number; at: number };

interface Drag {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  axis: 'x' | 'y' | null;
  samples: Sample[];
  timer: number;
  held: boolean;
  /**
   * Started on a button or sticker, or only plays the Rev on after a link:
   * it can swipe, but not tap or hold.
   */
  control: boolean;
  /** Pressed soon after a tap, near it: a tap now is a double tap. */
  secondTap: boolean;
}

/** Where a dragged Rev was let go, and how fast it was moving (px/ms). */
interface Release {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** How far a sideways swipe went, and its speed that way (px/ms). */
interface TurnRelease {
  travelled: number;
  speed: number;
}

function releaseVelocity(samples: Sample[], now: number) {
  const recent = samples.filter((sample) => now - sample.at <= SPEED_WINDOW_MS);
  if (recent.length < 2) return { vx: 0, vy: 0 };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const span = last.at - first.at;
  if (span < 16) return { vx: 0, vy: 0 };
  return { vx: (last.x - first.x) / span, vy: (last.y - first.y) / span };
}

/** Gives way less and less the further it is pulled. */
function rubberBand(distance: number, limit: number) {
  return limit * (1 - 1 / (distance / limit + 1));
}

interface ViewerSessionProps {
  request: RevViewerRequest;
  onClose: () => void;
}

function startPosition(
  request: RevViewerRequest,
  people: RevViewerRequest['people'],
  seen: Record<string, number>
): Position {
  const person = Math.max(
    0,
    people.findIndex((entry) => entry.name === request.startName)
  );
  const revs = people[person]?.revs ?? [];
  const byId = request.startIdentifier
    ? revs.findIndex((row) => row.identifier === request.startIdentifier)
    : -1;
  if (byId >= 0) return { person, rev: byId };
  return { person, rev: request.days ? 0 : firstUnseenIndex(revs, seen) };
}

/**
 * Plays Revs full screen. A tap on the right goes forward and on the left
 * goes back, a double tap likes, holding pauses, a sideways swipe turns to
 * the next person, a swipe up opens the replies, and a swipe down closes.
 * On a desktop the arrow keys and Space work too.
 *
 * Likes and quick reactions don't ask Hub one by one: they wait on this
 * device, and once the viewer closes a summary asks for them all at once.
 */
export function RevViewerSession({ request, onClose }: ViewerSessionProps) {
  const { auth } = useGlobal();
  const navigate = useNavigate();
  const phone = usePhoneLayout();
  // A mouse can rest on a button to see who liked or replied.
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const seen = useAtomValue(revSeenAtom);
  const markSeen = useSetAtom(markRevSeenAtom);
  const setTrayEntries = useSetAtom(revTrayEntriesAtom);
  const removeRev = useDeleteRev();
  const setEditTarget = useSetAtom(revEditTargetAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const likeBursts = useAtomValue(likeBurstAtom);
  const store = useStore();
  const likeRev = useRevLike();
  const addReaction = useSetAtom(addRevReactionAtom);
  const cancelReaction = useSetAtom(cancelRevReactionAtom);
  const openPendingSummary = useSetAtom(revPendingSummaryAtom);
  const setQueuedWhileOpen = useSetAtom(queuedWhileOpenAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const playRevs = useSetAtom(revViewerAtom);
  // Everyone in the top bar: your own Revs head the grid even while you
  // watch someone else's, and the others follow whoever is playing.
  const { own: trayOwn, others: trayOthers } = useAtomValue(revTrayAtom);

  const people = useMemo(
    () => request.people.filter((entry) => entry.revs.length > 0),
    [request.people]
  );
  // One person's days, each played on into the next.
  const days = Boolean(request.days);
  // The starting point is worked out once; watching changes `seen`.
  const [position, setPosition] = useState<Position>(() =>
    startPosition(request, people, seen)
  );
  const positionRef = useRef(position);
  positionRef.current = position;
  const startNameRef = useRef(people[position.person]?.name);
  const startPersonRef = useRef(position.person);
  const seenRef = useRef(seen);
  seenRef.current = seen;
  // Read through a ref, so hiding someone doesn't restart the Rev's timer.
  const hiddenUsersRef = useRef(hiddenUsers);
  hiddenUsersRef.current = hiddenUsers;
  const me = auth?.name;

  /**
   * The nearest person that way whose Revs still play, or -1. Someone hidden
   * while watching stays in `people`, so the positions held stay valid, and
   * is stepped over instead. Your own Revs are never skipped.
   */
  const shownPerson = useCallback(
    (from: number, step: 1 | -1) => {
      for (
        let index = from + step;
        index >= 0 && index < people.length;
        index += step
      ) {
        const { name } = people[index];
        if (name === me || !isHiddenUser(name, hiddenUsersRef.current)) {
          return index;
        }
      }
      return -1;
    },
    [people, me]
  );

  /** Where the person or day after `index` starts playing. */
  const startOf = useCallback(
    (index: number) =>
      days ? 0 : firstUnseenIndex(people[index].revs, seenRef.current),
    [people, days]
  );

  /** The next `count` Revs after `from`, in the order they will play. */
  const upcomingRevs = useCallback(
    (from: Position, count: number) => {
      const upcoming: RevRow[] = [];
      let index = from.person;
      let rev = from.rev + 1;
      while (index >= 0 && upcoming.length < count) {
        const revs = people[index]?.revs ?? [];
        upcoming.push(...revs.slice(rev, rev + count - upcoming.length));
        index = shownPerson(index, 1);
        if (index >= 0) rev = startOf(index);
      }
      return upcoming;
    },
    [people, shownPerson, startOf]
  );

  const person = people[position.person];
  const row = person?.revs[position.rev];
  // Whoever opened it can follow along, as a profile's calendar follows the
  // days played.
  const onShow = request.onShow;
  useEffect(() => {
    if (row) onShow?.(row);
  }, [row, onShow]);
  const [ready, setReady] = useState<ReadyRev | null>(() =>
    row ? peekReadyRev(row.identifier) : null
  );
  const [unavailable, setUnavailable] = useState(false);
  // How far the photo or video on its way has come, 0 to 100.
  const [percent, setPercent] = useState(0);
  const [held, setHeld] = useState(false);
  // Paused with a tap in the middle or Space, until played again.
  const [stopped, setStopped] = useState(false);
  // What a drag is doing once it has picked a direction.
  const [dragKind, setDragKind] = useState<'close' | 'reply' | 'turn' | null>(
    null
  );
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [shareAnchor, setShareAnchor] = useState<HTMLElement | null>(null);
  // Who liked, or the replies, beside the button the mouse is over.
  const [peek, setPeek] = useState<{
    kind: RevPeekKind;
    anchor: HTMLElement;
  } | null>(null);
  const peekRef = useRef(peek);
  peekRef.current = peek;
  const peekTimer = useRef(0);
  // A reply being written in the list: it stays when the mouse leaves.
  const peekHeld = useRef(false);
  // Sending QORT with a SuperLike to the Rev it was opened on. Kept once
  // used, so Hub's answer still lands after it closes.
  const [superLikeOpen, setSuperLikeOpen] = useState(false);
  const [superLikeTarget, setSuperLikeTarget] = useState<{
    postId: string;
    author: string;
  } | null>(null);
  // Every Rev here on a grid, to pick one.
  const [gridOpen, setGridOpen] = useState(Boolean(request.openGrid));
  // Once a Rev is picked on the grid, the grid is home: closing a Rev, or
  // reaching the end, goes back to it, as a feed does after a story.
  const [gridHome, setGridHome] = useState(
    Boolean(request.backToGrid || request.openGrid)
  );
  const gridHomeRef = useRef(gridHome);
  gridHomeRef.current = gridHome;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [avatarSource, setAvatarSource] = useState(0);
  const [muted, setMuted] = useState(rememberedMuted);
  const [restart, setRestart] = useState(0);
  // A link opened from a sticker pauses the Rev until the next tap.
  const [linkOpened, setLinkOpened] = useState(false);
  // The heart button waits for Qortal; the Rev holds still meanwhile.
  const [likeAsking, setLikeAsking] = useState(false);
  // So does a poll vote waiting for Hub (how many are).
  const [busyStickers, setBusyStickers] = useState(0);
  const [bursts, setBursts] = useState<RevHeartBurstItem[]>([]);
  const [sheet, setSheet] = useState<{
    tab: RevSheetTab;
    focus: boolean;
    identifier: string;
  } | null>(() => {
    const opening =
      request.openSheet ??
      (request.openReplies ? { tab: 'replies' as const } : null);
    return opening && row
      ? {
          tab: opening.tab,
          focus: Boolean(opening.focus),
          identifier: row.identifier,
        }
      : null;
  });
  const [sheetClosing, setSheetClosing] = useState(false);
  const [stageMounted, setStageMounted] = useState(false);
  // Hub hides the tabs not in front with display:none and doesn't tell the
  // page, so the dialog itself tells whether the Revs are on screen. It is
  // fixed over the whole window: it stays put while the Rev turns or slides,
  // and the replies sheet drawn over it doesn't count as hiding it.
  const [dialogNode, setDialogNode] = useState<HTMLDivElement | null>(null);
  const onScreen = useShownOnScreen(dialogNode);
  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  // How far along each Rev was when it was left: a photo counts as seen, a
  // video keeps how much of it played, so a skipped one shows as unfinished.
  const [leftAt, setLeftAt] = useState<Record<string, number>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const columnRef = useRef<HTMLDivElement | null>(null);
  const stageLayerRef = useRef<HTMLDivElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  // The buttons around the Rev on a desktop, which fade with the window.
  const surroundRef = useRef<HTMLDivElement | null>(null);
  const shadeRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(0);
  const dragRef = useRef<Drag | null>(null);
  const paintRef = useRef(0);
  const tapRef = useRef<{
    x: number;
    y: number;
    at: number;
    timer: number;
  } | null>(null);
  const burstCount = useRef(0);
  const closingRef = useRef(false);
  const turningRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      cancelAnimationFrame(paintRef.current);
      window.clearTimeout(peekTimer.current);
      if (tapRef.current) window.clearTimeout(tapRef.current.timer);
      if (dragRef.current) window.clearTimeout(dragRef.current.timer);
    };
  }, []);

  // Done watching: what was liked and reacted to goes to Hub in one go.
  useEffect(
    () => () => {
      // Still open: another session took over.
      if (store.get(revViewerAtom) || !store.get(queuedWhileOpenAtom)) return;
      store.set(queuedWhileOpenAtom, false);
      if (pendingTotal(store.get(revPendingAtom))) {
        openPendingSummary({ auto: true });
      }
    },
    [store, openPendingSummary]
  );

  // The keyboard for a reply mustn't shrink the Rev behind the sheet. It
  // starts once the dialog has put the stage on the page.
  useSteadyHeight(stageLayerRef, stageMounted);

  const sheetOpen = Boolean(
    sheet && row && sheet.identifier === row.identifier
  );
  const paused =
    held ||
    stopped ||
    dragKind !== null ||
    linkOpened ||
    likeAsking ||
    busyStickers > 0 ||
    sheetOpen ||
    Boolean(menuAnchor) ||
    Boolean(shareAnchor) ||
    // Reading who liked or replied: the Rev waits.
    Boolean(peek) ||
    superLikeOpen ||
    gridOpen ||
    confirmDelete ||
    avatarOpen ||
    !onScreen;

  const own = Boolean(auth?.name && person && person.name === auth.name);
  const current =
    ready && row && ready.row.identifier === row.identifier ? ready : null;
  const currentRef = useRef(current);
  currentRef.current = current;
  // The photo or video, and the poster, load straight away. One the node
  // was still unpacking loads again once it is there, not left blank; one
  // that fails again (a video this device can't play) is given up on.
  const mediaFile = useQdnImageSrc(
    current?.row.name ?? '',
    current?.document.media.service ?? '',
    current?.document.media.identifier ?? '',
    { retries: 1 }
  );
  const posterFile = useQdnImageSrc(
    row?.name ?? '',
    'IMAGE',
    current?.document.poster.identifier ??
      (row ? revPosterIdentifier(row.identifier) : '')
  );
  // The photo or video that has come in: a photo's time starts once it shows.
  const [shownSrc, setShownSrc] = useState<string | null>(null);
  const mediaShown = Boolean(current) && shownSrc === mediaFile.src;
  const photoComing = current?.document.media.type === 'image' && !mediaShown;
  // A video that can play to its end without waiting for more.
  const [throughSrc, setThroughSrc] = useState<string | null>(null);
  // What's on screen has all it needs, so the next can come down without
  // slowing it: a photo that shows, a video that can play through.
  const settled =
    current?.document.media.type === 'image'
      ? mediaShown
      : Boolean(current) && throughSrc === mediaFile.src;
  const replies = useRevReplies(
    row ? { name: row.name, identifier: row.identifier } : null,
    sheetOpen || peek?.kind === 'replies'
  );
  const {
    count: likeCount,
    likers,
    isLoading: likersLoading,
  } = useLikes(row?.identifier ?? '', Boolean(current));
  const {
    hasLiked,
    likePending,
    isLoading: likeLoading,
  } = useHasLiked(row?.identifier ?? '', Boolean(current));
  // SuperLikes are looked for only when someone looks at the likes, or once
  // you like the Rev (to know whether you SuperLiked it too); your own show
  // at once.
  const superLikes = useSuperLikes(
    row?.identifier ?? '',
    row?.name ?? '',
    Boolean(current) &&
      (peek?.kind === 'likes' ||
        (sheetOpen && sheet?.tab === 'likes') ||
        hasLiked)
  );
  // Whether it is liked already is looked up once the Rev has loaded; until
  // then a like can't be told from one that is already saved.
  const likeKnown = Boolean(current) && !likeLoading;
  const likeBurst = row ? (likeBursts[row.identifier] ?? 0) : 0;
  // As on posts: a SuperLike button comes beside the heart once you like
  // someone else's Rev, and stays once you have SuperLiked it.
  const superLikeShown =
    !own &&
    Boolean(me) &&
    Boolean(current) &&
    !unavailable &&
    (hasLiked || superLikes.viewerSuperLiked);
  // It springs in only when you like the Rev while you watch, not when a
  // like from before is found as it loads.
  const [superLikeEntering, setSuperLikeEntering] = useState(false);
  const superLikeTimer = useRef(0);
  const likeWas = useRef({ id: row?.identifier, known: likeKnown, hasLiked });
  useEffect(() => () => window.clearTimeout(superLikeTimer.current), []);
  useEffect(() => {
    const was = likeWas.current;
    likeWas.current = { id: row?.identifier, known: likeKnown, hasLiked };
    const sameRev = was.id === row?.identifier;
    if (!sameRev || !hasLiked) {
      window.clearTimeout(superLikeTimer.current);
      setSuperLikeEntering(false);
    }
    if (!sameRev || !was.known || was.hasLiked || !hasLiked) return;
    setSuperLikeEntering(true);
    window.clearTimeout(superLikeTimer.current);
    superLikeTimer.current = window.setTimeout(
      () => setSuperLikeEntering(false),
      700
    );
  }, [row?.identifier, likeKnown, hasLiked]);
  const waitingReplies = useWaitingRevReplies(
    row?.identifier ?? '',
    auth?.name
  );

  // The viewer grows out of the avatar that was tapped, or fades up.
  const placeColumn = useCallback(
    (node: HTMLDivElement | null) => {
      columnRef.current = node;
      // The dialog mounts its content a step after this component, so the
      // progress bar and video exist only from here on.
      if (node) setStageMounted(true);
      if (!node || !canAnimate(node)) return;
      const origin = request.origin;
      if (origin) {
        const box = node.getBoundingClientRect();
        const dx = origin.x - (box.left + box.width / 2);
        const dy = origin.y - (box.top + box.height / 2);
        const scale = ORIGIN_SIZE_PX / Math.max(box.width, 1);
        const from: Keyframe = {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
          opacity: 0,
        };
        const to: Keyframe = {
          transform: 'translate3d(0, 0, 0) scale(1)',
          opacity: 1,
        };
        // A circle opening out on a desktop. A phone only fades in as it
        // grows: rounding the corners would repaint the whole Rev, video
        // and all, on every frame.
        if (!phone) {
          from.borderRadius = '50%';
          from.opacity = 0.5;
          to.borderRadius = getComputedStyle(node).borderRadius || '0px';
        }
        void playMotion(node, [from, to], {
          duration: 380,
          easing: REV_EASE_OUT,
        });
      } else {
        void playMotion(
          node,
          [
            { transform: 'scale(0.94)', opacity: 0 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: 280, easing: REV_EASE_OUT }
        );
      }
    },
    // Only the first mount animates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const placeScrim = useCallback((node: HTMLDivElement | null) => {
    scrimRef.current = node;
    if (!node || !canAnimate(node)) return;
    void playMotion(node, [{ opacity: 0 }, { opacity: 1 }], {
      duration: 260,
      easing: 'ease-out',
    });
  }, []);

  /**
   * What fades with the window as the Rev is pulled down or closes: the
   * blurred picture behind it and, on a desktop, the buttons around it.
   */
  const surroundings = () =>
    [scrimRef.current, surroundRef.current].filter(
      (node): node is HTMLDivElement => Boolean(node)
    );

  /**
   * Shrinks back into the avatar it came from (or slides away), then
   * closes. `after` runs once closed, such as opening a profile. Let go
   * from a swipe (`release`), it carries on at the finger's speed.
   */
  const closeAnimated = useCallback(
    (after?: () => void, release?: Release) => {
      if (closingRef.current) return;
      // Picked on the grid: back to it, the Rev waiting behind. A close that
      // goes somewhere (a profile, the editor) still leaves.
      if (gridHomeRef.current && !after) {
        const column = columnRef.current;
        if (column) {
          column.style.transform = '';
          column.style.borderRadius = '';
        }
        setGridOpen(true);
        return;
      }
      closingRef.current = true;
      const finish = () => {
        onClose();
        after?.();
      };
      const column = columnRef.current;
      if (!column || !canAnimate(column)) {
        finish();
        return;
      }
      const from = column.style.transform || 'none';
      const at = positionRef.current;
      const shown = people[at.person]?.revs[at.rev];
      // Played on past the day it grew from: into the day it stopped on.
      const origin =
        days && shown && at.person !== startPersonRef.current
          ? revDayClosingPoint(dayKey(shown.created))
          : revClosingPoint(
              people[at.person]?.name,
              startNameRef.current,
              request.origin
            );
      // Where it goes, from where the column sits at rest.
      let target: { x: number; y: number };
      let scale: number;
      if (origin) {
        // Aim from where the column sits at rest; a drag may have moved it.
        const parent = column.offsetParent?.getBoundingClientRect();
        const centerX =
          (parent?.left ?? 0) + column.offsetLeft + column.offsetWidth / 2;
        const centerY =
          (parent?.top ?? 0) + column.offsetTop + column.offsetHeight / 2;
        target = { x: origin.x - centerX, y: origin.y - centerY };
        scale = ORIGIN_SIZE_PX / Math.max(column.offsetWidth, 1);
      } else {
        target = { x: 0, y: Math.round(column.offsetHeight * 0.6) };
        scale = 0.8;
      }
      const first: Keyframe = { transform: from, opacity: 1 };
      const to: Keyframe = {
        transform: `translate3d(${target.x}px, ${target.y}px, 0) scale(${scale})`,
        opacity: 0,
      };
      // Phones keep square corners: rounding repaints the Rev every frame.
      if (!phone) {
        if (column.style.borderRadius) {
          first.borderRadius = column.style.borderRadius;
        }
        if (origin) to.borderRadius = '50%';
      }
      let timing = { duration: origin ? 300 : 240, easing: REV_EASE_IN };
      if (release) {
        const dx = target.x - release.x;
        const dy = target.y - release.y;
        const distance = Math.hypot(dx, dy);
        // Its speed toward where it is going.
        const toward =
          distance > 0 ? (release.vx * dx + release.vy * dy) / distance : 0;
        timing = releaseTiming(distance, toward, { max: origin ? 300 : 260 });
      }
      void Promise.all([
        playMotion(column, [first, to], { ...timing, commit: true }),
        ...surroundings().map((node) =>
          playMotion(
            node,
            [{ opacity: node.style.opacity || '1' }, { opacity: 0 }],
            {
              duration: release ? timing.duration : 260,
              easing: 'ease-out',
              commit: true,
            }
          )
        ),
      ]).then(finish);
    },
    [onClose, people, days, request.origin, phone]
  );

  // The grid's close, Escape or Back: back to the Rev it was opened over,
  // or, once it is home, out of the Revs altogether.
  const leaveGrid = () => {
    if (!gridHomeRef.current) {
      setGridOpen(false);
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    onClose();
  };

  // How much of the Rev on screen has been seen, from 0 to 1.
  const progressNow = useCallback((): number => {
    const rev = currentRef.current;
    if (!rev) return 0;
    if (rev.document.media.type !== 'video') return 1;
    const video = videoRef.current;
    if (!video) return 0;
    if (video.ended) return 1;
    const length =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : rev.document.durationMs / 1000;
    return length > 0 ? Math.min(1, video.currentTime / length) : 0;
  }, []);

  // Moving on fills a photo's bar and leaves a video's where it got to;
  // going back empties it.
  const settleBar = useCallback(
    (forward: boolean) => {
      const value = forward ? progressNow() : 0;
      const fill = fillRef.current;
      if (fill) fill.style.transform = `scaleX(${value})`;
      const rev = currentRef.current;
      if (forward && rev) {
        setLeftAt((map) => ({ ...map, [rev.row.identifier]: value }));
      }
    },
    [progressNow]
  );

  const go = useCallback((to: Position) => {
    // A tap still waiting to be a skip was about the Rev that is leaving.
    if (tapRef.current) {
      window.clearTimeout(tapRef.current.timer);
      tapRef.current = null;
    }
    elapsedRef.current = 0;
    // A link sticker's pause was for the Rev that is leaving.
    setLinkOpened(false);
    setPosition(to);
    setRestart((count) => count + 1);
  }, []);

  /**
   * Turns to another person like the face of a cube, then plays them: to
   * the side as swiped, or up and down for the step buttons and keys. Let
   * go from a swipe, it carries on at the finger's speed.
   */
  const turnTo = useCallback(
    async (
      to: Position,
      direction: 1 | -1,
      release?: TurnRelease,
      axis: 'x' | 'y' = 'x'
    ) => {
      const column = columnRef.current;
      if (turningRef.current) return;
      if (!column || !canAnimate(column)) {
        go(to);
        return;
      }
      turningRef.current = true;
      const across = axis === 'x';
      const width = column.offsetWidth || window.innerWidth;
      const height = column.offsetHeight || window.innerHeight;
      const size = across ? width : height;
      // The face pivots on the edge it turns about, as a cube's would.
      const edge = (far: boolean) =>
        across ? (far ? '100% 50%' : '0% 50%') : far ? '50% 100%' : '50% 0%';
      const face = (shift: number, degrees: number) =>
        across
          ? `translate3d(${shift}px, 0, 0) rotateY(${degrees}deg)`
          : `translate3d(0, ${shift}px, 0) rotateX(${-degrees}deg)`;
      const shade = shadeRef.current;
      column.style.transformOrigin = edge(direction > 0);
      const leave = release
        ? releaseTiming(size - release.travelled, release.speed)
        : { duration: 200, easing: REV_EASE_IN };
      await Promise.all([
        playMotion(
          column,
          [
            { transform: column.style.transform || 'none' },
            { transform: face(-direction * size, -direction * TURN_DEGREES) },
          ],
          { ...leave, commit: true }
        ),
        playMotion(
          shade,
          [{ opacity: shade?.style.opacity || '0' }, { opacity: 0.55 }],
          { duration: leave.duration, easing: 'linear', commit: true }
        ),
      ]);
      if (!aliveRef.current) return;
      flushSync(() => go(to));
      // The next person comes in from the other side; nothing paints between.
      column.style.transform = '';
      column.style.transformOrigin = edge(direction < 0);
      await Promise.all([
        playMotion(
          column,
          [
            {
              transform: face(direction * size * 0.6, direction * TURN_DEGREES),
            },
            { transform: face(0, 0) },
          ],
          { duration: 340, easing: REV_EASE_OUT }
        ),
        playMotion(shade, [{ opacity: 0.55 }, { opacity: 0 }], {
          duration: 340,
          easing: 'ease-out',
          commit: true,
        }),
      ]);
      column.style.transformOrigin = '';
      turningRef.current = false;
    },
    [go]
  );

  const moveTo = useCallback(
    (
      to: Position | null,
      release?: TurnRelease,
      turn = true,
      axis: 'x' | 'y' = 'x'
    ) => {
      const from = positionRef.current;
      const forward =
        !to ||
        to.person > from.person ||
        (to.person === from.person && to.rev > from.rev);
      settleBar(forward);
      if (!to) {
        closeAnimated();
        return;
      }
      if (to.person === from.person || !turn) go(to);
      else void turnTo(to, to.person > from.person ? 1 : -1, release, axis);
    },
    [closeAnimated, go, turnTo, settleBar]
  );

  const next = useCallback(() => {
    const { person: index, rev } = positionRef.current;
    const after = shownPerson(index, 1);
    if (rev + 1 < (people[index]?.revs.length ?? 0)) {
      moveTo({ person: index, rev: rev + 1 });
    } else if (after >= 0) {
      // The next day runs on like the next Rev; the next person turns in.
      moveTo({ person: after, rev: startOf(after) }, undefined, !days);
    } else {
      moveTo(null);
    }
  }, [moveTo, people, shownPerson, startOf, days]);

  const previous = useCallback(() => {
    const { person: index, rev } = positionRef.current;
    const before = shownPerson(index, -1);
    if (rev > 0) moveTo({ person: index, rev: rev - 1 });
    // Back from a day's first Rev: the last Rev of the day before.
    else if (before >= 0 && days) {
      moveTo(
        { person: before, rev: people[before].revs.length - 1 },
        undefined,
        false
      );
    } else if (before >= 0) moveTo({ person: before, rev: 0 });
    else go({ person: index, rev });
  }, [go, moveTo, shownPerson, people, days]);

  const nextPerson = useCallback(
    (release?: TurnRelease, axis?: 'x' | 'y') => {
      const after = shownPerson(positionRef.current.person, 1);
      if (after >= 0) {
        moveTo({ person: after, rev: startOf(after) }, release, true, axis);
      } else moveTo(null);
    },
    [moveTo, shownPerson, startOf]
  );

  const previousPerson = useCallback(
    (release?: TurnRelease, axis?: 'x' | 'y') => {
      const before = shownPerson(positionRef.current.person, -1);
      if (before >= 0) moveTo({ person: before, rev: 0 }, release, true, axis);
    },
    [moveTo, shownPerson]
  );

  // The up and down steps: someone else, or another day, never past the end.
  const stepPerson = useCallback(
    (direction: 1 | -1) => {
      if (shownPerson(positionRef.current.person, direction) < 0) return;
      if (direction > 0) nextPerson(undefined, 'y');
      else previousPerson(undefined, 'y');
    },
    [shownPerson, nextPerson, previousPerson]
  );

  const openSheet = useCallback(
    (tab: RevSheetTab, focus: boolean) => {
      if (!row) return;
      window.clearTimeout(peekTimer.current);
      setPeek(null);
      setSheetClosing(false);
      setSheet({ tab, focus, identifier: row.identifier });
    },
    [row]
  );

  const closeSheet = useCallback(() => {
    if (sheet) setSheetClosing(true);
  }, [sheet]);

  // On a phone in Qortal GO the Revs take the whole screen. Android Back
  // puts away what is open over the Rev first (the delete question, the
  // menu, the replies), as Escape does, and the Rev keeps the whole screen;
  // with nothing open it closes them as a swipe down would. Another Rev
  // opened from a link on the way keeps it.
  const keepFullScreen = useQortalFullScreen(true, () => {
    if (superLikeOpen) setSuperLikeOpen(false);
    else if (confirmDelete) setConfirmDelete(false);
    else if (menuAnchor) setMenuAnchor(null);
    else if (shareAnchor) setShareAnchor(null);
    else if (gridOpen && gridHomeRef.current) {
      leaveGrid();
      return;
    } else if (gridOpen) setGridOpen(false);
    else if (sheetOpen) closeSheet();
    else {
      closeAnimated();
      return;
    }
    keepFullScreen();
  });

  // The Rev is usually fetched already. If not, wait for it here, ahead of
  // anything fetching in the background.
  useEffect(() => {
    if (!row) return;
    setUnavailable(false);
    setPercent(0);
    const cached = peekReadyRev(row.identifier);
    setReady(cached);
    if (cached) return;
    let alive = true;
    void prepareRev(row, {
      urgent: true,
      onProgress: (value) => {
        if (alive) setPercent(value);
      },
    }).then((rev) => {
      if (!alive) return;
      if (rev) setReady(rev);
      else setUnavailable(true);
    });
    return () => {
      alive = false;
      // Skipped past or closed: nobody is waiting for it now.
      releaseRev(row.identifier);
    };
  }, [row]);

  // A photo or video that still won't load after another try.
  useEffect(() => {
    if (mediaFile.failed) setUnavailable(true);
  }, [mediaFile.failed]);

  // The next few Revs are fetched next, ahead of the background, on into
  // the next person or day, so watching doesn't stop to wait at each one.
  // Only the Rev on screen goes past the limit on downloads at once.
  useEffect(() => {
    if (!person) return;
    upcomingRevs(position, FETCH_AHEAD).forEach((upcoming) => {
      void prepareRev(upcoming, { soon: true });
    });
  }, [person, position, upcomingRevs]);

  // The very next photo, or video and its poster, comes down to this device
  // too, to show at once. Not before what's on screen has all it needs: on
  // a slow connection, the two would share it.
  const upNext = person ? upcomingRevs(position, 1)[0] : undefined;
  useEffect(() => {
    if (!upNext || !settled) return;
    let alive = true;
    let video: HTMLVideoElement | null = null;
    void prepareRev(upNext, { soon: true }).then((rev) => {
      if (!alive || !rev) return;
      const { media, poster } = rev.document;
      const src = qdnArbitraryUrl(
        rev.row.name,
        media.service,
        media.identifier
      );
      if (media.type === 'image') {
        const image = new Image();
        image.src = src;
        return;
      }
      const still = new Image();
      still.src = qdnArbitraryUrl(rev.row.name, 'IMAGE', poster.identifier);
      // A player of its own loads the video's start, and the stage's player,
      // on the same address, picks up what it loaded.
      video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      video.src = src;
    });
    return () => {
      alive = false;
      const ahead = video;
      // Let go of it a moment after its turn, or once it won't play next.
      // One that never started loading has nothing to let go of.
      if (!ahead || ahead.networkState === HTMLMediaElement.NETWORK_EMPTY) {
        return;
      }
      window.setTimeout(() => {
        ahead.removeAttribute('src');
        ahead.load();
      }, VIDEO_HANDOVER_MS);
    };
  }, [upNext, settled]);

  // A Rev that will not arrive is skipped after a moment, but not off
  // screen: the next would start unseen.
  useEffect(() => {
    if (!unavailable || sheetOpen || !onScreen) return;
    const timer = window.setTimeout(next, SKIP_UNAVAILABLE_MS);
    return () => window.clearTimeout(timer);
  }, [unavailable, sheetOpen, onScreen, next]);

  // One that arrives off screen counts as watched once it is back on. One
  // waiting behind the grid isn't watched yet (All Revs opened on its own).
  useEffect(() => {
    if (current && onScreen && !gridOpen) markSeen(current.row.identifier);
  }, [current, onScreen, gridOpen, markSeen]);

  // Progress, written straight to the bar so nothing re-renders per frame.
  useEffect(() => {
    if (!current || !stageMounted) return;
    let frame = 0;
    const fill = fillRef.current;
    if (current.document.media.type === 'video') {
      const video = videoRef.current;
      if (!video) return;
      let live = true;
      if (paused) {
        video.pause();
      } else {
        video.play().catch((error: unknown) => {
          // Sound needs a tap first on some devices (a video that starts on
          // its own after the one before): play muted instead, straight
          // away rather than after React's next render.
          if ((error as { name?: string })?.name !== 'NotAllowedError') return;
          rememberedMuted = true;
          setMuted(true);
          if (!live) return;
          video.muted = true;
          void video.play().catch(() => undefined);
        });
      }
      // Some recordings (WebM from phones and browsers) don't say how long
      // they are until fully loaded; the length saved with the Rev stands in.
      const saved = current.document.durationMs / 1000;
      const tick = () => {
        // A frame left over from the Rev before must not touch its bar,
        // which now shows how far it got.
        if (fillRef.current !== fill) return;
        const length =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : saved;
        if (fill && length > 0) {
          fill.style.transform = `scaleX(${Math.min(1, video.currentTime / length)})`;
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => {
        live = false;
        cancelAnimationFrame(frame);
      };
    }
    // A photo's time starts once it shows, not while it is on its way.
    if (paused || photoComing) return;
    const duration = current.document.durationMs;
    const started = performance.now() - elapsedRef.current;
    // The clock itself, not the frame's timestamp, which some WebViews
    // count from somewhere else.
    const tick = () => {
      if (fillRef.current !== fill) return;
      const elapsed = performance.now() - started;
      elapsedRef.current = elapsed;
      if (fill)
        fill.style.transform = `scaleX(${Math.min(1, elapsed / duration)})`;
      if (elapsed >= duration) {
        next();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [
    current,
    paused,
    next,
    restart,
    stageMounted,
    photoComing,
    // A video loaded again after an error plays again.
    mediaFile.src,
  ]);

  // Back to the start of a video when the same Rev restarts.
  useEffect(() => {
    if (videoRef.current) videoRef.current.currentTime = 0;
  }, [restart]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        menuAnchor ||
        shareAnchor ||
        superLikeOpen ||
        gridOpen ||
        confirmDelete ||
        avatarOpen ||
        sheetOpen
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, [contenteditable="true"]')) {
        return;
      }
      // Enter or Space on a sticker in focus (a link, a mention, a poll
      // choice, a caption's @name or #tag) taps it, as a button would.
      const sticker = target?.closest?.<HTMLElement>('[data-rev-action]');
      if (sticker && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        sticker.click();
      } else if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') previous();
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        // As the up and down steps beside the Rev.
        event.preventDefault();
        stepPerson(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === ' ') {
        event.preventDefault();
        // After a link sticker, Space plays the Rev on, as a tap does.
        if (linkOpened) setLinkOpened(false);
        else setStopped((value) => !value);
      } else return;
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    next,
    previous,
    stepPerson,
    menuAnchor,
    shareAnchor,
    superLikeOpen,
    gridOpen,
    confirmDelete,
    avatarOpen,
    sheetOpen,
    linkOpened,
  ]);

  const likeEmoji = current?.document.likeEmoji;
  const likedRev = useMemo(
    () =>
      row ? { identifier: row.identifier, name: row.name, likeEmoji } : null,
    [row, likeEmoji]
  );

  // A double tap: waits with the others for one approval after watching.
  const likeLater = useCallback(() => {
    if (likedRev && likeRev.queue(likedRev, hasLiked)) {
      setQueuedWhileOpen(true);
    }
  }, [likedRev, likeRev, hasLiked, setQueuedWhileOpen]);

  // The heart button: asks Qortal right away.
  const likeNow = useCallback(async () => {
    if (!likedRev || likeAsking) return;
    setLikeAsking(true);
    try {
      await likeRev.now(likedRev, hasLiked);
    } finally {
      if (aliveRef.current) {
        setLikeAsking(false);
        // Hub's prompt kept the keyboard: the arrow keys turn Revs again.
        if (onScreenRef.current) takeBackKeyboard();
      }
    }
  }, [likedRev, likeAsking, likeRev, hasLiked]);

  // A sticker waiting on Hub, such as a poll vote, holds the Rev still.
  const stickerBusy = useCallback((busy: boolean) => {
    setBusyStickers((count) => Math.max(0, count + (busy ? 1 : -1)));
    // As after the heart: Hub's prompt for a vote kept the keyboard.
    if (!busy && aliveRef.current && onScreenRef.current) takeBackKeyboard();
  }, []);

  const react = useCallback(
    (emoji: string) => {
      if (!row || !auth?.name) return;
      addReaction({
        rev: { identifier: row.identifier, name: row.name },
        emoji,
      });
      setQueuedWhileOpen(true);
    },
    [row, auth?.name, addReaction, setQueuedWhileOpen]
  );

  const doubleTap = (x: number, y: number) => {
    const column = columnRef.current;
    const box = column?.getBoundingClientRect();
    if (box) {
      const id = ++burstCount.current;
      setBursts((items) => [
        ...items.slice(-3),
        {
          id,
          x: x - box.left,
          y: y - box.top,
          tilt: Math.round((Math.random() - 0.5) * 30),
          emoji: likeEmoji,
        },
      ]);
      window.setTimeout(() => {
        if (aliveRef.current) {
          setBursts((items) => items.filter((item) => item.id !== id));
        }
      }, REV_HEART_BURST_MS + 50);
    }
    // A double tap only ever likes, and never your own Rev; the heart below
    // takes a like back. It waits until the Rev has loaded with its like
    // emoji and whether it is liked already is known, and while the heart
    // is asking Qortal, it leaves that to the heart.
    if (likeKnown && !own && !hasLiked && !likeAsking) likeLater();
    // More taps straight after keep popping hearts, not skipping.
    if (tapRef.current) window.clearTimeout(tapRef.current.timer);
    tapRef.current = {
      x,
      y,
      at: performance.now(),
      timer: window.setTimeout(() => {
        tapRef.current = null;
      }, DOUBLE_TAP_MS),
    };
  };

  const tap = (x: number, y: number, box: DOMRect) => {
    if (tapRef.current) window.clearTimeout(tapRef.current.timer);
    const across = box.width > 0 ? (x - box.left) / box.width : 1;
    const zone =
      across < TAP_BACK_FRACTION
        ? 'back'
        : across > 1 - TAP_FORWARD_FRACTION
          ? 'forward'
          : 'middle';
    // Wait a moment: a second tap makes it a like, not a skip.
    tapRef.current = {
      x,
      y,
      at: performance.now(),
      timer: window.setTimeout(() => {
        tapRef.current = null;
        if (zone === 'back') previous();
        else if (zone === 'forward') next();
        // The middle pauses, and plays on, as on Q-Tube.
        else setStopped((value) => !value);
      }, DOUBLE_TAP_MS),
    };
  };

  // Follows the finger, painted once per frame.
  const paintDrag = () => {
    cancelAnimationFrame(paintRef.current);
    paintRef.current = requestAnimationFrame(() => {
      const drag = dragRef.current;
      const column = columnRef.current;
      if (!drag || !column) return;
      if (drag.axis === 'y' && drag.dy >= 0) {
        const height = column.offsetHeight || window.innerHeight;
        const progress = Math.min(1, drag.dy / height);
        column.style.transform = `translate3d(${drag.dx * 0.3}px, ${drag.dy}px, 0) scale(${1 - progress * 0.22})`;
        // Rounder as it is pulled, on a desktop; on a phone that would
        // repaint the whole Rev on every move.
        if (!phone) {
          column.style.borderRadius = `${Math.min(28, drag.dy / 4)}px`;
        }
        const fade = String(1 - Math.min(0.85, progress * 1.6));
        surroundings().forEach((node) => {
          node.style.opacity = fade;
        });
      } else if (drag.axis === 'y') {
        const lift = rubberBand(-drag.dy, 150);
        if (barRef.current) {
          barRef.current.style.transform = `translate3d(0, ${-lift}px, 0)`;
        }
        column.style.transform = `translate3d(0, ${-lift * 0.18}px, 0)`;
      } else if (drag.axis === 'x') {
        const width = column.offsetWidth || window.innerWidth;
        const canTurn =
          drag.dx < 0 || shownPerson(positionRef.current.person, -1) >= 0;
        const dx = canTurn ? drag.dx : rubberBand(drag.dx, 60);
        const progress = Math.max(-1, Math.min(1, dx / width));
        column.style.transformOrigin = dx < 0 ? '100% 50%' : '0% 50%';
        column.style.transform = `translate3d(${dx}px, 0, 0) rotateY(${
          progress * TURN_DEGREES
        }deg)`;
        if (shadeRef.current) {
          shadeRef.current.style.opacity = String(Math.abs(progress) * 0.55);
        }
      }
    });
  };

  // Back to rest when a drag doesn't go anywhere.
  const settle = () => {
    cancelAnimationFrame(paintRef.current);
    const column = columnRef.current;
    const bar = barRef.current;
    const shade = shadeRef.current;
    if (column?.style.transform) {
      const from = column.style.transform;
      const radius = column.style.borderRadius;
      column.style.transform = '';
      column.style.borderRadius = '';
      const first: Keyframe = { transform: from };
      const last: Keyframe = { transform: 'translate3d(0, 0, 0)' };
      if (radius) {
        first.borderRadius = radius;
        last.borderRadius = getComputedStyle(column).borderRadius;
      }
      void playMotion(column, [first, last], {
        duration: 320,
        easing: REV_SOFT_SPRING,
      }).then(() => {
        if (column.style.transformOrigin && !turningRef.current) {
          column.style.transformOrigin = '';
        }
      });
    }
    if (bar?.style.transform) {
      const from = bar.style.transform;
      bar.style.transform = '';
      void playMotion(bar, [{ transform: from }, { transform: 'none' }], {
        duration: 320,
        easing: REV_SOFT_SPRING,
      });
    }
    surroundings().forEach((node) => {
      if (!node.style.opacity) return;
      const from = node.style.opacity;
      node.style.opacity = '';
      void playMotion(node, [{ opacity: from }, { opacity: 1 }], {
        duration: 240,
        easing: 'ease-out',
      });
    });
    if (shade?.style.opacity) {
      const from = shade.style.opacity;
      shade.style.opacity = '';
      void playMotion(shade, [{ opacity: from }, { opacity: 0 }], {
        duration: 240,
        easing: 'ease-out',
      });
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Dialogs opened from inside (they portal out) aren't the Rev.
    if (!event.currentTarget.contains(event.target as Node)) return;
    const target = event.target as Element;
    if (sheetOpen) {
      if (!target.closest('[data-testid="rev-replies-sheet"]')) closeSheet();
      return;
    }
    if (closingRef.current || turningRef.current || dragRef.current) return;
    // Stickers handle their own taps, and the first press after a link
    // sticker opened only plays the Rev on, but a swipe can start from
    // either: like a button, they get a drag that never taps.
    const sticker = Boolean(target.closest('[data-rev-action]'));
    const resuming = linkOpened && !sticker;
    if (resuming) setLinkOpened(false);
    const control =
      sticker ||
      resuming ||
      Boolean(target.closest('button, a, input, textarea'));
    // A double tap is decided as the second finger comes down, not when it
    // lifts: the first tap must not move on in the meantime.
    const last = tapRef.current;
    const secondTap = Boolean(
      !control &&
        last &&
        performance.now() - last.at < DOUBLE_TAP_MS &&
        Math.hypot(event.clientX - last.x, event.clientY - last.y) <
          DOUBLE_TAP_SLOP_PX
    );
    if (secondTap && last) {
      window.clearTimeout(last.timer);
      tapRef.current = null;
    }
    const drag: Drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dx: 0,
      dy: 0,
      axis: null,
      samples: [{ x: event.clientX, y: event.clientY, at: performance.now() }],
      held: false,
      control,
      secondTap,
      timer: control
        ? 0
        : window.setTimeout(() => {
            drag.held = true;
            setHeld(true);
          }, HOLD_MS),
    };
    dragRef.current = drag;
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    drag.samples = [
      ...drag.samples.slice(-12),
      { x: event.clientX, y: event.clientY, at: performance.now() },
    ];
    if (!drag.axis) {
      if (Math.hypot(drag.dx, drag.dy) < AXIS_SLOP_PX) return;
      drag.axis = Math.abs(drag.dx) > Math.abs(drag.dy) ? 'x' : 'y';
      window.clearTimeout(drag.timer);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointers can't be captured.
      }
      setDragKind(drag.axis === 'x' ? 'turn' : drag.dy < 0 ? 'reply' : 'close');
    }
    paintDrag();
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    window.clearTimeout(drag.timer);
    // Judge a drag by where the finger lifted, not the last move reported.
    if (drag.axis) {
      drag.dx = event.clientX - drag.x;
      drag.dy = event.clientY - drag.y;
      setDragKind(null);
    }
    if (drag.held) setHeld(false);
    const { vx, vy } = releaseVelocity(drag.samples, performance.now());

    if (drag.axis === 'y' && drag.dy > 0) {
      if (drag.dy > CLOSE_DRAG_PX || (drag.dy > 24 && vy > FLICK_SPEED)) {
        cancelAnimationFrame(paintRef.current);
        // The column follows the finger across at 0.3 of its pace.
        closeAnimated(undefined, {
          x: drag.dx * 0.3,
          y: drag.dy,
          vx: vx * 0.3,
          vy,
        });
      } else {
        settle();
      }
      return;
    }
    if (drag.axis === 'y') {
      settle();
      if (-drag.dy > REPLY_PULL_PX || (-drag.dy > 24 && vy < -FLICK_SPEED)) {
        openSheet('replies', !own);
      }
      return;
    }
    if (drag.axis === 'x') {
      const width = columnRef.current?.offsetWidth || window.innerWidth;
      const far = Math.abs(drag.dx) > width * TURN_FRACTION;
      const flick = Math.abs(drag.dx) > 24 && Math.abs(vx) > FLICK_SPEED;
      const forward = drag.dx < 0;
      // Back with nobody shown behind would leave the Rev mid-turn.
      const possible =
        forward || shownPerson(positionRef.current.person, -1) >= 0;
      if (
        (far || (flick && Math.sign(vx) === Math.sign(drag.dx))) &&
        possible
      ) {
        cancelAnimationFrame(paintRef.current);
        const release = {
          travelled: Math.abs(drag.dx),
          speed: forward ? -vx : vx,
        };
        if (forward) nextPerson(release);
        else previousPerson(release);
      } else {
        settle();
      }
      return;
    }
    if (drag.held || drag.control) return;
    if (Math.hypot(drag.dx, drag.dy) >= TAP_SLOP_PX) return;
    if (drag.secondTap) doubleTap(event.clientX, event.clientY);
    else {
      tap(
        event.clientX,
        event.clientY,
        event.currentTarget.getBoundingClientRect()
      );
    }
  };

  const onPointerCancel = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    window.clearTimeout(drag.timer);
    if (drag.axis) {
      setDragKind(null);
      settle();
    }
    if (drag.held) setHeld(false);
  };

  const hideUser = () => {
    setMenuAnchor(null);
    if (!person) return;
    if (hiddenUsers.length >= MAX_HIDDEN_USERS) {
      showError(`You can hide up to ${MAX_HIDDEN_USERS} users`);
      return;
    }
    if (!isHiddenUser(person.name, hiddenUsers)) {
      setHiddenUsers(addHiddenUsers(hiddenUsers, person.name));
    }
    setTrayEntries((entries) =>
      entries.filter((entry) => entry.name !== person.name)
    );
    showSuccess(`${person.name} is hidden in Torq`);
    nextPerson();
  };

  const toggleMute = () => {
    rememberedMuted = !muted;
    setMuted(!muted);
  };

  const copyLink = async () => {
    setShareAnchor(null);
    if (!row) return;
    try {
      await copyToClipboard(buildTorqRevLink(row.name, row.identifier));
      showSuccess('Link copied');
    } catch {
      showError("The link couldn't be copied.");
    }
  };

  // Your own Rev becomes a Rev post, with its photo or video attached.
  // Someone else's goes as its card, which plays it for anyone who taps it.
  const shareToFeed = () => {
    setShareAnchor(null);
    if (!row) return;
    const item = own
      ? revPostItemFromRow(
          row,
          current?.row.identifier === row.identifier ? current.document : null
        )
      : null;
    const link = buildRevShareLink(row.name, row.identifier);
    closeAnimated(() =>
      setComposeSeed(item ? { revs: [item] } : { cards: [link] })
    );
  };

  // Your own Rev opens in the editor, to change it in place.
  const editRev = () => {
    setMenuAnchor(null);
    if (!current) return;
    const { row: rev, document } = current;
    closeAnimated(() => setEditTarget({ row: rev, document }));
  };

  // The Revs close at once, and it goes from everywhere while Hub asks. It
  // comes back if the delete doesn't go through. One that can't be fetched
  // is found by searching for what it published.
  const deleteRev = () => {
    setConfirmDelete(false);
    const rev = current?.row ?? (unavailable ? row : null);
    if (!rev) return;
    void removeRev(rev, current?.document);
    // Leaves even from the grid, which would still show the deleted Rev.
    closeAnimated(() => {});
  };

  const openProfile = (name: string) =>
    closeAnimated(() => navigate(`/user/${encodeURIComponent(name)}`));
  const openTag = (tag: string) =>
    closeAnimated(() =>
      navigate(`/search/hashtags?q=${encodeURIComponent(tag)}`)
    );
  const openLink = (url: string) => {
    // A Torq post opens right here, its reply in focus, as a profile does.
    const post = parseTorqPostLink(url);
    if (post) {
      closeAnimated(() => navigate(revPostPath(post)));
      return;
    }
    setLinkOpened(true);
    void openContentLink(url, auth?.address ?? undefined);
  };

  // A mouse resting on the like or replies button shows its list beside it;
  // moving onto the list keeps it, and leaving both puts it away. Phones
  // have the sheet.
  const peekable = canHover && !phone;
  const showPeek = (kind: RevPeekKind, anchor: HTMLElement) => {
    window.clearTimeout(peekTimer.current);
    const open = () =>
      setPeek((value) =>
        value?.kind === kind && value.anchor === anchor
          ? value
          : { kind, anchor }
      );
    // One list showing already: the other follows the mouse at once.
    if (peekRef.current) open();
    else peekTimer.current = window.setTimeout(open, PEEK_OPEN_MS);
  };
  const keepPeek = () => window.clearTimeout(peekTimer.current);
  const leavePeek = () => {
    window.clearTimeout(peekTimer.current);
    if (peekHeld.current) return;
    peekTimer.current = window.setTimeout(() => setPeek(null), PEEK_CLOSE_MS);
  };
  const closePeek = () => {
    window.clearTimeout(peekTimer.current);
    setPeek(null);
  };
  const peekSpot = (kind: RevPeekKind) => ({
    'data-peek': kind,
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      if (peekable && event.pointerType === 'mouse') {
        showPeek(kind, event.currentTarget);
      }
    },
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') leavePeek();
    },
  });

  const openSuperLike = () => {
    if (!row) return;
    setSuperLikeTarget({ postId: row.identifier, author: row.name });
    setSuperLikeOpen(true);
  };

  if (!person || !row) return null;

  const media = current?.document.media;
  const posterUrl = current ? posterFile.src : null;
  const avatarSources = qortalAvatarViewerSources(person.name);
  const stageActions: RevStageActions = {
    interactive: true,
    revIdentifier: row.identifier,
    own,
    onMention: openProfile,
    onTag: openTag,
    onLink: openLink,
    onBusy: stickerBusy,
  };
  const createdAt = current?.document.createdAt || row.created;
  // Your reactions waiting for approval count, as your waiting likes do.
  const savedReplies = replies.replies
    ? replies.replies.filter((reply) => !reply.pending).length
    : replies.count;
  const replyCount =
    savedReplies === null && !waitingReplies.length
      ? null
      : (savedReplies ?? 0) + waitingReplies.length;
  // Holding the Rev, or pulling it down to close, clears what is over it.
  const overHidden = held || dragKind === 'close';
  // A desktop has the buttons around the Rev, as on Q-Tube; a phone, over
  // it, where they move and turn with it.
  const layout = phone ? 'over' : 'beside';
  const canPrevious = shownPerson(position.person, -1) >= 0;
  const canNext = shownPerson(position.person, 1) >= 0;
  // The ⋯ menu: edit and delete your own, hide someone else.
  const hasMore = !own || Boolean(current) || unavailable;
  // Everyone shown, for the grid: someone hidden while watching drops out.
  // A Rev opened from a link comes without its date; once loaded, its
  // document has it.
  const shownGroups: RevOverviewGroup[] = gridOpen
    ? people.flatMap((entry, index) =>
        entry.name === me || !isHiddenUser(entry.name, hiddenUsers)
          ? [
              {
                index,
                name: entry.name,
                revs: entry.revs.map((item) =>
                  item.created
                    ? item
                    : {
                        ...item,
                        created:
                          (item.identifier === current?.row.identifier
                            ? current.document.createdAt
                            : peekReadyRev(item.identifier)?.document
                                .createdAt) || 0,
                      }
                ),
              },
            ]
          : []
      )
    : [];
  // Your own Revs always come first on the grid of people (not on one
  // person's days): moved up when they are here, or brought in from the
  // top bar when you are watching others.
  const ownGroup = shownGroups.findIndex((group) => group.name === me);
  const headed: RevOverviewGroup[] =
    days || ownGroup === 0
      ? shownGroups
      : ownGroup > 0
        ? [
            shownGroups[ownGroup],
            ...shownGroups.filter((_, index) => index !== ownGroup),
          ]
        : me && trayOwn?.name === me && trayOwn.revs.length > 0 && gridOpen
          ? [
              { index: OWN_FROM_TRAY, name: me, revs: trayOwn.revs },
              ...shownGroups,
            ]
          : shownGroups;
  // The grid of people lists everyone with Revs, not only who is playing:
  // opened from your own Revs, or one person's post, the rest of the top
  // bar follows in its order.
  const groups: RevOverviewGroup[] =
    days || !gridOpen
      ? headed
      : [
          ...headed,
          ...trayOthers.flatMap((user, at) =>
            user.revs.length > 0 &&
            user.name !== me &&
            !headed.some((group) => group.name === user.name)
              ? [{ index: trayIndex(at), name: user.name, revs: user.revs }]
              : []
          ),
        ];

  const closeButton = (
    <RoundButton
      aria-label="Close"
      data-close-x="solid"
      onClick={() => closeAnimated()}
    >
      <CloseIcon />
    </RoundButton>
  );

  const soundAndGrid = (
    <>
      {/* Videos pause and play from here, beside the sound, with nothing
          over the Rev. A photo Rev shows no button: its line just stops. */}
      {media?.type === 'video' && (
        <RoundButton
          key={stopped ? 'stopped' : 'playing'}
          data-pop
          aria-label={stopped ? 'Play' : 'Pause'}
          onClick={() => setStopped((value) => !value)}
        >
          {stopped ? <PlayArrowRoundedIcon /> : <PauseRoundedIcon />}
        </RoundButton>
      )}
      {media?.type === 'video' && (
        <RoundButton
          key={muted ? 'muted' : 'sound'}
          data-pop
          aria-label={muted ? 'Play sound' : 'Mute'}
          onClick={toggleMute}
        >
          {muted ? <VolumeOffOutlinedIcon /> : <VolumeUpOutlinedIcon />}
        </RoundButton>
      )}
      <RoundButton
        aria-label="All Revs"
        title="All Revs"
        onClick={() => setGridOpen(true)}
      >
        <GridViewOutlinedIcon />
      </RoundButton>
    </>
  );

  const rail = (
    <Rail
      ref={barRef}
      data-layout={layout}
      data-hidden={phone && (overHidden || sheetOpen) ? 'true' : undefined}
      data-testid="rev-viewer-actions"
    >
      <PeekSpot {...peekSpot('likes')}>
        <RailButton
          aria-label={
            own
              ? `Likes${likeCount ? ` (${likeCount})` : ''}`
              : hasLiked
                ? 'Unlike'
                : 'Like'
          }
          aria-pressed={own ? undefined : hasLiked}
          data-liked={hasLiked || (own && likeCount > 0) ? 'true' : undefined}
          aria-busy={likeAsking || likePending || undefined}
          // A like or unlike from an unknown state could undo a saved one.
          // A pending one shows dimmed until Hub answers.
          disabled={likeAsking || likePending || (!own && !likeKnown)}
          onClick={() => {
            if (own) openSheet('likes', false);
            else void likeNow();
          }}
        >
          <span className="disc">
            <LikeHeart
              liked={hasLiked || (own && likeCount > 0)}
              burst={hasLiked ? likeBurst : 0}
              emoji={likeEmoji}
            />
          </span>
          <span className="label">{compactCount(likeCount)}</span>
        </RailButton>
      </PeekSpot>
      {superLikeShown && (
        <RailButton
          aria-label={
            superLikes.viewerSuperLiked ? 'SuperLike again' : 'SuperLike'
          }
          title={
            superLikes.viewerSuperLiked ? 'SuperLike again' : 'Send a SuperLike'
          }
          data-super={superLikes.viewerSuperLiked ? 'sent' : ''}
          data-entering={superLikeEntering ? '' : undefined}
          onClick={openSuperLike}
        >
          <span className="disc">
            {superLikes.viewerSuperLiked ? (
              <AutoAwesomeRoundedIcon />
            ) : (
              <AutoAwesomeOutlinedIcon />
            )}
          </span>
          <span className="label">SuperLike</span>
        </RailButton>
      )}
      <PeekSpot {...peekSpot('replies')}>
        <RailButton
          aria-label={own ? 'Replies' : `Reply to ${person.name}`}
          onClick={() => openSheet('replies', !own)}
        >
          <span className="disc">
            <RepliesIcon />
          </span>
          <span className="label">
            {replyCount === null ? '' : compactCount(replyCount)}
          </span>
        </RailButton>
      </PeekSpot>
      <RailButton
        aria-label="Share"
        aria-haspopup="menu"
        onClick={(event) => setShareAnchor(event.currentTarget)}
      >
        <span className="disc">
          <ShareOutlinedIcon />
        </span>
        <span className="label">Share</span>
      </RailButton>
      <RailButton
        aria-label="More"
        aria-haspopup="menu"
        disabled={!hasMore}
        onClick={(event) => setMenuAnchor(event.currentTarget)}
      >
        <span className="disc">
          <MoreHorizIcon />
        </span>
      </RailButton>
    </Rail>
  );

  // The menus open to the left of their buttons, over the Rev.
  const menuPlace = {
    anchorOrigin: { vertical: 'center', horizontal: 'left' },
    transformOrigin: { vertical: 'center', horizontal: 'right' },
  } as const;

  return (
    <ViewerDialog
      ref={setDialogNode}
      open
      fullScreen
      hideBackdrop
      transitionDuration={0}
      // Escape puts the grid or the replies away first, then the Rev.
      onClose={() => {
        if (peek) closePeek();
        else if (gridOpen) leaveGrid();
        else if (sheetOpen) closeSheet();
        else closeAnimated();
      }}
      aria-label={`${person.name}'s Revs`}
      data-testid="rev-viewer"
    >
      {/* A click or tap around the Rev closes it (or its replies first). */}
      <Scrim
        ref={placeScrim}
        data-testid="rev-viewer-surround"
        onClick={() => {
          if (sheetOpen) closeSheet();
          else closeAnimated();
        }}
      >
        {!phone && posterUrl && (
          <Backdrop
            src={posterUrl}
            alt=""
            aria-hidden
            draggable={false}
            onError={posterFile.onError}
          />
        )}
      </Scrim>
      <Column
        ref={placeColumn}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(event) => event.preventDefault()}
        // Focusing the reply box must not scroll the Rev out of place.
        onScroll={(event) => {
          event.currentTarget.scrollTop = 0;
          event.currentTarget.scrollLeft = 0;
        }}
        data-testid="rev-viewer-stage"
        data-layout={layout}
      >
        <StageLayer
          ref={stageLayerRef}
          data-sheet={sheetOpen ? 'true' : undefined}
        >
          {current && media ? (
            <StageFade key={current.row.identifier}>
              <RevStage
                media={{
                  type: media.type,
                  src: mediaFile.src,
                  width: media.width,
                  height: media.height,
                }}
                frame={current.document.frame}
                layers={current.document.layers}
                baked={current.document.baked}
                backdropSrc={posterUrl}
                placeholderSrc={posterUrl}
                drawingSrc={
                  current.document.drawing
                    ? qdnArbitraryUrl(
                        person.name,
                        'IMAGE',
                        current.document.drawing.identifier
                      )
                    : null
                }
                photoSrc={(layer) =>
                  qdnArbitraryUrl(person.name, 'IMAGE', layer.identifier)
                }
                actions={stageActions}
                videoRef={videoRef}
                videoProps={{
                  muted,
                  playsInline: true,
                  onEnded: next,
                  onLoadedData: () => setShownSrc(mediaFile.src),
                  onCanPlayThrough: () => setThroughSrc(mediaFile.src),
                  onError: mediaFile.onError,
                }}
                onPhotoLoad={() => setShownSrc(mediaFile.src)}
                onPhotoError={mediaFile.onError}
              />
            </StageFade>
          ) : (
            <>
              <LoadingPoster
                key={row.identifier}
                src={posterFile.src}
                alt=""
                aria-hidden
                draggable={false}
                onError={posterFile.onError}
              />
              {!unavailable && (
                <Center>
                  <CircularProgress sx={{ color: '#fff' }} />
                  {percent > 0 && percent < 100 && (
                    <Percent role="status">{Math.round(percent)}%</Percent>
                  )}
                </Center>
              )}
            </>
          )}
          {current && !mediaShown && !unavailable && (
            // Its wait starts again with each Rev, not with each new try. Its
            // key can't be the stage's, its neighbour's.
            <LateCenter
              key={`loading-${current.row.identifier}`}
              data-testid="rev-media-loading"
            >
              <CircularProgress sx={{ color: '#fff' }} />
            </LateCenter>
          )}
          {unavailable && (
            // Also over a Rev whose video stopped loading, before it moves on.
            <Center data-over-rev={current ? 'true' : undefined}>
              <Typography sx={{ fontWeight: 650 }}>
                This Rev isn't available right now.
              </Typography>
            </Center>
          )}
        </StageLayer>

        <RevHeartBursts bursts={bursts} />

        <Header
          data-layout={layout}
          data-hidden={overHidden ? 'true' : undefined}
          data-clear={stopped && !overHidden ? 'true' : undefined}
          data-testid="rev-viewer-header"
        >
          <Segments aria-hidden data-testid="rev-progress">
            {person.revs.map((item, index) => (
              <Segment key={item.identifier}>
                <Fill
                  ref={index === position.rev ? fillRef : undefined}
                  style={
                    index < position.rev
                      ? {
                          transform: `scaleX(${leftAt[item.identifier] ?? 1})`,
                        }
                      : index > position.rev
                        ? { transform: 'scaleX(0)' }
                        : undefined
                  }
                />
              </Segment>
            ))}
          </Segments>
          <HeadRow>
            <Who data-rev-who>
              <ButtonBase
                aria-label={`View ${person.name} avatar`}
                onClick={() => {
                  setAvatarSource(0);
                  setAvatarOpen(true);
                }}
                sx={{ borderRadius: '50%', flexShrink: 0 }}
              >
                <QortalAvatar
                  name={person.name}
                  alt=""
                  aria-hidden
                  revRing={false}
                  sx={{
                    width: 36,
                    height: 36,
                    fontSize: 15,
                    boxShadow: '0 0 0 1.5px rgba(255, 255, 255, 0.85)',
                  }}
                >
                  {person.name[0]?.toUpperCase()}
                </QortalAvatar>
              </ButtonBase>
              <NameButton onClick={() => openProfile(person.name)}>
                {person.name}
              </NameButton>
              {createdAt > 0 && (
                <When>{formatNotificationTimestamp(createdAt)}</When>
              )}
            </Who>
            {phone && (
              <HeadButtons>
                {soundAndGrid}
                {closeButton}
              </HeadButtons>
            )}
          </HeadRow>
        </Header>

        {phone && rail}

        <Dim data-on={sheetOpen ? 'true' : undefined} />

        {sheetOpen && sheet && (
          <RevRepliesSheet
            revName={person.name}
            me={auth?.name}
            tab={sheet.tab}
            onTabChange={(tab) =>
              setSheet((value) => (value ? { ...value, tab } : value))
            }
            replies={
              replies.replies ? [...replies.replies, ...waitingReplies] : null
            }
            replyCount={replyCount}
            loading={replies.loading}
            failed={replies.failed}
            onRetry={() => void replies.reload()}
            onSend={replies.send}
            onReact={react}
            onCancelWaiting={(reply) => {
              if (reply.waiting) cancelReaction(reply.waiting);
            }}
            onDelete={replies.remove}
            likers={likers}
            likeCount={likeCount}
            likeEmoji={likeEmoji}
            superLikers={superLikes.supporters}
            focusComposer={sheet.focus}
            showReply={
              sheet.identifier === request.startIdentifier
                ? request.showReply
                : undefined
            }
            closing={sheetClosing}
            onRequestClose={closeSheet}
            onClosed={() => {
              setSheet(null);
              setSheetClosing(false);
            }}
            onOpenProfile={openProfile}
            onOpenTag={openTag}
            onOpenLink={openLink}
          />
        )}

        <Shade ref={shadeRef} aria-hidden />
      </Column>

      {!phone && (
        <Surround ref={surroundRef} data-testid="rev-viewer-around">
          <Corner data-testid="rev-viewer-corner">
            {soundAndGrid}
            {closeButton}
          </Corner>
          {(canPrevious || canNext) && (
            <Steps>
              <RoundButton
                aria-label={days ? 'Previous day' : 'Previous person'}
                disabled={!canPrevious}
                onClick={() => stepPerson(-1)}
              >
                <KeyboardArrowUpRoundedIcon />
              </RoundButton>
              <RoundButton
                aria-label={days ? 'Next day' : 'Next person'}
                disabled={!canNext}
                onClick={() => stepPerson(1)}
              >
                <KeyboardArrowDownRoundedIcon />
              </RoundButton>
            </Steps>
          )}
          {rail}
        </Surround>
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        {...menuPlace}
      >
        {own && current && <MenuItem onClick={editRev}>Edit Rev</MenuItem>}
        {/* Also one of yours that can't be fetched, so it can be cleared away. */}
        {own && (current || unavailable) && (
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              setConfirmDelete(true);
            }}
            sx={{ color: 'error.main' }}
          >
            Delete Rev
          </MenuItem>
        )}
        {!own && <MenuItem onClick={hideUser}>Hide {person.name}</MenuItem>}
      </Menu>

      <Menu
        anchorEl={shareAnchor}
        open={Boolean(shareAnchor)}
        onClose={() => setShareAnchor(null)}
        {...menuPlace}
      >
        {auth?.name && !unavailable && (
          <MenuItem onClick={shareToFeed}>Share to feed</MenuItem>
        )}
        <MenuItem onClick={() => void copyLink()}>Copy link</MenuItem>
      </Menu>

      {peek && peekable && (
        <RevPeek
          kind={peek.kind}
          anchor={peek.anchor}
          container={dialogNode}
          own={own}
          revName={person.name}
          canReply={Boolean(me)}
          likers={likers}
          likeCount={likeCount}
          likesLoading={likersLoading}
          likeEmoji={likeEmoji}
          superLikers={superLikes.supporters}
          replies={
            replies.replies ? [...replies.replies, ...waitingReplies] : null
          }
          replyCount={replyCount}
          repliesFailed={replies.failed}
          onRetry={() => void replies.reload()}
          onSend={replies.send}
          onOpenProfile={(name) => {
            closePeek();
            openProfile(name);
          }}
          onOpenTag={(tag) => {
            closePeek();
            openTag(tag);
          }}
          onOpenLink={(url) => {
            closePeek();
            openLink(url);
          }}
          onOpenSheet={openSheet}
          onPointerEnter={keepPeek}
          onPointerLeave={leavePeek}
          onHold={(held) => {
            peekHeld.current = held;
            if (held) window.clearTimeout(peekTimer.current);
          }}
        />
      )}

      {superLikeTarget && (
        <Suspense fallback={null}>
          <SuperLikeDialog
            open={superLikeOpen}
            target={{ ...superLikeTarget, isRev: true }}
            onClose={() => {
              setSuperLikeOpen(false);
              // Hub's approvals may have kept the keyboard.
              if (onScreenRef.current) takeBackKeyboard();
            }}
          />
        </Suspense>
      )}

      {gridOpen && (
        <RevOverview
          groups={groups}
          days={days}
          current={position}
          seen={seen}
          me={me}
          onPick={(index, rev) => {
            setGridOpen(false);
            setGridHome(true);
            // One of your own, brought in from the top bar: your Revs play
            // from it, as from your own bubble.
            if (index === OWN_FROM_TRAY) {
              const pick = trayOwn?.revs[rev];
              if (trayOwn && pick) {
                playRevs({
                  people: [{ name: trayOwn.name, revs: trayOwn.revs }],
                  startIdentifier: pick.identifier,
                  backToGrid: true,
                });
              }
              return;
            }
            // Someone else from the top bar: plays them, then on along the
            // bar, as tapping their bubble does.
            if (index < OWN_FROM_TRAY) {
              const user = trayOthers[trayPlace(index)];
              const pick = user?.revs[rev];
              if (user && pick) {
                playRevs({
                  people: trayOthers.map((other) => ({
                    name: other.name,
                    revs: other.revs,
                  })),
                  startName: user.name,
                  startIdentifier: pick.identifier,
                  backToGrid: true,
                });
              }
              return;
            }
            const at = positionRef.current;
            if (index === at.person && rev === at.rev) return;
            moveTo({ person: index, rev }, undefined, false);
          }}
          onClose={leaveGrid}
          onOpenProfile={(name) => {
            setGridOpen(false);
            openProfile(name);
          }}
          onOpenTag={(tag) => {
            setGridOpen(false);
            openTag(tag);
          }}
          onOpenLink={openLink}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this Rev?"
        message="It will be removed from QDN for everyone. This can't be undone."
        confirmText="Delete"
        onConfirm={() => void deleteRev()}
        onCancel={() => setConfirmDelete(false)}
      />

      <ImageViewer
        open={avatarOpen}
        images={[avatarSources[avatarSource] || avatarSources[0]]}
        index={0}
        authorName={person.name}
        onClose={() => setAvatarOpen(false)}
        onIndexChange={() => undefined}
        onImageError={() =>
          setAvatarSource((index) =>
            index + 1 < avatarSources.length ? index + 1 : index
          )
        }
      />
    </ViewerDialog>
  );
}

let sessionCount = 0;
const sessionKeys = new WeakMap<RevViewerRequest, number>();

/** Opens whenever something asks to play Revs (revViewerAtom). */
export function RevViewer() {
  const [request, setRequest] = useAtom(revViewerAtom);
  const navigate = useNavigate();

  const close = useCallback(() => {
    const fromLink = request?.fromLink;
    setRequest(null);
    if (fromLink) navigate('/', { replace: true });
  }, [request, setRequest, navigate]);

  if (!request) return null;
  // A new request starts a fresh session, even for the same person.
  let key = sessionKeys.get(request);
  if (!key) {
    key = ++sessionCount;
    sessionKeys.set(request, key);
  }
  return <RevViewerSession key={key} request={request} onClose={close} />;
}
