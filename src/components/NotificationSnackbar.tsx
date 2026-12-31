import { forwardRef, useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAtom, useSetAtom } from 'jotai';
import { keyframes } from '@mui/system';
import { Snackbar, IconButton } from '@mui/material';
import { styled, type Theme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import FavoriteIcon from '@mui/icons-material/Favorite';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import {
  arrivalShownAtom,
  visibleNotificationsAtom,
  shownNotificationIdsAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
  hasUnreadNotificationsAtom,
  Notification,
} from '../state/global/notifications';
import { playNotificationSound } from '../utils/notificationSound';
import {
  rememberSeenNotifications,
  setLastViewedNotificationsTimestamp,
} from '../utils/notificationTimestamp';
import { formatNotificationTimestamp } from '../utils/notifications';
import {
  isPostOnScreen,
  notificationNewPostId,
  notificationPostOnScreen,
} from '../utils/postOnScreen';
import { headerFill } from '../styles/theme/theme';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useGlobal } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { NotificationMessageText } from './NotificationMessageText';
import { SUPER_GOLD } from './superlikes/superLikeStyle';

function typeColor(theme: Theme, type: Notification['type']): string {
  switch (type) {
    case 'like':
      return '#f91880';
    case 'superlike':
      return SUPER_GOLD;
    case 'reply':
    case 'rev-reply':
      return theme.palette.success.main;
    case 'mention':
    case 'rev-mention':
      return theme.palette.warning.main;
    case 'unfollow':
      return theme.palette.text.secondary;
    default:
      return theme.palette.primary.main;
  }
}

const Card = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => {
  const dark = theme.palette.mode === 'dark';
  return {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: $compact ? 10 : 12,
    width: $compact ? '100%' : 360,
    maxWidth: '100%',
    boxSizing: 'border-box',
    padding: $compact ? '8px 4px 10px 10px' : '12px 6px 14px 14px',
    borderRadius: $compact ? 16 : 18,
    overflow: 'hidden',
    background: headerFill(theme, 'chromeStrong'),
    backdropFilter: 'blur(18px) saturate(1.4)',
    border: `1px solid ${dark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 20, 25, 0.08)'}`,
    boxShadow: dark
      ? '0 10px 28px rgba(0, 0, 0, 0.55), 0 2px 6px rgba(0, 0, 0, 0.3)'
      : '0 10px 28px rgba(15, 20, 25, 0.14), 0 2px 6px rgba(15, 20, 25, 0.06)',
    color: theme.palette.text.primary,
    cursor: 'pointer',
    transition: 'box-shadow 0.2s ease',
    '@media (hover: hover)': {
      '&:hover': {
        boxShadow: dark
          ? '0 14px 34px rgba(0, 0, 0, 0.6), 0 2px 6px rgba(0, 0, 0, 0.3)'
          : '0 14px 34px rgba(15, 20, 25, 0.18), 0 2px 6px rgba(15, 20, 25, 0.06)',
      },
    },
  };
});

const AvatarSlot = styled('div')({
  position: 'relative',
  flexShrink: 0,
  display: 'flex',
});

const TypeBadge = styled('span', {
  shouldForwardProp: (prop) => prop !== '$type' && prop !== '$compact',
})<{ $type: Notification['type']; $compact?: boolean }>(({
  theme,
  $type,
  $compact,
}) => {
  const size = $compact ? 18 : 20;
  return {
    position: 'absolute',
    right: -4,
    bottom: -3,
    width: size,
    height: size,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: typeColor(theme, $type),
    color: '#fff',
    boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
    '& svg': {
      fontSize: $compact ? 11 : 12,
    },
  };
});

const Body = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
});

const Message = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  fontSize: $compact ? 13 : 14,
  lineHeight: 1.3,
  color: theme.palette.text.primary,
  overflow: 'hidden',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  wordBreak: 'break-word',
  '& strong': {
    fontWeight: 700,
  },
}));

