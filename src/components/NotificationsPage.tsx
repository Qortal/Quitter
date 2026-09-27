import { styled } from '@mui/system';
import { accentWash, headerFill } from '../styles/theme/theme';
import {
  Typography,
  IconButton,
  Divider,
  ToggleButton,
  ToggleButtonGroup,
  Box,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useState, useMemo, useEffect } from 'react';
import { useAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  notificationsAtom,
  isLoadingNotificationsAtom,
} from '../state/global/notifications';
import { setLastViewedNotificationsTimestamp } from '../utils/notificationTimestamp';
import { isPhoneWidth } from '../utils/notificationBell';
import { scrollPageToTop } from '../utils/pageScroll';
import type { Notification } from '../state/global/notifications';
import {
  formatNotificationTimestamp,
  sortNotificationsNewestFirst,
} from '../utils/notifications';
import { useOpenNotification } from '../hooks/useOpenNotification';
import {
  notificationIsFresh,
  useMarkNotificationsPreviewed,
  useSeenNotifications,
} from '../hooks/useSeenNotifications';
import { NotificationMessageText } from './NotificationMessageText';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  background: headerFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.5),
    gap: theme.spacing(1.5),
  },
}));

const HeaderTop = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: '16px',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    gap: '12px',
  },
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
  transition: 'all 0.2s ease',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)',
    transform: 'scale(1.1)',
  },
}));

const NotificationsList = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

const NotificationItem = styled('div', {
  shouldForwardProp: (prop) => prop !== '$fresh',
})<{ $fresh?: boolean }>(({ theme, $fresh }) => ({
  display: 'flex',
  gap: theme.spacing(2),
  padding: theme.spacing(2.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  cursor: 'pointer',
  transition: 'background-color 0.2s ease',
  backgroundColor: $fresh ? accentWash(theme, 0.14) : 'transparent',
  boxShadow: $fresh ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
  '&:hover': {
    backgroundColor: $fresh
      ? accentWash(theme, 0.22)
      : theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(0, 0, 0, 0.03)',
  },
}));

const NotificationIcon = styled('div', {
  shouldForwardProp: (prop) => prop !== '$fresh' && prop !== 'type',
})<{
  type: Notification['type'];
  $fresh?: boolean;
}>(({ theme, type, $fresh }) => {
  const colors = {
    follower: theme.palette.primary.main,
    unfollow: theme.palette.text.secondary,
    mention: theme.palette.warning.main,
    reply: theme.palette.success.main,
    like: '#f91880',
    post: theme.palette.primary.main,
  };
  return {
    width: '48px',
    height: '48px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      theme.palette.mode === 'dark' ? `${colors[type]}20` : `${colors[type]}15`,
    color: colors[type],
    flexShrink: 0,
    opacity: $fresh ? 1 : 0.45,
  };
});

const NotificationContent = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
});

const NotificationText = styled(Typography, {
  shouldForwardProp: (prop) => prop !== '$fresh',
})<{ $fresh?: boolean }>(({ theme, $fresh }) => ({
  fontSize: '15px',
  lineHeight: 1.5,
  fontWeight: $fresh ? 500 : 400,
  color: $fresh ? theme.palette.text.primary : theme.palette.text.secondary,
  '& strong': {
    fontWeight: 700,
    color: $fresh ? theme.palette.text.primary : theme.palette.text.secondary,
  },
}));

const NotificationTime = styled(Typography)(({ theme }) => ({
  fontSize: '13px',
  color: theme.palette.text.secondary,
}));

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(8, 4),
  gap: theme.spacing(2),
  minHeight: '400px',
  textAlign: 'center',
}));

const EmptyIcon = styled('div')(({ theme }) => ({
  width: 120,
  height: 120,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '64px',
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(29, 155, 240, 0.1), rgba(29, 155, 240, 0.05))'
      : 'linear-gradient(135deg, rgba(29, 155, 240, 0.08), rgba(29, 155, 240, 0.03))',
  border: `2px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.2)'
      : 'rgba(29, 155, 240, 0.15)'
  }`,
}));

const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ theme }) => ({
  width: '100%',
  display: 'flex !important',
  overflowX: 'auto',
  overflowY: 'hidden',
  flexWrap: 'nowrap',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': {
    display: 'none',
  },
  [theme.breakpoints.down('sm')]: {
    overflow: 'hidden',
    flexWrap: 'nowrap',
  },
  '& .MuiToggleButton-root': {
    border: `1px solid ${theme.palette.divider}`,
    color: theme.palette.text.secondary,
    padding: theme.spacing(0.75, 1.25),
    textTransform: 'none',
    fontWeight: 500,
    fontSize: '0.8125rem',
    gap: theme.spacing(0.75),
    flex: '0 0 auto',
    whiteSpace: 'nowrap',
    overflow: 'visible',
    '&.Mui-selected': {
      backgroundColor: theme.palette.primary.main,
      color: '#fff',
      '&:hover': {
        backgroundColor: theme.palette.primary.dark,
      },
    },
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(29, 155, 240, 0.1)'
          : 'rgba(29, 155, 240, 0.08)',
    },
    // Mobile adjustments
    [theme.breakpoints.down('sm')]: {
      flex: '1 1 0',
      minWidth: 0,
      justifyContent: 'center',
      padding: '6px 3px',
      fontSize: '11.5px',
      gap: '3px',
      '& .MuiSvgIcon-root': {
        fontSize: '15px',
      },
    },
  },
}));

const InfoBanner = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(2),
  margin: theme.spacing(2),
  borderRadius: theme.spacing(1.5),
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.1)'
      : 'rgba(29, 155, 240, 0.08)',
  border: `1px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.2)'
      : 'rgba(29, 155, 240, 0.15)'
  }`,
}));

