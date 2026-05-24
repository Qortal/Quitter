import { styled } from '@mui/system';
import HomeIcon from '@mui/icons-material/Home';
import SearchIcon from '@mui/icons-material/Search';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsIcon from '@mui/icons-material/Notifications';
import BlockIcon from '@mui/icons-material/Block';
import GroupsIcon from '@mui/icons-material/Groups';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { Badge } from '@mui/material';
import { NameSwitcher } from './NameSwitcher';
import { WhatsHappening } from './WhatsHappening';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  notificationsAtom,
  hasUnreadNotificationsAtom,
  hubNotificationSupportedAtom,
  notificationPermissionAtom,
  declinedNotificationPermissionAtom,
} from '../state/global/notifications';
import { isPublicNodeAtom } from '../state/global/system';
import { useGlobal } from 'qapp-core';
import { useEffect } from 'react';
import {
  getLastViewedTimestamp,
  setLastViewedNotificationsTimestamp,
} from '../utils/notificationTimestamp';
import { DISABLE_SUBSCRIPTIONS } from '../constants/qdn';

const SidebarContainer = styled('div')(({ theme }) => ({
  width: '290px',
  padding: theme.spacing(2),
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  position: 'sticky',
  top: 0,
  height: '100vh',
  overflowY: 'auto',
  scrollBehavior: 'smooth',
  // Hide scrollbar on small screens for cleaner look
  [theme.breakpoints.down('md')]: {
    width: '68px',
    '&::-webkit-scrollbar': {
      width: '4px',
    },
  },
}));

const Spacer = styled('div')(({ theme }) => ({
  flex: 1,
  minHeight: theme.spacing(2),
}));

const NavButton = styled('button')<{ active?: boolean; disabled?: boolean }>(
  ({ theme, active, disabled }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(2),
    padding: theme.spacing(1.5, 2.5),
    borderRadius: '28px',
    border: 'none',
    backgroundColor: active
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)'
      : 'transparent',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontSize: '20px',
    fontWeight: active ? 700 : 400,
    color: active ? theme.palette.primary.main : theme.palette.text.primary,
    opacity: disabled ? 0.5 : 1,
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    position: 'relative',
    overflow: 'hidden',
    '&::before': {
      content: '""',
      position: 'absolute',
      left: 0,
      top: '50%',
      transform: 'translateY(-50%)',
      width: active ? '4px' : '0',
      height: '60%',
      backgroundColor: theme.palette.primary.main,
      borderRadius: '0 4px 4px 0',
      transition: 'width 0.3s ease',
    },
    '&:hover': disabled
      ? {}
      : {
          backgroundColor:
            theme.palette.mode === 'dark'
              ? 'rgba(29, 155, 240, 0.15)'
              : 'rgba(29, 155, 240, 0.1)',
          transform: 'translateX(4px)',
          '& svg': {
            transform: 'scale(1.1)',
          },
        },
    '& svg': {
      transition: 'transform 0.2s ease',
    },
    [theme.breakpoints.down('md')]: {
      width: '52px',
      height: '52px',
      justifyContent: 'center',
      padding: theme.spacing(1.5),
    },
  })
);

const NavLabel = styled('span')(({ theme }) => ({
  [theme.breakpoints.down('md')]: {
    display: 'none',
  },
}));

const TweetButton = styled('button')<{ disabled?: boolean }>(
  ({ theme, disabled }) => ({
    background: theme.palette.primary.main,
    color: '#fff',
    border: 'none',
    borderRadius: '28px',
    padding: theme.spacing(2),
    fontWeight: 700,
    fontSize: '17px',
    cursor: disabled ? 'not-allowed' : 'pointer',
    marginTop: theme.spacing(2),
    transition: 'all 0.2s ease',
    opacity: disabled ? 0.5 : 1,
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 1px 3px rgba(0, 0, 0, 0.3)'
        : '0 1px 3px rgba(0, 0, 0, 0.12)',
    '&:hover': disabled
      ? {}
      : {
          background: theme.palette.primary.dark,
          boxShadow:
            theme.palette.mode === 'dark'
              ? '0 2px 6px rgba(0, 0, 0, 0.4)'
              : '0 2px 6px rgba(0, 0, 0, 0.15)',
        },
    '&:active': disabled
      ? {}
      : {
          transform: 'scale(0.98)',
        },
    [theme.breakpoints.down('md')]: {
      width: '52px',
      height: '52px',
      borderRadius: '50%',
      padding: 0,
      fontSize: '24px',
    },
  })
);

const TweetButtonText = styled('span')(({ theme }) => ({
  [theme.breakpoints.down('md')]: {
    display: 'none',
  },
}));

const TweetButtonIcon = styled('span')(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.down('md')]: {
    display: 'block',
  },
}));