const Caption = styled('div', {
  shouldForwardProp: (prop) => prop !== '$type' && prop !== '$compact',
})<{ $type: Notification['type']; $compact?: boolean }>(
  ({ theme, $type, $compact }) => ({
    fontSize: $compact ? 11.5 : 12,
    lineHeight: 1.25,
    color: theme.palette.text.secondary,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    '& .arrival-kind': {
      color: typeColor(theme, $type),
      fontWeight: 700,
    },
  })
);

const MobileToast = styled('div')({
  position: 'fixed',
  zIndex: 1400,
  left: 12,
  bottom:
    'calc(var(--torq-mobile-nav-height) + var(--torq-safe-bottom) + 12px)',
  // Leaves room for the post button at the lower right.
  width: 'min(272px, calc(100vw - 96px))',
  transform: 'translateY(18px) scale(0.94)',
  opacity: 0,
  pointerEvents: 'auto',
});

const shrinkCountdown = keyframes`
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
`;

const ARRIVAL_HOLD_MS = 5000;
const HUB_HIDE_MS = 5000;
const FLY_MS = 680;
/** How often a showing card checks whether its post has come into view. */
const POST_WATCH_MS = 400;

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function notificationBell() {
  return document.querySelector<HTMLElement>('[data-torq-notification-bell]');
}

/** Where the bell is, while it is on screen to fly into. */
function bellOnScreen(bell: HTMLElement | null): DOMRect | null {
  // A parked menu button still has a box where it rests, faded out.
  if (!bell || bell.dataset.parked === 'true') return null;
  const box = bell.getBoundingClientRect();
  const visible =
    box.width > 0 &&
    box.height > 0 &&
    box.bottom > 0 &&
    box.top < window.innerHeight;
  if (!visible) return null;
  // The side bar, an image or a Rev can cover it without parking it: the
  // card then fades instead of flying in under them.
  const top =
    typeof document.elementFromPoint === 'function'
      ? document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2
        )
      : null;
  return top && !bell.contains(top) ? null : box;
}

/** The card's transform as it rests now, to start leaving from. */
function restingTransform(card: HTMLElement): string {
  const current = getComputedStyle(card).transform;
  return current || 'none';
}