interface NotificationsPageProps {
  onBack?: () => void;
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
}

type NotificationTab = 'all' | 'followers' | 'mentions' | 'replies' | 'likes';

export function NotificationsPage({
  onBack = () => {},
  onUserClick,
  onPostClick,
}: NotificationsPageProps) {
  const { auth } = useGlobal();
  const [notifications] = useAtom(notificationsAtom);
  const [isLoading] = useAtom(isLoadingNotificationsAtom);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const openNotification = useOpenNotification(onUserClick, onPostClick);
  const seen = useSeenNotifications(auth?.name);

  // Update last viewed timestamp when page mounts
  useEffect(() => {
    if (auth?.name) {
      setLastViewedNotificationsTimestamp(auth.name);
    }
  }, [auth?.name]);

  useEffect(() => {
    if (!isPhoneWidth()) return;
    scrollPageToTop();
    const frame = window.requestAnimationFrame(scrollPageToTop);
    const later = window.setTimeout(scrollPageToTop, 250);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, []);

  const handleTabChange = (
    _event: React.MouseEvent<HTMLElement>,
    newTab: NotificationTab | null
  ) => {
    if (newTab !== null) {
      setActiveTab(newTab);
    }
  };

  const filteredNotifications = useMemo(() => {
    let filtered = notifications;

    if (activeTab !== 'all') {
      filtered = notifications.filter((notification) => {
        switch (activeTab) {
          case 'followers':
            return (
              notification.type === 'follower' ||
              notification.type === 'unfollow'
            );
          case 'mentions':
            return notification.type === 'mention';
          case 'replies':
            return notification.type === 'reply';
          case 'likes':
            return notification.type === 'like';
          default:
            return true;
        }
      });
    }

    return sortNotificationsNewestFirst(filtered);
  }, [notifications, activeTab]);

  useMarkNotificationsPreviewed(auth?.name, filteredNotifications);

  const getNotificationIcon = (type: Notification['type']) => {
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
  };

  const emptyMessage = (tab: NotificationTab) => {
    switch (tab) {
      case 'followers':
        return "When someone follows or unfollows you, you'll see it here.";
      case 'mentions':
        return "When someone mentions you in a post, you'll see it here.";
      case 'replies':
        return "When someone replies to your posts, you'll see it here.";
      case 'likes':
        return "When someone likes your posts, you'll see it here.";
      default:
        return "When someone follows you, unfollows you, mentions you, replies, or likes your posts, you'll see it here.";
    }
  };

  return (
    <PageContainer>
      <PageHeader>
        <HeaderTop>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <Typography variant="h6" fontWeight={700}>
            Notifications
          </Typography>
        </HeaderTop>
        <StyledToggleButtonGroup
          value={activeTab}
          exclusive
          onChange={handleTabChange}
        >
          <ToggleButton value="all">ALL</ToggleButton>
          <ToggleButton value="followers">
            <PersonAddIcon fontSize="small" />
            <Box
              component="span"
              sx={{ display: { xs: 'none', sm: 'inline' } }}
            >
              New Followers
            </Box>
            <Box
              component="span"
              sx={{ display: { xs: 'inline', sm: 'none' } }}
            >
              Followers
            </Box>
          </ToggleButton>
          <ToggleButton value="mentions">
            <AlternateEmailIcon fontSize="small" />
            Mentions
          </ToggleButton>
          <ToggleButton value="replies">
            <ReplyIcon fontSize="small" />
            Replies
          </ToggleButton>
          <ToggleButton value="likes">
            <FavoriteIcon fontSize="small" />
            Likes
          </ToggleButton>
        </StyledToggleButtonGroup>
      </PageHeader>

      {(activeTab === 'mentions' || activeTab === 'replies') && (
        <InfoBanner>
          <InfoOutlinedIcon
            sx={{
              color: 'primary.main',
              fontSize: '20px',
              flexShrink: 0,
            }}
          />
          <Typography
            variant="body2"
            sx={{
              fontSize: '13px',
              lineHeight: 1.5,
              color: 'text.secondary',
            }}
          >
            Only notifications from users you are following will appear here.
          </Typography>
        </InfoBanner>
      )}

      {isLoading && filteredNotifications.length === 0 ? (
        <EmptyState>
          <EmptyIcon>⏳</EmptyIcon>
          <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
            Loading notifications...
          </Typography>
        </EmptyState>
      ) : filteredNotifications.length === 0 ? (
        <EmptyState>
          <EmptyIcon>🔔</EmptyIcon>
          <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
            No notifications yet
          </Typography>
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{ lineHeight: 1.6 }}
          >
            {emptyMessage(activeTab)}
          </Typography>
        </EmptyState>
      ) : (
        <NotificationsList>
          {filteredNotifications.map((notification, index) => {
            const fresh = notificationIsFresh(notification, seen);
            return (
              <div key={notification.id}>
                <NotificationItem
                  $fresh={fresh}
                  data-seen={fresh ? 'false' : 'true'}
                  onClick={() => openNotification(notification)}
                >
                  <NotificationIcon type={notification.type} $fresh={fresh}>
                    {getNotificationIcon(notification.type)}
                  </NotificationIcon>
                  <NotificationContent>
                    <NotificationText $fresh={fresh}>
                      <NotificationMessageText notification={notification} />
                    </NotificationText>
                    <NotificationTime>
                      {formatNotificationTimestamp(notification.timestamp)}
                    </NotificationTime>
                  </NotificationContent>
                </NotificationItem>
                {index < filteredNotifications.length - 1 && <Divider />}
              </div>
            );
          })}
        </NotificationsList>
      )}
    </PageContainer>
  );
}