const EnableNotificationsCard = styled('button')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5, 2),
  borderRadius: '16px',
  border: `1px solid ${theme.palette.mode === 'dark' ? 'rgba(29, 155, 240, 0.35)' : 'rgba(29, 155, 240, 0.3)'}`,
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(29,155,240,0.08) 0%, rgba(29,155,240,0.03) 100%)'
      : 'linear-gradient(135deg, rgba(29,155,240,0.07) 0%, rgba(29,155,240,0.02) 100%)',
  cursor: 'pointer',
  textAlign: 'left',
  width: '100%',
  transition: 'all 0.25s ease',
  '&:hover': {
    borderColor: theme.palette.primary.main,
    background:
      theme.palette.mode === 'dark'
        ? 'linear-gradient(135deg, rgba(29,155,240,0.18) 0%, rgba(29,155,240,0.08) 100%)'
        : 'linear-gradient(135deg, rgba(29,155,240,0.14) 0%, rgba(29,155,240,0.06) 100%)',
    transform: 'translateY(-1px)',
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 4px 16px rgba(29,155,240,0.2)'
        : '0 4px 16px rgba(29,155,240,0.15)',
  },
  '&:active': {
    transform: 'scale(0.98)',
  },
  [theme.breakpoints.down('md')]: {
    width: '52px',
    height: '52px',
    justifyContent: 'center',
    padding: theme.spacing(1.5),
    borderRadius: '50%',
  },
}));

const EnableNotificationsIconWrap = styled('span')(() => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  '@keyframes bellRing': {
    '0%, 100%': { transform: 'rotate(0deg)' },
    '15%': { transform: 'rotate(15deg)' },
    '30%': { transform: 'rotate(-12deg)' },
    '45%': { transform: 'rotate(10deg)' },
    '60%': { transform: 'rotate(-8deg)' },
    '75%': { transform: 'rotate(5deg)' },
  },
  '& svg': {
    color: '#1d9bf0',
    fontSize: '22px',
    animation: 'bellRing 3s ease-in-out infinite',
  },
}));

const EnableNotificationsText = styled('span')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: '1px',
  [theme.breakpoints.down('md')]: {
    display: 'none',
  },
}));

const EnableNotificationsTitle = styled('span')(({ theme }) => ({
  fontSize: '14px',
  fontWeight: 600,
  color: theme.palette.primary.main,
  lineHeight: 1.3,
}));

const EnableNotificationsSubtitle = styled('span')(({ theme }) => ({
  fontSize: '11px',
  fontWeight: 400,
  color: theme.palette.text.secondary,
  lineHeight: 1.3,
}));

interface SidebarProps {
  onNavigate?: (page: string) => void;
  onTweet?: () => void;
  onSearch?: (query: string) => void;
  onTrendClick?: (trend: string) => void;
  onFollow?: (userId: string) => void;
  activePage?: string;
}

declare const qortalRequest: (params: any) => Promise<any>;