function playEnter(card: HTMLElement) {
  card.getAnimations?.().forEach((animation) => animation.cancel());
  if (typeof card.animate !== 'function' || prefersReducedMotion()) {
    card.style.opacity = '1';
    card.style.transform = 'none';
    return;
  }
  card.animate(
    [
      {
        transform: 'translateY(22px) scale(0.92)',
        opacity: 0,
      },
      {
        transform: 'translateY(-3px) scale(1.02)',
        opacity: 1,
        offset: 0.72,
      },
      {
        transform: 'translateY(0) scale(1)',
        opacity: 1,
      },
    ],
    {
      duration: 480,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );
}

/**
 * Fly into the bell, or just fade down when the bell is not wanted or is
 * not on screen.
 */
async function playExit(card: HTMLElement, toBell = true) {
  card.style.pointerEvents = 'none';
  const bell = toBell ? notificationBell() : null;
  if (typeof card.animate !== 'function' || prefersReducedMotion()) {
    card.style.opacity = '0';
    return;
  }

  const from = card.getBoundingClientRect();
  const to = bellOnScreen(bell);
  const bellReady = to !== null;
  const rest = restingTransform(card);
  card.getAnimations?.().forEach((animation) => animation.cancel());
  const dx = to ? to.left + to.width / 2 - (from.left + from.width / 2) : 0;
  const dy = to ? to.top + to.height / 2 - (from.top + from.height / 2) : 0;
  const flyTo = (scale: number, progress: number) =>
    `translateX(${Math.round(dx * progress)}px) translateY(${Math.round(dy * progress)}px) scale(${scale})`;

  const frames: Keyframe[] = bellReady
    ? [
        { transform: rest, opacity: 1 },
        { transform: flyTo(0.94, 0.16), opacity: 1, offset: 0.28 },
        { transform: flyTo(0.34, 0.78), opacity: 0.9, offset: 0.78 },
        { transform: flyTo(0.08, 1), opacity: 0 },
      ]
    : [
        { transform: rest, opacity: 1 },
        {
          transform: 'translateY(18px) scale(0.96)',
          opacity: 0,
        },
      ];

  const animation = card.animate(frames, {
    duration: bellReady ? FLY_MS : 220,
    easing: 'cubic-bezier(0.55, 0, 0.15, 1)',
    fill: 'forwards',
  });
  try {
    await animation?.finished;
  } catch {
    /* cancelled when the toast unmounts */
  }

  // The bump goes on the icon inside, so it never replaces the transform
  // that parks the button or the scale of a press.
  const bump = bell?.querySelector<HTMLElement>('.MuiBadge-root') ?? bell;
  if (bellReady && bump && typeof bump.animate === 'function') {
    bump.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.22)', offset: 0.45 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }
}

/** A tapped card gives way under the finger as Notifications opens. */
async function playPressOut(card: HTMLElement) {
  card.style.pointerEvents = 'none';
  if (typeof card.animate !== 'function' || prefersReducedMotion()) {
    card.style.opacity = '0';
    return;
  }
  const rest = restingTransform(card);
  card.getAnimations?.().forEach((animation) => animation.cancel());
  const animation = card.animate(
    [
      { transform: rest, opacity: 1 },
      { transform: 'scale(0.96)', opacity: 0 },
    ],
    { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }
  );
  try {
    await animation?.finished;
  } catch {
    /* cancelled when the toast unmounts */
  }
}

/**
 * True once the post a showing notification announces is on screen,
 * for example when the feed adds it at the top while the card is up.
 */
function usePostCameIntoView(notification: Notification | null): boolean {
  const postId = notification ? notificationNewPostId(notification) : null;
  const [inView, setInView] = useState(false);

  useEffect(() => {
    setInView(false);
    if (!postId) return;
    const timer = window.setInterval(() => {
      // Nothing comes into view while Torq is hidden.
      if (document.hidden || !isPostOnScreen(postId)) return;
      setInView(true);
      window.clearInterval(timer);
    }, POST_WATCH_MS);
    return () => window.clearInterval(timer);
  }, [postId]);

  return inView;
}

interface NotificationSnackbarProps {
  onNotificationClick?: () => void;
}

function getNotificationIcon(type: Notification['type']) {
  switch (type) {
    case 'follower':
      return <PersonAddIcon />;
    case 'unfollow':
      return <PersonRemoveIcon />;
    case 'mention':
    case 'rev-mention':
      return <AlternateEmailIcon />;
    case 'reply':
    case 'rev-reply':
      return <ReplyIcon />;
    case 'like':
      return <FavoriteIcon />;
    case 'superlike':
      return <AutoAwesomeRoundedIcon />;
    case 'post':
      return <ChatBubbleOutlineIcon />;
  }
}

function getNotificationTypeLabel(type: Notification['type']): string {
  switch (type) {
    case 'follower':
      return 'New follower';
    case 'unfollow':
      return 'Unfollow';
    case 'mention':
    case 'rev-mention':
      return 'New mention';
    case 'reply':
    case 'rev-reply':
      return 'New reply';
    case 'like':
      return 'New like';
    case 'superlike':
      return 'New SuperLike';
    case 'post':
      return 'New post';
  }
}

function MobileArrival({
  notification,
  moreCount,
  postInView,
  onOpen,
  onDismiss,
}: {
  notification: Notification;
  moreCount: number;
  postInView: boolean;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef(false);
  const mountedRef = useRef(true);
  const onOpenRef = useRef(onOpen);
  const onDismissRef = useRef(onDismiss);
  onOpenRef.current = onOpen;
  onDismissRef.current = onDismiss;

  useEffect(() => {
    mountedRef.current = true;
    const card = cardRef.current;
    if (card) playEnter(card);
    return () => {
      mountedRef.current = false;
    };
  }, [notification.id]);

  const leave = useCallback((how: 'open' | 'bell' | 'quiet') => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const card = cardRef.current;
    // A tap opens Notifications at once rather than after a flight.
    if (how === 'open') onOpenRef.current();
    void (async () => {
      if (card) {
        await (how === 'open'
          ? playPressOut(card)
          : playExit(card, how === 'bell'));
      }
      if (!mountedRef.current) return;
      onDismissRef.current();
    })();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => leave('bell'), ARRIVAL_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [leave, notification.id]);

  useEffect(() => {
    if (postInView) leave('quiet');
  }, [leave, postInView]);

  return createPortal(
    <MobileToast
      ref={cardRef}
      data-testid="notification-arrival"
      role="status"
      aria-live="polite"
      onClick={() => leave('open')}
    >
      <ArrivalCard
        notification={notification}
        moreCount={moreCount}
        compact
        hideAfterMs={ARRIVAL_HOLD_MS}
        onClose={() => leave('bell')}
      />
    </MobileToast>,
    document.body
  );
}

const CountdownTrack = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: 3,
  overflow: 'hidden',
});

