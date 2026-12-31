import { styled } from '@mui/system';
import { alpha } from '@mui/material/styles';
import { accentWash, pinnedHeaderFill } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../styles/scrollAway';
import { HOVER_MEDIA, pressable, pressOnKey } from '../styles/pressable';
import {
  Typography,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Box,
  Button,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import ReplyIcon from '@mui/icons-material/Reply';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import FavoriteIcon from '@mui/icons-material/Favorite';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useLayoutEffect,
  useRef,
} from 'react';
import { useAtom, useAtomValue, useStore } from 'jotai';
import { SuperLikeNotificationQuote } from './superlikes/SuperLikeNotificationQuote';
import { CommentAboutLine } from './tqc1/CommentAboutLine';
import { SUPER_GOLD } from './superlikes/superLikeStyle';
import { useGlobal } from 'qapp-core';
import {
  visibleNotificationsAtom,
  isLoadingNotificationsAtom,
  notificationsErrorAtom,
} from '../state/global/notifications';
import { setLastViewedNotificationsTimestamp } from '../utils/notificationTimestamp';
import { isPhoneWidth } from '../utils/notificationBell';
import {
  pageScrollTop,
  scrollPageToTop,
  setPageScrollTop,
} from '../utils/pageScroll';
import { requestNotificationRefresh } from '../utils/homeFeedRefresh';
import { prefersReducedMotion } from '../utils/revMotion';
import { playTabEnter } from '../utils/tabEnter';
import { useTabSwipe } from '../hooks/useTabSwipe';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import type { Notification } from '../state/global/notifications';
import {
  formatNotificationTimestamp,
  sortNotificationsNewestFirst,
} from '../utils/notifications';
import { useOpenNotification } from '../hooks/useOpenNotification';
import {
  notificationIsFresh,
  useSeenNotifications,
} from '../hooks/useSeenNotifications';
import { MarkAllReadButton } from './MarkAllReadButton';
import { NotificationMessageText } from './NotificationMessageText';
import { RevPendingNotice } from './revs/RevPendingNotice';
import { PullToRefresh } from './PullToRefresh';
import { ScrollAwayHeader } from './ScrollAwayHeader';
import { useWarmNotificationPosts } from '../hooks/useWarmNotificationPosts';

const PageContainer = styled('div')({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: 'var(--torq-page-min-height)',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
});

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  ...pinnedHeaderFill(theme),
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
  // Title and filters take a lot of a phone screen, so they make way while
  // you read down the list.
  ...scrollAwayHeader(PHONE_LAYOUT_MEDIA),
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
  transition: 'background-color 160ms ease, transform 160ms ease',
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(29, 155, 240, 0.15)'
          : 'rgba(29, 155, 240, 0.1)',
      transform: 'scale(1.1)',
    },
  },
}));

const NotificationsList = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

// Sideways swipes move between the filters; the page still scrolls up and
// down. A short list still fills the screen, so it can be swiped.
const TabPanel = styled('div')({
  touchAction: 'pan-y pinch-zoom',
  '@media (max-width: 1000px)': {
    minHeight: 'calc(var(--torq-page-min-height) - 140px)',
  },
});