export function Sidebar({
  onNavigate = () => {},
  onTweet = () => {},
  activePage = 'home',
}: SidebarProps) {
  const { auth } = useGlobal();
  const notifications = useAtomValue(notificationsAtom);
  const [hasUnread, setHasUnread] = useAtom(hasUnreadNotificationsAtom);
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const hubSupported = useAtomValue(hubNotificationSupportedAtom);
  const notificationPermission = useAtomValue(notificationPermissionAtom);
  const setNotificationPermission = useSetAtom(notificationPermissionAtom);
  const [, setDeclinedMap] = useAtom(declinedNotificationPermissionAtom);

  const address = auth?.address;
  const showEnableNotifications =
    hubSupported && !notificationPermission && !!address;

  const handleEnableHubNotifications = async () => {
    if (!address) return;
    try {
      const result = await qortalRequest({ action: 'NOTIFICATION_PERMISSION' });
      if (result) {
        setNotificationPermission(true);
        setDeclinedMap((prev) => {
          const next = { ...prev };
          delete next[address];
          return next;
        });
      }
    } catch (error) {
      console.error('Notification permission declined or errored:', error);
    }
  };

  // Check for unread notifications
  useEffect(() => {
    if (!auth?.name || notifications.length === 0) {
      setHasUnread(false);
      return;
    }

    const lastViewed = getLastViewedTimestamp(auth.name);
    const now = Date.now();
    const fortyEightHoursAgo = now - 48 * 60 * 60 * 1000; // 48 hours in milliseconds

    // Find the latest notification timestamp
    const latestNotificationTimestamp = Math.max(
      ...notifications.map((n) => n.timestamp)
    );

    // Don't show indicator if latest notification is older than 48 hours
    if (latestNotificationTimestamp < fortyEightHoursAgo) {
      setHasUnread(false);
      return;
    }

    // Check if there's any notification newer than last viewed timestamp
    const hasNewNotifications = notifications.some(
      (notification) => notification.timestamp > lastViewed
    );

    setHasUnread(hasNewNotifications);
  }, [notifications, auth?.name, setHasUnread]);

  const handleNotificationsClick = () => {
    if (!auth?.name) return; // Don't navigate if no auth.name
    // Update last viewed timestamp when clicking notifications
    setLastViewedNotificationsTimestamp(auth.name);
    setHasUnread(false);
    onNavigate('notifications');
  };

  const handleProfileClick = () => {
    if (!auth?.name) return; // Don't navigate if no auth.name
    onNavigate('profile');
  };

  const handleTweetClick = () => {
    if (!auth?.name) return; // Don't open modal if no auth.name
    onTweet();
  };

  return (
    <SidebarContainer>
      <NavButton
        active={activePage === 'home'}
        onClick={() => onNavigate('home')}
      >
        <HomeIcon />
        <NavLabel>Home</NavLabel>
      </NavButton>
      <NavButton
        active={activePage === 'search'}
        onClick={() => onNavigate('search')}
      >
        <SearchIcon />
        <NavLabel>Search</NavLabel>
      </NavButton>
      <NavButton
        active={activePage === 'notifications'}
        onClick={handleNotificationsClick}
        disabled={!auth?.name}
      >
        <Badge
          color="primary"
          variant="dot"
          invisible={!hasUnread}
          sx={{
            '& .MuiBadge-dot': {
              backgroundColor: '#1d9bf0',
              boxShadow: '0 0 0 2px rgba(0, 0, 0, 0.1)',
            },
          }}
        >
          <NotificationsIcon
            sx={{
              color: hasUnread ? '#1d9bf0' : 'inherit',
              transition: 'color 0.2s ease',
            }}
          />
        </Badge>
        <NavLabel>Notifications</NavLabel>
      </NavButton>
      {/* <NavButton active={activePage === 'messages'} onClick={() => onNavigate('messages')}>
        <MailIcon />
        <NavLabel>Messages</NavLabel>
      </NavButton> */}
      {/* <NavButton active={activePage === 'bookmarks'} onClick={() => onNavigate('bookmarks')}>
        <BookmarkIcon />
        <NavLabel>Bookmarks</NavLabel>
      </NavButton> */}
      <NavButton
        active={activePage === 'profile'}
        onClick={handleProfileClick}
        disabled={!auth?.name}
      >
        <PersonIcon />
        <NavLabel>Profile</NavLabel>
      </NavButton>
      {!isPublicNode && (
        <NavButton
          active={activePage === 'blocked'}
          onClick={() => onNavigate('blocked')}
          disabled={!auth?.name}
        >
          <BlockIcon />
          <NavLabel>Blocked Users</NavLabel>
        </NavButton>
      )}
      {!DISABLE_SUBSCRIPTIONS && (
        <NavButton
          active={activePage === 'groups'}
          onClick={() => onNavigate('groups')}
          disabled={!auth?.name}
        >
          <GroupsIcon />
          <NavLabel>Subscriptions</NavLabel>
        </NavButton>
      )}
      {/* <NavButton onClick={() => onNavigate('more')}>
        <MoreHorizIcon />
        <NavLabel>More</NavLabel>
      </NavButton> */}

      <TweetButton onClick={handleTweetClick} disabled={!auth?.name}>
        <TweetButtonText>Post</TweetButtonText>
        <TweetButtonIcon>+</TweetButtonIcon>
      </TweetButton>

      {showEnableNotifications && (
        <EnableNotificationsCard onClick={handleEnableHubNotifications}>
          <EnableNotificationsIconWrap>
            <NotificationsActiveIcon />
          </EnableNotificationsIconWrap>
          <EnableNotificationsText>
            <EnableNotificationsTitle>
              Enable Hub notifications
            </EnableNotificationsTitle>
            <EnableNotificationsSubtitle>
              Get notified about mentions &amp; replies
            </EnableNotificationsSubtitle>
          </EnableNotificationsText>
        </EnableNotificationsCard>
      )}

      <Spacer />

      <NameSwitcher />
    </SidebarContainer>
  );
}

export function RightSidebar({
  onTrendClick = () => {},
}: {
  onTrendClick?: (trend: string) => void;
}) {
  return (
    <SidebarContainer>
      <WhatsHappening onTrendClick={onTrendClick} />

      {/* <WhoToFollowContainer>
        <WhoToFollowHeader>Who to follow</WhoToFollowHeader>
        {suggestedUsers.map((user) => (
          <FollowUserItem key={user.id}>
            <UserInfo>
              <UserAvatar>{user.name[0]}</UserAvatar>
              <UserDetails>
                <UserNameRow>
                  <Typography
                    variant="body1"
                    fontWeight={700}
                    sx={{ fontSize: '15px' }}
                  >
                    {user.name}
                  </Typography>
                  {user.verified && (
                    <VerifiedIcon sx={{ fontSize: '18px', color: '#1d9bf0' }} />
                  )}
                </UserNameRow>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ fontSize: '15px' }}
                >
                  @{user.username}
                </Typography>
              </UserDetails>
            </UserInfo>
            <FollowButton onClick={() => onFollow(user.id)}>
              Follow
            </FollowButton>
          </FollowUserItem>
        ))}
      </WhoToFollowContainer> */}
    </SidebarContainer>
  );
}