const CountdownFill = styled('div', {
  shouldForwardProp: (prop) => prop !== '$type' && prop !== '$durationMs',
})<{ $type: Notification['type']; $durationMs: number }>(
  ({ theme, $type, $durationMs }) => ({
    height: '100%',
    width: '100%',
    background: typeColor(theme, $type),
    opacity: 0.75,
    transformOrigin: 'left center',
    animation: `${shrinkCountdown} ${$durationMs}ms linear forwards`,
  })
);

function HideCountdown({
  durationMs,
  type,
}: {
  durationMs: number;
  type: Notification['type'];
}) {
  const [seconds, setSeconds] = useState(() =>
    Math.max(1, Math.ceil(durationMs / 1000))
  );

  useEffect(() => {
    const endsAt = Date.now() + durationMs;
    const tick = () => {
      setSeconds(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    };
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [durationMs]);

  return (
    <CountdownTrack role="timer" aria-label={`Hides in ${seconds} seconds`}>
      <CountdownFill $type={type} $durationMs={durationMs} />
    </CountdownTrack>
  );
}

const ArrivalCard = forwardRef<
  HTMLDivElement,
  {
    notification: Notification;
    moreCount: number;
    onClose: () => void;
    onOpen?: () => void;
    compact?: boolean;
    hideAfterMs: number;
  }
>(function ArrivalCard(
  { notification, moreCount, onClose, onOpen, compact = false, hideAfterMs },
  ref
) {
  const avatarSize = compact ? 36 : 42;
  return (
    <Card
      ref={ref}
      $compact={compact}
      onClick={onOpen}
      title="Open notifications"
      data-testid="notification-card"
    >
      <AvatarSlot>
        <QortalAvatar
          name={notification.userName}
          alt=""
          aria-hidden
          sx={{ width: avatarSize, height: avatarSize, fontSize: 15 }}
        >
          {notification.userName?.[0]?.toUpperCase()}
        </QortalAvatar>
        <TypeBadge $type={notification.type} $compact={compact} aria-hidden>
          {getNotificationIcon(notification.type)}
        </TypeBadge>
      </AvatarSlot>
      <Body>
        <Message $compact={compact}>
          <NotificationMessageText notification={notification} />
        </Message>
        <Caption $type={notification.type} $compact={compact}>
          <span className="arrival-kind">
            {getNotificationTypeLabel(notification.type)}
          </span>
          {' · '}
          {formatNotificationTimestamp(notification.timestamp)}
          {moreCount > 0 ? ` · +${moreCount} more` : null}
        </Caption>
      </Body>
      <IconButton
        size="small"
        aria-label="close"
        data-close-x="plain"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        sx={{
          alignSelf: 'flex-start',
          color: 'text.secondary',
          p: compact ? 0.5 : 0.75,
          mt: compact ? -0.25 : -0.5,
        }}
      >
        <CloseIcon sx={{ fontSize: compact ? 16 : 18 }} />
      </IconButton>
      <HideCountdown durationMs={hideAfterMs} type={notification.type} />
    </Card>
  );
});

export function NotificationSnackbar({
  onNotificationClick,
}: NotificationSnackbarProps) {
  const phoneLayout = usePhoneLayout();
  const { auth } = useGlobal();
  const [notifications] = useAtom(visibleNotificationsAtom);
  const [shownNotificationIds, setShownNotificationIds] = useAtom(
    shownNotificationIdsAtom
  );
  const [snackbarEnabled] = useAtom(notificationSnackbarEnabledAtom);
  const [soundEnabled] = useAtom(notificationSoundEnabledAtom);
  const [, setHasUnread] = useAtom(hasUnreadNotificationsAtom);

  const [currentNotification, setCurrentNotification] =
    useState<Notification | null>(null);
  const [moreCount, setMoreCount] = useState(0);
  const [open, setOpen] = useState(false);
  const postInView = usePostCameIntoView(open ? currentNotification : null);
  const setArrivalShown = useSetAtom(arrivalShownAtom);

  // Other notes in the same corner step aside while the card is up.
  useEffect(() => {
    setArrivalShown(open);
    return () => setArrivalShown(false);
  }, [open, setArrivalShown]);

  // Show the newest fresh notification, and count the rest that arrived with it
  useEffect(() => {
    if (open || !snackbarEnabled) return;

    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    const unshown = notifications.filter(
      (notification) =>
        !shownNotificationIds.includes(notification.id) && notification.unread
    );
    const recent = unshown.filter(
      (notification) => notification.timestamp > twentyFourHoursAgo
    );
    if (recent.length === 0) return;

    // A post already on screen needs no card of its own.
    const onScreen = recent.filter(notificationPostOnScreen);
    const candidates = recent
      .filter((notification) => !onScreen.includes(notification))
      .sort((left, right) => right.timestamp - left.timestamp);

    // Mark all of them as shown so only one card appears per arrival.
    setShownNotificationIds((prev) => [
      ...prev,
      ...unshown.map((notification) => notification.id),
    ]);
    if (auth?.name && onScreen.length > 0) {
      rememberSeenNotifications(auth.name, onScreen);
    }
    if (candidates.length === 0) return;

    setCurrentNotification(candidates[0]);
    setMoreCount(candidates.length - 1);
    setOpen(true);
    if (soundEnabled) {
      playNotificationSound();
    }
  }, [
    auth?.name,
    notifications,
    open,
    setShownNotificationIds,
    snackbarEnabled,
    shownNotificationIds,
    soundEnabled,
  ]);

  const handleClose = useCallback(
    (_event?: React.SyntheticEvent | Event, reason?: string) => {
      // Don't close on clickaway, only on timeout or manual close
      if (reason === 'clickaway') {
        return;
      }
      setOpen(false);
    },
    []
  );

  // The post came into view while its card was up: the card has nothing to add.
  useEffect(() => {
    if (!postInView || !currentNotification) return;
    if (auth?.name) rememberSeenNotifications(auth.name, [currentNotification]);
    if (!phoneLayout) handleClose();
  }, [auth?.name, currentNotification, handleClose, phoneLayout, postInView]);

  const openNotifications = useCallback(() => {
    if (auth?.name) {
      setLastViewedNotificationsTimestamp(auth.name);
    }
    setHasUnread(false);
    onNotificationClick?.();
  }, [onNotificationClick, auth?.name, setHasUnread]);

  const handleNotificationClick = useCallback(() => {
    openNotifications();
    if (onNotificationClick) handleClose();
  }, [openNotifications, onNotificationClick, handleClose]);

  if (!currentNotification || !snackbarEnabled) {
    return null;
  }

  if (phoneLayout) {
    if (!open) return null;
    return (
      <MobileArrival
        notification={currentNotification}
        moreCount={moreCount}
        postInView={postInView}
        onOpen={openNotifications}
        onDismiss={handleClose}
      />
    );
  }

  return (
    <Snackbar
      open={open}
      autoHideDuration={HUB_HIDE_MS}
      onClose={handleClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      sx={{ bottom: { xs: 16, sm: 24 }, right: { xs: 16, sm: 24 } }}
    >
      <ArrivalCard
        notification={currentNotification}
        moreCount={moreCount}
        hideAfterMs={HUB_HIDE_MS}
        onOpen={handleNotificationClick}
        onClose={() => handleClose()}
      />
    </Snackbar>
  );
}
