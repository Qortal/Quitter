import { useEffect } from 'react';
import { styled } from '@mui/system';
import { Button, CircularProgress, Typography } from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import FavoriteIcon from '@mui/icons-material/Favorite';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  isLoadingNotificationsAtom,
  notificationsErrorAtom,
  visibleNotificationsAtom,
  type Notification,
} from '../state/global/notifications';
import { requestNotificationRefresh } from '../utils/homeFeedRefresh';
import { accentWash } from '../styles/theme/theme';
import { SUPER_GOLD } from './superlikes/superLikeStyle';
import {
  formatNotificationTimestamp,
  previewNotifications,
} from '../utils/notifications';
import { newestNotificationTime } from '../utils/notificationBell';
import { setLastViewedNotificationsTimestamp } from '../utils/notificationTimestamp';
import { useOpenNotification } from '../hooks/useOpenNotification';
import {
  notificationIsFresh,
  useSeenNotifications,
} from '../hooks/useSeenNotifications';
import { MarkAllReadButton } from './MarkAllReadButton';
import { NotificationMessageText } from './NotificationMessageText';
import { RevPendingNotice } from './revs/RevPendingNotice';
import { useWarmNotificationPosts } from '../hooks/useWarmNotificationPosts';

const PreviewBody = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
});

const PreviewList = styled('div')(({ theme }) => ({
  overflowY: 'auto',
  flex: '1 1 auto',
  minHeight: 0,
  scrollbarWidth: 'thin',
  scrollbarColor: `${accentWash(theme, 0.42)} transparent`,
  '&::-webkit-scrollbar': {
    width: 6,
  },
  '&::-webkit-scrollbar-thumb': {
    borderRadius: 6,
    backgroundColor: accentWash(theme, 0.42),
  },
}));

const PreviewActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexShrink: 0,
  padding: theme.spacing(0.5, 1),
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const PreviewItem = styled('button', {
  shouldForwardProp: (prop) => prop !== '$fresh',
})<{ $fresh?: boolean }>(
  ({ theme, $fresh }) => ({
    appearance: 'none',
    width: '100%',
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1.25),
    padding: theme.spacing(1.25, 2),
    border: 'none',
    borderBottom: `1px solid ${theme.palette.divider}`,
    backgroundColor: $fresh ? accentWash(theme, 0.14) : 'transparent',
    boxShadow: $fresh ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
    color: $fresh ? theme.palette.text.primary : theme.palette.text.secondary,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background-color 0.15s ease',
    '&:hover': {
      backgroundColor: $fresh
        ? accentWash(theme, 0.22)
        : accentWash(theme, 0.06),
    },
  })
);

const PreviewIcon = styled('div', {
  shouldForwardProp: (prop) => prop !== '$fresh' && prop !== '$type',
})<{
  $type: Notification['type'];
  $fresh?: boolean;
}>(({ theme, $type, $fresh }) => {
  const colors = {
    follower: theme.palette.primary.main,
    unfollow: theme.palette.text.secondary,
    post: theme.palette.primary.main,
    mention: theme.palette.warning.main,
    'rev-mention': theme.palette.warning.main,
    reply: theme.palette.success.main,
    'rev-reply': theme.palette.success.main,
    like: '#f91880',
    superlike: SUPER_GOLD,
  };
  return {
    width: 32,
    height: 32,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    backgroundColor: `${colors[$type]}20`,
    color: colors[$type],
    opacity: $fresh ? 1 : 0.45,
    '& svg': {
      fontSize: 18,
    },
  };
});

const PreviewState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(3, 2),
  color: theme.palette.text.secondary,
  textAlign: 'center',
}));

const SeeAllButton = styled('button')(({ theme }) => ({
  appearance: 'none',
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.5, 2),
  border: 'none',
  borderTop: `1px solid ${theme.palette.divider}`,
  flexShrink: 0,
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.primary.main,
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 14,
  transition: 'background-color 0.15s ease',
  '&:hover': {
    backgroundColor: accentWash(theme, 0.1),
  },
}));

function notificationIcon(type: Notification['type']) {
  if (type === 'follower') return <PersonAddIcon />;
  if (type === 'unfollow') return <PersonRemoveIcon />;
  if (type === 'mention' || type === 'rev-mention') {
    return <AlternateEmailIcon />;
  }
  if (type === 'like') return <FavoriteIcon />;
  if (type === 'superlike') return <AutoAwesomeRoundedIcon />;
  if (type === 'post') return <ChatBubbleOutlineIcon />;
  return <ReplyIcon />;
}

interface NotificationsPreviewProps {
  onSeeAll: () => void;
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onItemOpen?: () => void;
}

export function NotificationsPreview({
  onSeeAll,
  onUserClick,
  onPostClick,
  onItemOpen,
}: NotificationsPreviewProps) {
  const { auth } = useGlobal();
  const notifications = useAtomValue(visibleNotificationsAtom);
  const isLoading = useAtomValue(isLoadingNotificationsAtom);
  const loadError = useAtomValue(notificationsErrorAtom);
  const items = previewNotifications(notifications);
  useWarmNotificationPosts(items);
  const seen = useSeenNotifications(auth?.name);
  // Listing them rests the bell, also for one that arrives while the panel is
  // open. Only opening a notification marks it read.
  const newestShown = newestNotificationTime(items);
  useEffect(() => {
    if (auth?.name) {
      setLastViewedNotificationsTimestamp(auth.name, newestShown);
    }
  }, [auth?.name, newestShown]);
  const openNotification = useOpenNotification(onUserClick, onPostClick);

  return (
    <PreviewBody>
      <RevPendingNotice dense onOpen={onItemOpen} />
      {items.length > 0 ? (
        <PreviewActions>
          <MarkAllReadButton seen={seen} />
        </PreviewActions>
      ) : null}
      {isLoading && items.length === 0 ? (
        <PreviewState>
          <CircularProgress size={22} />
          <Typography variant="body2">Loading notifications...</Typography>
        </PreviewState>
      ) : items.length === 0 && loadError ? (
        <PreviewState role="alert">
          <Typography variant="body2">
            Couldn&apos;t load notifications
          </Typography>
          <Button size="small" onClick={requestNotificationRefresh}>
            Retry
          </Button>
        </PreviewState>
      ) : items.length === 0 ? (
        <PreviewState>
          <Typography variant="body2">No notifications yet</Typography>
        </PreviewState>
      ) : (
        <PreviewList aria-label="Notification preview">
          {items.map((notification) => {
            const fresh = notificationIsFresh(notification, seen);
            return (
            <PreviewItem
              key={notification.id}
              type="button"
              $fresh={fresh}
              data-seen={fresh ? 'false' : 'true'}
              onClick={() => {
                openNotification(notification);
                onItemOpen?.();
              }}
            >
              <PreviewIcon $type={notification.type} $fresh={fresh}>
                {notificationIcon(notification.type)}
              </PreviewIcon>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: 13,
                    lineHeight: 1.4,
                    fontWeight: fresh ? 600 : 400,
                    color: fresh ? 'text.primary' : 'text.secondary',
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  <NotificationMessageText notification={notification} />
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontSize: 12 }}
                >
                  {formatNotificationTimestamp(notification.timestamp)}
                </Typography>
              </div>
            </PreviewItem>
            );
          })}
        </PreviewList>
      )}
      <SeeAllButton type="button" onClick={onSeeAll}>
        <ArrowBackIcon sx={{ fontSize: 18 }} />
        See all notifications
      </SeeAllButton>
    </PreviewBody>
  );
}
