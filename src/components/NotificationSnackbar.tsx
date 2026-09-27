import { forwardRef, useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAtom } from 'jotai';
import { keyframes, styled } from '@mui/system';
import { Snackbar, Alert, AlertTitle, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import {
  notificationsAtom,
  shownNotificationIdsAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
  hasUnreadNotificationsAtom,
  Notification,
} from '../state/global/notifications';
import { playNotificationSound } from '../utils/notificationSound';
import { setLastViewedNotificationsTimestamp } from '../utils/notificationTimestamp';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useGlobal } from 'qapp-core';

const StyledAlert = styled(Alert)(({ theme }) => ({
  minWidth: '300px',
  maxWidth: '400px',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.6)'
      : '0 8px 24px rgba(0, 0, 0, 0.15)',
  borderRadius: theme.spacing(1.5),
  '& .MuiAlert-message': {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
  },
  '& .MuiAlert-icon': {
    fontSize: '28px',
  },
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  '&:hover': {
    transform: 'translateY(-2px)',
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 12px 32px rgba(0, 0, 0, 0.7)'
        : '0 12px 32px rgba(0, 0, 0, 0.2)',
  },
}));

const NotificationMessage = styled('div')(({ theme }) => ({
  fontSize: '13px',
  fontWeight: 500,
  color: theme.palette.text.primary,
}));

