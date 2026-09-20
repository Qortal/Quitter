import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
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
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useState, useMemo, useEffect } from 'react';
import { useAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import {
  notificationsAtom,
  isLoadingNotificationsAtom,
} from '../state/global/notifications';
import { setLastViewedNotificationsTimestamp } from '../utils/notificationTimestamp';
import type { Notification } from '../state/global/notifications';
import {
  formatNotificationTimestamp,
  sortNotificationsNewestFirst,
} from '../utils/notifications';
import { useOpenNotification } from '../hooks/useOpenNotification';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: '100vh',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  background:
    headerFill(theme),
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

const NotificationItem = styled('div')<{ unread?: boolean }>(
  ({ theme, unread }) => ({
    display: 'flex',
    gap: theme.spacing(2),
    padding: theme.spacing(2.5),
    borderBottom: `1px solid ${theme.palette.divider}`,
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    backgroundColor: unread
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.05)'
        : 'rgba(29, 155, 240, 0.03)'
      : 'transparent',
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.05)'
          : 'rgba(0, 0, 0, 0.02)',
    },
  })
);

const NotificationIcon = styled('div')<{
  type: 'follower' | 'mention' | 'reply';
}>(({ theme, type }) => {
  const colors = {
    follower: theme.palette.primary.main,
    mention: theme.palette.warning.main,
    reply: theme.palette.success.main,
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
  };
});

const NotificationContent = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
});

const NotificationText = styled(Typography)(({ theme }) => ({
  fontSize: '15px',
  lineHeight: 1.5,
  color: theme.palette.text.primary,
  '& strong': {
    fontWeight: 700,
    color: theme.palette.text.primary,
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
  // Mobile adjustments - make scrollable
  [theme.breakpoints.down('sm')]: {
    overflowX: 'auto',
    overflowY: 'hidden',
    scrollbarWidth: 'none', // Firefox
    '&::-webkit-scrollbar': {
      display: 'none', // Chrome, Safari, Edge
    },
    '-ms-overflow-style': 'none', // IE and Edge
    flexWrap: 'nowrap',
  },
  '& .MuiToggleButton-root': {
    border: `1px solid ${theme.palette.divider}`,
    color: theme.palette.text.secondary,
    padding: theme.spacing(1, 2),
    textTransform: 'none',
    fontWeight: 500,
    gap: theme.spacing(1),
    flex: '1 1 0',
    minWidth: 0,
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
      flex: '0 0 auto !important',
      minWidth: 'fit-content',
      padding: theme.spacing(1, 1.5),
      fontSize: '0.813rem',
      gap: theme.spacing(0.5),
      '& .MuiSvgIcon-root': {
        fontSize: '1.1rem',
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

type NotificationTab = 'all' | 'followers' | 'mentions' | 'replies';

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

  // Update last viewed timestamp when page mounts
  useEffect(() => {
    if (auth?.name) {
      setLastViewedNotificationsTimestamp(auth.name);
    }
  }, [auth?.name]);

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
            return notification.type === 'follower';
          case 'mentions':
            return notification.type === 'mention';
          case 'replies':
            return notification.type === 'reply';
          default:
            return true;
        }
      });
    }

    return sortNotificationsNewestFirst(filtered);
  }, [notifications, activeTab]);

  const getNotificationIcon = (type: 'follower' | 'mention' | 'reply') => {
    switch (type) {
      case 'follower':
        return <PersonAddIcon />;
      case 'mention':
        return <AlternateEmailIcon />;
      case 'reply':
        return <ReplyIcon />;
    }
  };

  const formatNotificationMessage = (notification: Notification) => {
    const { type, userName, message } = notification;
    return (
      <>
        <strong>@{userName}</strong> {message}
      </>
    );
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
            New Followers
          </ToggleButton>
          <ToggleButton value="mentions">
            <AlternateEmailIcon fontSize="small" />
            Mentions
          </ToggleButton>
          <ToggleButton value="replies">
            <ReplyIcon fontSize="small" />
            Replies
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
            {activeTab === 'all'
              ? "When someone follows you, mentions you, or replies to your posts, you'll see it here."
              : activeTab === 'followers'
                ? "When someone follows you, you'll see it here."
                : activeTab === 'mentions'
                  ? "When someone you follow mentions you in a post, you'll see it here."
                  : "When someone you follow replies to your posts, you'll see it here."}
          </Typography>
        </EmptyState>
      ) : (
        <NotificationsList>
          {filteredNotifications.map((notification, index) => (
            <div key={notification.id}>
              <NotificationItem
                unread={notification.unread}
                onClick={() => openNotification(notification)}
              >
                <NotificationIcon type={notification.type}>
                  {getNotificationIcon(notification.type)}
                </NotificationIcon>
                <NotificationContent>
                  <NotificationText>
                    {formatNotificationMessage(notification)}
                  </NotificationText>
                  <NotificationTime>
                    {formatNotificationTimestamp(notification.timestamp)}
                  </NotificationTime>
                </NotificationContent>
              </NotificationItem>
              {index < filteredNotifications.length - 1 && <Divider />}
            </div>
          ))}
        </NotificationsList>
      )}
    </PageContainer>
  );
}