const NotificationItem = styled('div', {
  shouldForwardProp: (prop) => prop !== '$fresh',
})<{ $fresh?: boolean }>(({ theme, $fresh }) => ({
  display: 'flex',
  gap: theme.spacing(2),
  padding: theme.spacing(2.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  cursor: 'pointer',
  backgroundColor: $fresh ? accentWash(theme, 0.14) : 'transparent',
  boxShadow: $fresh ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
  ...pressable(theme, {
    hover: {
      backgroundColor: $fresh
        ? accentWash(theme, 0.22)
        : theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.04)'
          : 'rgba(0, 0, 0, 0.03)',
    },
    pressedTint: $fresh ? alpha(theme.palette.primary.main, 0.3) : undefined,
  }),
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
    'rev-mention': theme.palette.warning.main,
    reply: theme.palette.success.main,
    'rev-reply': theme.palette.success.main,
    like: '#f91880',
    superlike: SUPER_GOLD,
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
  // Six joined buttons do not fit a phone, so it scrolls a row of chips
  // that runs to the screen edges.
  [theme.breakpoints.down('sm')]: {
    width: 'auto',
    gap: theme.spacing(1),
    margin: theme.spacing(0, -1.5),
    padding: theme.spacing(0, 1.5),
    overscrollBehaviorX: 'contain',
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
      // Beats MUI's touch hover reset, which would fade the chosen chip.
      '&:hover': {
        backgroundColor: theme.palette.primary.main,
      },
      [HOVER_MEDIA]: {
        '&:hover': {
          backgroundColor: theme.palette.primary.dark,
        },
      },
    },
    [HOVER_MEDIA]: {
      '&:hover': {
        backgroundColor:
          theme.palette.mode === 'dark'
            ? 'rgba(29, 155, 240, 0.1)'
            : 'rgba(29, 155, 240, 0.08)',
      },
    },
    [theme.breakpoints.down('sm')]: {
      minHeight: 40,
      marginLeft: 0,
      padding: theme.spacing(0.75, 1.75),
      borderRadius: 999,
      fontSize: '13.5px',
      gap: '6px',
      '& .MuiSvgIcon-root': {
        fontSize: '17px',
      },
      '&.Mui-selected': {
        borderColor: theme.palette.primary.main,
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

type NotificationTab =
  | 'all'
  | 'followers'
  | 'unfollowed'
  | 'mentions'
  | 'replies'
  | 'likes';

/** In the order they appear, which is also the order a swipe moves through. */
const NOTIFICATION_TABS: readonly { tab: NotificationTab; label: string }[] = [
  { tab: 'all', label: 'All' },
  { tab: 'followers', label: 'Followers' },
  { tab: 'unfollowed', label: 'Unfollowed' },
  { tab: 'mentions', label: 'Mentions' },
  { tab: 'replies', label: 'Replies' },
  { tab: 'likes', label: 'Likes' },
];

export function NotificationsPage({
  onBack = () => {},
  onUserClick,
  onPostClick,
}: NotificationsPageProps) {
  const { auth } = useGlobal();
  const [notifications] = useAtom(visibleNotificationsAtom);
  const [isLoading] = useAtom(isLoadingNotificationsAtom);
  const loadError = useAtomValue(notificationsErrorAtom);
  useWarmNotificationPosts(notifications);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const openNotification = useOpenNotification(onUserClick, onPostClick);
  const seen = useSeenNotifications(auth?.name);
  const phone = usePhoneLayout();
  const store = useStore();
  const filterRef = useRef<HTMLDivElement>(null);

  // Update last viewed timestamp when page mounts
  useEffect(() => {
    if (auth?.name) {
      setLastViewedNotificationsTimestamp(auth.name);
    }
  }, [auth?.name]);

  useEffect(() => {
    if (!isPhoneWidth()) return;
    scrollPageToTop();
    const frame = window.requestAnimationFrame(() => scrollPageToTop());
    const later = window.setTimeout(scrollPageToTop, 250);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, []);

  // Keep the chosen chip in view, centred so its neighbours show the row
  // scrolls on.
  useEffect(() => {
    const row = filterRef.current;
    const chip = row?.querySelector<HTMLElement>('.Mui-selected');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    const rowBox = row.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    row.scrollBy({
      left: chipBox.left + chipBox.width / 2 - (rowBox.left + rowBox.width / 2),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [activeTab]);

  const pullRefresh = useCallback(() => {
    requestNotificationRefresh();
    // Loading is only flagged while the list is empty; the spinner waits
    // for that. A list already on screen updates in place.
    if (!store.get(isLoadingNotificationsAtom)) return;
    return new Promise<void>((resolve) => {
      const stop = store.sub(isLoadingNotificationsAtom, () => {
        if (store.get(isLoadingNotificationsAtom)) return;
        stop();
        resolve();
      });
    });
  }, [store]);

  const handleTabChange = (
    _event: React.MouseEvent<HTMLElement>,
    newTab: NotificationTab | null
  ) => {
    if (newTab !== null) {
      setActiveTab(newTab);
    }
  };

  // Swipe the list sideways for the filter beside this one.
  const tabIndex = NOTIFICATION_TABS.findIndex(
    (entry) => entry.tab === activeTab
  );
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const { settle } = useTabSwipe(panel, {
    canGo: (direction) => NOTIFICATION_TABS[tabIndex + direction] != null,
    onCommit: (direction) => {
      const next = NOTIFICATION_TABS[tabIndex + direction];
      if (next) setActiveTab(next.tab);
    },
    label: (direction) => NOTIFICATION_TABS[tabIndex + direction]?.label,
  });

  // Another filter starts at its newest notification, and comes in from
  // the side it was swiped or tapped from.
  const bodyRef = useRef<HTMLDivElement>(null);
  const shownTabRef = useRef(activeTab);
  useLayoutEffect(() => {
    settle();
    const from = NOTIFICATION_TABS.findIndex(
      (entry) => entry.tab === shownTabRef.current
    );
    if (shownTabRef.current === activeTab) return;
    shownTabRef.current = activeTab;
    if (pageScrollTop() > 0) setPageScrollTop(0);
    if (from >= 0) playTabEnter(bodyRef.current, tabIndex - from);
  }, [activeTab, settle, tabIndex]);

  const filteredNotifications = useMemo(() => {
    let filtered = notifications;

    if (activeTab !== 'all') {
      filtered = notifications.filter((notification) => {
        switch (activeTab) {
          case 'followers':
            return notification.type === 'follower';
          case 'unfollowed':
            return notification.type === 'unfollow';
          case 'mentions':
            return (
              notification.type === 'mention' ||
              notification.type === 'rev-mention'
            );
          case 'replies':
            return (
              notification.type === 'reply' || notification.type === 'rev-reply'
            );
          case 'likes':
            return (
              notification.type === 'like' || notification.type === 'superlike'
            );
          default:
            return true;
        }
      });
    }

    return sortNotificationsNewestFirst(filtered);
  }, [notifications, activeTab]);

  const getNotificationIcon = (type: Notification['type']) => {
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
  };

  const emptyMessage = (tab: NotificationTab) => {
    switch (tab) {
      case 'followers':
        return "When someone follows you, you'll see it here.";
      case 'unfollowed':
        return "When someone unfollows you, you'll see it here.";
      case 'mentions':
        return "When someone mentions you, your Q-App or your website, you'll see it here.";
      case 'replies':
        return "When someone replies to your posts or Revs, you'll see it here.";
      case 'likes':
        return "When someone likes or SuperLikes your posts, you'll see it here.";
      default:
        return "When someone follows you, unfollows you, mentions you, replies, or likes your posts, you'll see it here.";
    }
  };

  const header = (
    <ScrollAwayHeader header={PageHeader} data-testid="notifications-header">
      <HeaderTop>
        <BackButton onClick={onBack} size="small">
          <ArrowBackIcon />
        </BackButton>
        <Typography variant="h6" fontWeight={700}>
          Notifications
        </Typography>
        {notifications.length > 0 ? <MarkAllReadButton seen={seen} /> : null}
      </HeaderTop>
      <StyledToggleButtonGroup
        ref={filterRef}
        value={activeTab}
        exclusive
        onChange={handleTabChange}
      >
        <ToggleButton value="all">ALL</ToggleButton>
        <ToggleButton value="followers">
          <PersonAddIcon fontSize="small" />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            New Followers
          </Box>
          <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
            Followers
          </Box>
        </ToggleButton>
        <ToggleButton value="unfollowed">
          <PersonRemoveIcon fontSize="small" />
          Unfollowed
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
    </ScrollAwayHeader>
  );

  return (
    <PageContainer>
      <PullToRefresh
        enabled={phone}
        onRefresh={pullRefresh}
        header={header}
        label="Refreshing notifications"
      >
        <TabPanel ref={setPanel} data-testid="notifications-tab-panel">
          <div ref={bodyRef}>
            <RevPendingNotice />

            {/* A refresh that failed leaves the list as it was. */}
            {loadError && notifications.length > 0 ? (
              <InfoBanner role="status">
                <Typography
                  variant="body2"
                  sx={{ flex: 1, fontSize: '13px', color: 'text.secondary' }}
                >
                  Couldn&apos;t refresh notifications.
                </Typography>
                <Button size="small" onClick={requestNotificationRefresh}>
                  Retry
                </Button>
              </InfoBanner>
            ) : null}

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
                  {/* Every search leaves out names you've blocked. */}
                  {activeTab === 'mentions' ? 'Mentions' : 'Replies'} from
                  anyone show here, except from people you&apos;ve blocked.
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
            ) : loadError && notifications.length === 0 ? (
              <EmptyState role="alert">
                <EmptyIcon>⚠️</EmptyIcon>
                <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
                  Couldn&apos;t load notifications
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ lineHeight: 1.6 }}
                >
                  Torq couldn&apos;t reach your Qortal node. Check the
                  connection, then try again.
                </Typography>
                <Button
                  variant="contained"
                  onClick={requestNotificationRefresh}
                >
                  Retry
                </Button>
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
                {filteredNotifications.map((notification) => {
                  const fresh = notificationIsFresh(notification, seen);
                  const open = () => openNotification(notification);
                  return (
                    <NotificationItem
                      key={notification.id}
                      role="button"
                      tabIndex={0}
                      $fresh={fresh}
                      data-seen={fresh ? 'false' : 'true'}
                      onClick={open}
                      onKeyDown={pressOnKey(open)}
                    >
                      <NotificationIcon type={notification.type} $fresh={fresh}>
                        {getNotificationIcon(notification.type)}
                      </NotificationIcon>
                      <NotificationContent>
                        <NotificationText $fresh={fresh}>
                          <NotificationMessageText
                            notification={notification}
                          />
                        </NotificationText>
                        {notification.type === 'superlike' ? (
                          <SuperLikeNotificationQuote
                            notification={notification}
                          />
                        ) : null}
                        {notification.type === 'reply' ||
                        notification.type === 'mention' ? (
                          <CommentAboutLine notification={notification} />
                        ) : null}
                        <NotificationTime>
                          {formatNotificationTimestamp(notification.timestamp)}
                        </NotificationTime>
                      </NotificationContent>
                    </NotificationItem>
                  );
                })}
              </NotificationsList>
            )}
          </div>
        </TabPanel>
      </PullToRefresh>
    </PageContainer>
  );
}