const MobileToast = styled('div')({
  position: 'fixed',
  zIndex: 1400,
  left: 12,
  bottom:
    'calc(var(--torq-mobile-nav-height) + var(--torq-safe-bottom) + 12px)',
  width: 'min(280px, calc(100vw - 84px))',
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

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function notificationBell() {
  return document.querySelector<HTMLElement>('[data-torq-notification-bell]');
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

async function playExit(card: HTMLElement) {
  card.style.pointerEvents = 'none';
  const bell = notificationBell();
  if (typeof card.animate !== 'function' || prefersReducedMotion()) {
    card.style.opacity = '0';
    return;
  }

  const from = card.getBoundingClientRect();
  const to = bell?.getBoundingClientRect();
  const bellReady = Boolean(to && to.width > 0 && to.height > 0);
  const current = getComputedStyle(card).transform;
  const rest =
    !current || current === 'none'
      ? 'translateX(-50%) translateY(0) scale(1)'
      : current;
  card.getAnimations?.().forEach((animation) => animation.cancel());
  const dx =
    bellReady && to ? to.left + to.width / 2 - (from.left + from.width / 2) : 0;
  const dy =
    bellReady && to ? to.top + to.height / 2 - (from.top + from.height / 2) : 0;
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

  if (bellReady && bell && typeof bell.animate === 'function') {
    bell.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.22)', offset: 0.45 },
        { transform: 'scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }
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
      return <AlternateEmailIcon />;
    case 'reply':
      return <ReplyIcon />;
    case 'like':
      return <FavoriteIcon />;
    case 'post':
      return <ChatBubbleOutlineIcon />;
  }
}

function getNotificationSeverity(
  type: Notification['type']
): 'info' | 'success' | 'warning' | 'error' {
  switch (type) {
    case 'follower':
      return 'info';
    case 'unfollow':
      return 'info';
    case 'mention':
      return 'warning';
    case 'reply':
      return 'success';
    case 'like':
      return 'info';
    case 'post':
      return 'info';
  }
}

function getNotificationTypeLabel(type: Notification['type']): string {
  switch (type) {
    case 'follower':
      return 'New follower';
    case 'unfollow':
      return 'Unfollow';
    case 'mention':
      return 'New mention';
    case 'reply':
      return 'New reply';
    case 'like':
      return 'New like';
    case 'post':
      return 'New post';
  }
}

function MobileArrival({
  notification,
  onOpen,
  onDismiss,
}: {
  notification: Notification;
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

  const leave = useCallback((thenOpen: boolean) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const card = cardRef.current;
    void (async () => {
      if (card) await playExit(card);
      if (!mountedRef.current) return;
      if (thenOpen) onOpenRef.current();
      onDismissRef.current();
    })();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => leave(false), ARRIVAL_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [leave, notification.id]);

  return createPortal(
    <MobileToast
      ref={cardRef}
      data-testid="notification-arrival"
      role="status"
      aria-live="polite"
      onClick={() => leave(true)}
    >
      <ArrivalAlert
        notification={notification}
        fillWidth
        hideAfterMs={ARRIVAL_HOLD_MS}
        onClose={() => leave(false)}
      />
    </MobileToast>,
    document.body
  );
}

const CountdownTrack = styled('div')({
  flex: 1,
  height: 3,
  borderRadius: 99,
  background: 'rgba(127, 127, 127, 0.28)',
  overflow: 'hidden',
});

const CountdownFill = styled('div')<{ durationMs: number }>(
  ({ durationMs }) => ({
    height: '100%',
    width: '100%',
    background: 'currentColor',
    opacity: 0.85,
    transformOrigin: 'left center',
    animation: `${shrinkCountdown} ${durationMs}ms linear forwards`,
  })
);

function HideCountdown({ durationMs }: { durationMs: number }) {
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
    <div
      aria-label={`Hides in ${seconds} seconds`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        marginTop: 6,
      }}
    >
      <CountdownTrack aria-hidden>
        <CountdownFill durationMs={durationMs} />
      </CountdownTrack>
      <span
        style={{
          fontSize: 12,
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          minWidth: 24,
          textAlign: 'right',
        }}
      >
        {seconds}s
      </span>
    </div>
  );
}

const ArrivalAlert = forwardRef<
  HTMLDivElement,
  {
    notification: Notification;
    onClose: () => void;
    onOpen?: () => void;
    fillWidth?: boolean;
    hideAfterMs: number;
  }
>(function ArrivalAlert(
  { notification, onClose, onOpen, fillWidth = false, hideAfterMs },
  ref
) {
  return (
    <StyledAlert
      ref={ref}
      severity={getNotificationSeverity(notification.type)}
      icon={getNotificationIcon(notification.type)}
      onClick={onOpen}
      sx={{
        ...(fillWidth ? { minWidth: 0, width: '100%', maxWidth: 'none' } : {}),
        ...(notification.type === 'like'
          ? { '& .MuiAlert-icon': { color: '#f91880' } }
          : {}),
      }}
      action={
        <IconButton
          size="small"
          aria-label="close"
          color="inherit"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      }
    >
      <AlertTitle sx={{ mb: 0.5, fontSize: '14px', fontWeight: 600 }}>
        {getNotificationTypeLabel(notification.type)}
      </AlertTitle>
      <NotificationMessage>
        Click to view your notifications
      </NotificationMessage>
      <HideCountdown durationMs={hideAfterMs} />
    </StyledAlert>
  );
});

export function NotificationSnackbar({
  onNotificationClick,
}: NotificationSnackbarProps) {
  const phoneLayout = usePhoneLayout();
  const { auth } = useGlobal();
  const [notifications] = useAtom(notificationsAtom);
  const [shownNotificationIds, setShownNotificationIds] = useAtom(
    shownNotificationIdsAtom
  );
  const [snackbarEnabled] = useAtom(notificationSnackbarEnabledAtom);
  const [soundEnabled] = useAtom(notificationSoundEnabledAtom);
  const [, setHasUnread] = useAtom(hasUnreadNotificationsAtom);

  const [currentNotification, setCurrentNotification] =
    useState<Notification | null>(null);
  const [open, setOpen] = useState(false);

  // Find a random unshown notification
  const findRandomNotification = useCallback(() => {
    if (!snackbarEnabled) return null;

    const now = Date.now();
    const twentyFourHoursAgo = now - 24 * 60 * 60 * 1000; // 24 hours in milliseconds

    // Find all unshown, unread notifications that are less than 24 hours old
    const unshownNotifications = notifications.filter(
      (notification) =>
        !shownNotificationIds.includes(notification.id) &&
        notification.unread &&
        notification.timestamp > twentyFourHoursAgo // Only show notifications from last 24 hours
    );

    // If there are no unshown notifications, return null
    if (unshownNotifications.length === 0) return null;

    // Randomly pick one notification
    const randomIndex = Math.floor(Math.random() * unshownNotifications.length);
    return unshownNotifications[randomIndex];
  }, [notifications, shownNotificationIds, snackbarEnabled]);

  // Check for new notifications and show one randomly
  useEffect(() => {
    // Only check if no notification is currently being shown
    if (!open && snackbarEnabled) {
      const randomNotification = findRandomNotification();
      if (randomNotification) {
        setCurrentNotification(randomNotification);
        setOpen(true);

        // Play notification sound if enabled
        if (soundEnabled) {
          playNotificationSound();
        }

        // Mark ALL current unshown notifications as shown to prevent showing more
        const unshownIds = notifications
          .filter((n) => !shownNotificationIds.includes(n.id) && n.unread)
          .map((n) => n.id);
        setShownNotificationIds((prev) => [...prev, ...unshownIds]);
      }
    }
  }, [
    notifications,
    open,
    findRandomNotification,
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
      <ArrivalAlert
        notification={currentNotification}
        hideAfterMs={HUB_HIDE_MS}
        onOpen={handleNotificationClick}
        onClose={() => handleClose()}
      />
    </Snackbar>
  );
}
