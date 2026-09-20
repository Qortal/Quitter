import { styled } from '@mui/system';
import { CircularProgress, Typography } from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useAtomValue } from 'jotai';
import {
  isLoadingNotificationsAtom,
  notificationsAtom,
  type Notification,
} from '../state/global/notifications';
import { accentWash } from '../styles/theme/theme';
import {
  formatNotificationTimestamp,
  previewNotifications,
} from '../utils/notifications';
import { useOpenNotification } from '../hooks/useOpenNotification';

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

const PreviewItem = styled('button')<{ $unread?: boolean }>(
  ({ theme, $unread }) => ({
    appearance: 'none',
    width: '100%',
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1.25),
    padding: theme.spacing(1.25, 2),
    border: 'none',
    borderBottom: `1px solid ${theme.palette.divider}`,
    backgroundColor: $unread ? accentWash(theme, 0.06) : 'transparent',
    color: theme.palette.text.primary,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background-color 0.15s ease',
    '&:hover': {
      backgroundColor: accentWash(theme, 0.1),
    },
  })
);

const PreviewIcon = styled('div')<{
  $type: Notification['type'];
}>(({ theme, $type }) => {
  const colors = {
    follower: theme.palette.primary.main,
    mention: theme.palette.warning.main,
    reply: theme.palette.success.main,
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
  if (type === 'mention') return <AlternateEmailIcon />;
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
  const notifications = useAtomValue(notificationsAtom);
  const isLoading = useAtomValue(isLoadingNotificationsAtom);
  const items = previewNotifications(notifications);
  const openNotification = useOpenNotification(onUserClick, onPostClick);

  return (
    <PreviewBody>
      {isLoading && items.length === 0 ? (
        <PreviewState>
          <CircularProgress size={22} />
          <Typography variant="body2">Loading notifications...</Typography>
        </PreviewState>
      ) : items.length === 0 ? (
        <PreviewState>
          <Typography variant="body2">No notifications yet</Typography>
        </PreviewState>
      ) : (
        <PreviewList aria-label="Notification preview">
          {items.map((notification) => (
            <PreviewItem
              key={notification.id}
              type="button"
              $unread={notification.unread}
              onClick={() => {
                openNotification(notification);
                onItemOpen?.();
              }}
            >
              <PreviewIcon $type={notification.type}>
                {notificationIcon(notification.type)}
              </PreviewIcon>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: 13,
                    lineHeight: 1.4,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  <strong>@{notification.userName}</strong>{' '}
                  {notification.message}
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
          ))}
        </PreviewList>
      )}
      <SeeAllButton type="button" onClick={onSeeAll}>
        <ArrowBackIcon sx={{ fontSize: 18 }} />
        See all notifications
      </SeeAllButton>
    </PreviewBody>
  );
}
