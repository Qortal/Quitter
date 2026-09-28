import { styled } from '@mui/system';
import { appGlow, appSurface, headerFill } from '../styles/theme/theme';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useSidePanelContentShift } from '../hooks/useSidePanelsOnScroll';
import { requestHomeRefresh, scrollFeedToTop } from '../utils/homeFeedRefresh';
import { installHiddenPublisherListFilter } from '../utils/hiddenFeed';
import {
  pageScrollTop,
  rememberFeedScroll,
  scrollPageToTop,
  subscribePageScroll,
} from '../utils/pageScroll';
import { ensureQortalRequestWrapped } from '../utils/qdnMemoryCache';
import {
  isPhoneWidth,
  phoneNotificationBellAction,
} from '../utils/notificationBell';
import {
  useNavigate,
  useParams,
  useLocation,
  type NavigateFunction,
  type NavigateOptions,
  type To,
} from 'react-router-dom';
import { alpha } from '@mui/material/styles';
import { Fab, Zoom } from '@mui/material';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import { Feed } from './Feed';
import { RenderBoundary } from './RenderBoundary';
import { BookmarksPage } from './BookmarksPage';
import { useBookmarksList } from '../hooks/useBookmarks';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { PostPage } from './PostPage';
import { UserFeed } from './UserFeed';
import { SearchPage } from './SearchPage';
import { NotificationsPage } from './NotificationsPage';
import { BlockedUsersPage } from './BlockedUsersPage';
import { SettingsPage } from './SettingsPage';
import { GroupsPage } from './GroupsPage';
import { Sidebar, RightSidebar } from './Sidebar';
import { BackgroundVideoHost, BackgroundVideoStack } from './BackgroundVideos';
import { MobileNavigation } from './MobileNavigation';
import { PostContent } from './NewPostInput';
import {
  useGlobal,
  showError,
  showSuccess,
  showLoading,
  dismissToast,
  usePublish,
} from 'qapp-core';
import { copyToClipboard } from '../utils/clipboard';
import { NotificationSnackbar } from './NotificationSnackbar';
import { NewPostModal } from './NewPostModal';
import {
  fetchPost,
  fetchedPostToPostData,
  publishPost,
  publishReply,
  publishRepost,
  deletePost,
  updatePost,
  likePost,
  unlikePost,
  followUser,
  unfollowUser,
} from '../utils/postQdn';
import { PostData } from './Post';
import {
  createLibraryGifAttachment,
  type PostLibraryGif,
} from '../utils/libraryGifs';
import {
  createLinkedAttachmentMedia,
  type PostAttachment,
} from '../utils/qdnAttachments';
import type { PostPoll } from '../utils/polls';
import {
  findTorqPostLinks,
  findVideoSourceUrl,
  shouldPublishAsRepost,
  stripQuitterCompatLinks,
  stripQuitterCompatRichText,
} from '../utils/quitterCompat';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { buildSharedPostLink } from '../utils/hubLocation';
import { isManageOwnedSubscriptionsSearch } from '../utils/manageOwnedSubscriptions';
import { useFollowsList } from '../hooks/useFollowsList';
import { useNotifications } from '../hooks/useNotifications';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useGroupOwnerNames } from '../hooks/useGroupOwnerNames';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { followedUsersAtom } from '../state/global/follows';
import { backgroundVideosAtom } from '../state/global/backgroundVideos';
import {
  rightPanelNotificationsEnabledAtom,
  shouldHideRightPanel,
  sidePanelsHideOnScrollAtom,
  subscriptionsEnabledAtom,
  trendingEnabledAtom,
} from '../state/global/settings';
import { pinnedPostsByUserAtom } from '../state/global/pins';
import {
  bumpLikeBurst,
  commitLikeAfterAccept,
  likeBurstAtom,
  optimisticLikesAtom,
  setOptimisticLike,
} from '../state/global/likes';
import {
  optimisticRepostsAtom,
  setOptimisticRepost,
} from '../state/global/reposts';
import {
  forgetRemoved,
  rememberRemoved,
  removedResourcesAtom,
} from '../state/global/removedContent';
import { pinPost, unpinPost } from '../utils/pinQdn';
import { usePinnedPostRef } from '../hooks/usePinnedPost';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  removeOptimisticReply,
  optimisticRepliesAtom,
} from '../state/global/optimisticReplies';
import {
  clearOptimisticEdit,
  editableContentFromShown,
  optimisticEditFromContent,
  optimisticEditKey,
  optimisticEditsAtom,
  saveOptimisticEdit,
} from '../utils/optimisticEdit';
import { ConfirmDialog } from './ConfirmDialog';
import {
  handleFollowUser,
  handleUnfollowUser,
} from '../utils/followingHelpers';

import { updateFollowingPostsNotification } from '../hooks/useMentionNotificationRegistration';

// Declare qortalRequest as a global function (provided by Qortal runtime)

/**
 * Convert PostImage objects to MediaAttachment format for editing
 */
function postImageToMediaAttachment(
  image: { src: string },
  index: number
): {
  type: 'image';
  file: File;
  preview: string;
} {
  const src = image.src?.trim() || '';
  const base64 = src.startsWith('data:')
    ? src.slice(src.indexOf(',') + 1)
    : src;
  // Create data URL from base64
  const dataUrl = src.startsWith('data:')
    ? src
    : `data:image/jpeg;base64,${base64}`;

  // Convert base64 to blob
  const byteString = atob(base64);
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([ab], { type: 'image/jpeg' });

  // Convert blob to file
  const file = new File([blob], `image-${index}.jpg`, { type: 'image/jpeg' });

  return {
    type: 'image',
    file,
    preview: dataUrl,
  };
}

/**
 * Convert PostVideo references to MediaAttachment format for editing
 * Note: For existing videos, we create a placeholder MediaAttachment
 * since we don't have the actual video file
 */
function postVideoToMediaAttachment(
  video: {
    identifier: string;
    name: string;
    service: string;
  },
  sourceUrl?: string
): {
  type: 'video';
  file: File;
  preview: string;
  sourceUrl?: string;
  existingVideo: {
    identifier: string;
    name: string;
    service: string;
  };
} {
  // Create a placeholder file since we don't have the actual video file
  const placeholderBlob = new Blob([''], { type: 'video/mp4' });
  const placeholderFile = new File([placeholderBlob], 'existing-video.mp4', {
    type: 'video/mp4',
  });

  return {
    type: 'video',
    file: placeholderFile,
    preview: '', // Will be loaded from metadata
    existingVideo: video,
    sourceUrl,
  };
}

const AppContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  minHeight: 'var(--torq-app-height)',
  background: appSurface(theme),
  color: theme.palette.text.primary,
  position: 'relative',
  '&::before': {
    content: '""',
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: appGlow(theme),
    pointerEvents: 'none',
    zIndex: 0,
  },
  '@media (pointer: coarse)': {
    '&::before': {
      display: 'none',
    },
  },
  // Only prevent horizontal scroll on mobile
  '@media (max-width: 1000px)': {
    maxWidth: '100vw',
    overflowX: 'hidden',
    // Hide scrollbar on mobile
    '&::-webkit-scrollbar': {
      display: 'none',
    },
    scrollbarWidth: 'none', // Firefox
    msOverflowStyle: 'none', // IE and Edge
  },
}));

const MainContent = styled('div', {
  shouldForwardProp: (prop) => prop !== '$wideFeed',
})<{ $wideFeed?: boolean }>(({ theme, $wideFeed }) => ({
  display: 'flex',
  justifyContent: $wideFeed ? 'center' : 'space-between',
  flex: 1,
  maxWidth: $wideFeed ? '1100px' : '1280px',
  margin: '0 auto',
  width: '100%',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  zIndex: 1,
  '--torq-center-max': $wideFeed ? '780px' : '650px',
  borderLeft: `1px solid ${theme.palette.divider}`,
  borderRight: `1px solid ${theme.palette.divider}`,
  backgroundColor: headerFill(theme, 'chromeFaint'),
  backdropFilter: 'blur(10px)',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 0 40px rgba(0, 0, 0, 0.3)'
      : '0 0 40px rgba(0, 0, 0, 0.06)',
  // Remove side borders on mobile for full-width look
  '@media (max-width: 1000px)': {
    borderLeft: 'none',
    borderRight: 'none',
    maxWidth: '100vw',
    overflowX: 'hidden',
    // Hide scrollbar on mobile
    '&::-webkit-scrollbar': {
      display: 'none',
    },
    scrollbarWidth: 'none', // Firefox
    msOverflowStyle: 'none', // IE and Edge
  },
}));

const sideFrame = {
  position: 'sticky' as const,
  top: 0,
  alignSelf: 'flex-start' as const,
  flexShrink: 0,
  width: 290,
  minWidth: 290,
  height: 'var(--torq-app-height)',
  minHeight: 'var(--torq-app-height)',
  zIndex: 3,
};

const LeftSection = styled('div')(({ theme }) => ({
  ...sideFrame,
  overflow: 'visible',
  backgroundColor: headerFill(theme, 'chromeMuted'),
  backdropFilter: 'blur(10px)',
  borderRight: `1px solid ${theme.palette.divider}`,
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const PanelAnchor = styled('div', {
  shouldForwardProp: (prop) => prop !== '$edge',
})<{ $edge: 'left' | 'right' }>(({ $edge }) => ({
  position: 'absolute',
  top: 0,
  bottom: 0,
  width: 290,
  [$edge]: 0,
}));

const CenterSection = styled('div')(({ theme }) => ({
  flex: 1,
  minWidth: 0,
  maxWidth: 'var(--torq-center-max, 650px)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
  // Add bottom padding on mobile to account for bottom navigation
  '@media (max-width: 1000px)': {
    // Centered pages shrink to their content. One post that cannot shrink,
    // like a wide image, then widened the whole page past both screen edges.
    alignItems: 'stretch',
    '& > *': {
      minWidth: 0,
      maxWidth: '100%',
    },
    paddingBottom: 'calc(70px + var(--torq-safe-bottom))',
    overflowX: 'hidden', // Prevent horizontal scroll only on mobile
    // Hide scrollbar on mobile
    '&::-webkit-scrollbar': {
      display: 'none',
    },
    scrollbarWidth: 'none', // Firefox
    msOverflowStyle: 'none', // IE and Edge
  },
}));

const PinnedVideos = styled('div')(({ theme }) => ({
  position: 'relative',
  zIndex: 4,
  padding: theme.spacing(2, 2, 0),
  backgroundColor: headerFill(theme, 'chromeMuted'),
}));

const RightSection = styled('div')(({ theme }) => ({
  ...sideFrame,
  overflow: 'visible',
  backgroundColor: headerFill(theme, 'chromeMuted'),
  backdropFilter: 'blur(10px)',
  borderLeft: `1px solid ${theme.palette.divider}`,
  '@media (max-width: 1300px)': {
    display: 'none',
  },
}));

const ScrollToTopButton = styled(Fab)<{ visible?: boolean }>(
  ({ theme, visible = true }) => ({
    position: 'fixed',
    bottom: theme.spacing(3),
    right: theme.spacing(3),
    zIndex: 1000,
    backgroundColor: theme.palette.primary.main,
    color: theme.palette.primary.contrastText,
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
    transition: 'all 0.3s ease',
    width: '56px',
    height: '56px',
    '&:hover': {
      backgroundColor: theme.palette.primary.dark,
      transform: 'translateY(-4px)',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.25)',
    },
    '&:active': {
      transform: 'translateY(-2px)',
    },
    // Adjust position and hide/show on mobile like the FAB
    '@media (max-width: 1000px)': {
      bottom: 'calc(150px + var(--torq-safe-bottom))',
      right: theme.spacing(2),
      backgroundColor: alpha(theme.palette.primary.main, 0.55),
      boxShadow: `0 2px 10px ${alpha(theme.palette.primary.main, 0.22)}`,
      transform: visible
        ? 'translateY(0)'
        : 'translateY(calc(100% + 166px + var(--torq-safe-bottom)))',
      opacity: 1,
      pointerEvents: visible ? 'auto' : 'none',
      transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
      '&:hover': {
        backgroundColor: alpha(theme.palette.primary.main, 0.78),
        transform: visible
          ? 'translateY(-2px)'
          : 'translateY(calc(100% + 166px + var(--torq-safe-bottom)))',
        boxShadow: `0 4px 14px ${alpha(theme.palette.primary.main, 0.28)}`,
      },
      '&:active': {
        backgroundColor: alpha(theme.palette.primary.main, 0.9),
        transform: visible
          ? 'translateY(1px)'
          : 'translateY(calc(100% + 166px + var(--torq-safe-bottom)))',
      },
    },
  })
);

interface SocialAppProps {
  userName?: string;
  userAvatar?: string;
}

export function SocialApp({ userName = 'User', userAvatar }: SocialAppProps) {
  const { auth, identifierOperations, lists } = useGlobal();
  installHiddenPublisherListFilter(lists);
  ensureQortalRequestWrapped();
  const { publishMultipleResources } = usePublish();
  // useNavigate() changes on every route change (each path is its own route).
  // The handlers below go to every feed card, so a changing navigate would
  // re-render the whole hidden feed each time a post or profile opens.
  const routerNavigate = useNavigate();
  const routerNavigateRef = useRef(routerNavigate);
  routerNavigateRef.current = routerNavigate;
  const navigate = useCallback(
    ((to: To | number, options?: NavigateOptions) =>
      typeof to === 'number'
        ? routerNavigateRef.current(to)
        : routerNavigateRef.current(to, options)) as NavigateFunction,
    []
  );
  const location = useLocation();
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const params = useParams<{
    name?: string;
    postId?: string;
    replyId?: string;
    userName?: string;
  }>();
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const publishingRef = useRef(false);
  const [editingPost, setEditingPost] = useState<{
    id: string;
    post: PostData;
    decryptedContent?: {
      text: string;
      richText?: string;
      richTextAfter?: string;
      images?: any[];
      videos?: any[];
      gifs?: PostLibraryGif[];
      attachments?: PostAttachment[];
      poll?: PostPoll;
      plainLinks?: string[];
    };
  } | null>(null);
  const [replyingToPost, setReplyingToPost] = useState<{
    id: string;
    name: string;
    groupId?: number;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [mobileNavVisible, setMobileNavVisible] = useState(true);
  const phoneLayout = usePhoneLayout();
  const [isInputFocused, setIsInputFocused] = useState(false);
  const lastScrollY = useRef(0);
  const scrollTicking = useRef(false);

  // Track navigation history to determine if we came from another post
  const previousPathRef = useRef<string>('');

  // Fetch the authenticated user's follows when their name becomes available
  // This hook stores the data in Jotai atoms for app-wide access
  const {
    followedUsers,
    isLoading: isLoadingFollows,
    error: followsError,
    refetch: refetchFollows,
  } = useFollowsList();

  // Fetch notifications when user's name becomes available
  // This hook stores the data in Jotai atoms and polls every 80 seconds
  useNotifications();
  useBookmarksList();

  // Fetch group owner primary names when address becomes available
  // This hook fetches groups the user is a member of and stores owner primary names in Jotai
  useGroupOwnerNames();

  // Fetch blocked names when user authenticates
  const { refetch: refetchBlockedNames, hasFetched: hasBlockedNamesFetched } =
    useBlockedNames();

  // Auto-fetch blocked names when user authenticates
  useEffect(() => {
    if (
      !subscriptionsEnabled &&
      location.pathname === '/groups' &&
      !isManageOwnedSubscriptionsSearch(location.search)
    ) {
      navigate('/', { replace: true });
    }
  }, [location.pathname, location.search, navigate, subscriptionsEnabled]);

  // Once per signed-in name. A refused or failed request must not repeat on
  // every render.
  const blockedNamesRequestedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!auth?.name || hasBlockedNamesFetched) return;
    if (blockedNamesRequestedFor.current === auth.name) return;
    blockedNamesRequestedFor.current = auth.name;
    void refetchBlockedNames();
  }, [auth?.name, hasBlockedNamesFetched, refetchBlockedNames]);

  const setFollowedUsers = useSetAtom(followedUsersAtom);
  const setOptimisticReplies = useSetAtom(optimisticRepliesAtom);
  const setOptimisticEdits = useSetAtom(optimisticEditsAtom);
  const optimisticEdits = useAtomValue(optimisticEditsAtom);
  const [pinnedByUser, setPinnedByUser] = useAtom(pinnedPostsByUserAtom);
  usePinnedPostRef(auth?.name);
  const pinnedPostIds = useMemo(() => {
    const mine = auth?.name ? pinnedByUser[auth.name]?.pin : null;
    return mine ? new Set([mine.postIdentifier]) : new Set<string>();
  }, [auth?.name, pinnedByUser]);

  // Log follows data for debugging
  useEffect(() => {
    if (followsError) {
      console.error('Error loading follows:', followsError);
    }
  }, [followedUsers, followsError]);

  // Clear follows list when user logs out or switches names
  const previousNameRef = useRef<string | undefined>(auth?.name);
  useEffect(() => {
    if (previousNameRef.current && previousNameRef.current !== auth?.name) {
      setFollowedUsers([]);
    }
    previousNameRef.current = auth?.name;
  }, [auth?.name, setFollowedUsers]);

  useEffect(() => {
    // Update previous path when location changes
    return () => {
      previousPathRef.current = location.pathname;
    };
  }, [location.pathname]);

  // Hide the phone bar while the feed moves down, including when Hub
  // scrolls the iframe body instead of the window.
  useEffect(() => {
    let scrollTimeout = 0;
    let chromeHidden = false;
    lastScrollY.current = pageScrollTop();

    const updateScrollState = () => {
      const currentScrollY = pageScrollTop();
      const scrollDiff = currentScrollY - lastScrollY.current;
      const narrow = window.innerWidth <= 1000;

      setShowScrollTop(currentScrollY > 400);

      if (narrow) {
        if (currentScrollY <= 100) {
          chromeHidden = false;
          setMobileNavVisible(true);
        } else if (scrollDiff > 5) {
          chromeHidden = true;
          setMobileNavVisible(false);
        } else if (scrollDiff < -5) {
          chromeHidden = false;
          setMobileNavVisible(true);
        }
        lastScrollY.current = currentScrollY;
      } else if (chromeHidden) {
        chromeHidden = false;
        setMobileNavVisible(true);
        lastScrollY.current = currentScrollY;
      }

      scrollTicking.current = false;
    };

    const handleScroll = () => {
      if (!scrollTicking.current) {
        window.requestAnimationFrame(updateScrollState);
        scrollTicking.current = true;
      }

      clearTimeout(scrollTimeout);
      scrollTimeout = window.setTimeout(() => {
        if (pageScrollTop() < 100 && window.innerWidth <= 1000) {
          chromeHidden = false;
          setMobileNavVisible(true);
        }
      }, 150);
    };

    const stop = subscribePageScroll(handleScroll);
    return () => {
      stop();
      clearTimeout(scrollTimeout);
    };
  }, []);

  const handleScrollToTop = useCallback(() => {
    scrollPageToTop('smooth');
  }, []);

  // Determine which page we're on
  const isPostPage = !!params.postId && !!params.name;
  const isUserPage = !!params.userName && !params.postId;
  const isSearchPage = location.pathname.startsWith('/search');
  const isNotificationsPage = location.pathname === '/notifications';
  const isBlockedUsersPage = location.pathname === '/blocked';
  const isSettingsPage = location.pathname === '/settings';
  const isBookmarksPage = location.pathname === '/bookmarks';
  const manageOwnedSubscriptions = isManageOwnedSubscriptionsSearch(
    location.search
  );
  const isGroupsPage =
    location.pathname === '/groups' &&
    (subscriptionsEnabled || manageOwnedSubscriptions);
  const isOwnProfile = isUserPage && params.userName === auth?.name;
  const trendingEnabled = useAtomValue(trendingEnabledAtom);
  const rightPanelNotificationsEnabled = useAtomValue(
    rightPanelNotificationsEnabledAtom
  );
  const parkedVideos = useAtomValue(backgroundVideosAtom);
  const pinnedVideosRef = useRef<HTMLDivElement>(null);
  const [pinnedVideoHeight, setPinnedVideoHeight] = useState(0);
  useEffect(() => {
    const node = pinnedVideosRef.current;
    if (!node) {
      setPinnedVideoHeight(0);
      return;
    }
    const measure = () => setPinnedVideoHeight(node.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [parkedVideos.length]);
  const hideRightPanel =
    shouldHideRightPanel(trendingEnabled, rightPanelNotificationsEnabled) &&
    parkedVideos.length === 0;
  const hideSidePanelsOnScroll = useAtomValue(sidePanelsHideOnScrollAtom);
  const leftPanelRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  useSidePanelContentShift(
    hideSidePanelsOnScroll && !isPostPage,
    leftPanelRef,
    rightPanelRef
  );
  const isFeedPage =
    !isPostPage &&
    !isUserPage &&
    !isSearchPage &&
    !isNotificationsPage &&
    !isBlockedUsersPage &&
    !isSettingsPage &&
    !isBookmarksPage &&
    !isGroupsPage;

  // Empty handler functions for now
  const handleNavigate = (page: string) => {
    // Opening the section already on screen replaces it, so Back does not
    // step through the same page again.
    const go = (path: string) => {
      const here = location.pathname;
      const same =
        here === path ||
        (path.startsWith('/search/') && here.startsWith('/search/')) ||
        (path.startsWith('/user/') && here.startsWith(`${path}/`));
      navigate(path, same ? { replace: true } : undefined);
    };
    if (page === 'home') {
      requestHomeRefresh();
      if (location.pathname !== '/') {
        navigate('/');
      }
      scrollFeedToTop();
      window.requestAnimationFrame(scrollFeedToTop);
      window.setTimeout(scrollFeedToTop, 250);
    } else if (page === 'profile') {
      // Navigate to current user's profile
      if (auth?.name) {
        go(`/user/${auth.name}`);
      }
    } else if (page === 'search') {
      go('/search/creators');
    } else if (page === 'notifications') {
      const phone = isPhoneWidth();
      if (
        phone &&
        phoneNotificationBellAction(isNotificationsPage) === 'close'
      ) {
        if (
          previousPathRef.current &&
          previousPathRef.current !== location.pathname
        ) {
          navigate(-1);
        } else {
          navigate('/');
        }
        return;
      }
      go('/notifications');
      if (phone) {
        scrollPageToTop();
        window.requestAnimationFrame(scrollPageToTop);
        window.setTimeout(scrollPageToTop, 250);
      }
    } else if (page === 'bookmarks') {
      go('/bookmarks');
    } else if (page === 'settings') {
      go('/settings');
    } else if (page === 'blocked') {
      go('/blocked');
    } else if (subscriptionsEnabled && page === 'groups') {
      go('/groups');
    }
  };

  const handleBackToHome = useCallback(() => {
    // Check if the previous path was a post page, user page, search page, or any user tab page
    const postPagePattern = /^\/post\/[^/]+\/[^/]+$/;
    const userPagePattern = /^\/user\/[^/]+$/;
    const userRepliesPattern = /^\/user\/[^/]+\/replies$/;
    const userLikesPattern = /^\/user\/[^/]+\/likes$/;
    const userFollowersPattern = /^\/user\/[^/]+\/followers$/;
    const userFollowingPattern = /^\/user\/[^/]+\/following$/;
    const searchPagePattern = /^\/search\/(creators|users|hashtags)/;
    const notificationsPagePattern = /^\/notifications$/;
    const bookmarksPagePattern = /^\/bookmarks$/;
    const settingsPagePattern = /^\/settings$/;
    const blockedPagePattern = /^\/blocked$/;
    const addGroupPagePattern = /^\/add-group$/;
    const canGoBack =
      previousPathRef.current &&
      (postPagePattern.test(previousPathRef.current) ||
        userPagePattern.test(previousPathRef.current) ||
        userRepliesPattern.test(previousPathRef.current) ||
        userLikesPattern.test(previousPathRef.current) ||
        userFollowersPattern.test(previousPathRef.current) ||
        userFollowingPattern.test(previousPathRef.current) ||
        searchPagePattern.test(previousPathRef.current) ||
        notificationsPagePattern.test(previousPathRef.current) ||
        bookmarksPagePattern.test(previousPathRef.current) ||
        settingsPagePattern.test(previousPathRef.current) ||
        blockedPagePattern.test(previousPathRef.current) ||
        addGroupPagePattern.test(previousPathRef.current));

    if (canGoBack) {
      // Go back in history if we came from another post, user page (any tab), or search page
      navigate(-1);
    } else {
      // Otherwise, go to home
      navigate('/');
    }
  }, [navigate]);

  const handleTweet = () => {
    flushSync(() => {
      setIsPostModalOpen(true);
    });
    document
      .querySelector<HTMLElement>('[data-testid="new-post-composer"]')
      ?.focus();
  };

  const handleNewPost = async (content: PostContent) => {
    if (publishingRef.current || isPublishing) return;
    publishingRef.current = true;

    let loadId: string | undefined;

    try {
      if (!auth?.name) {
        showError('A Qortal name is required to publish');
        throw new Error('A Qortal name is required to publish');
      }

      const quotedPost =
        content.quotedPost ||
        findTorqPostLinks(content.text).find(
          (link) => !isPlainQortalLink(link.url, content.plainLinks)
        ) ||
        null;

      // Check if we're replying to a post
      if (replyingToPost) {
        // Handle reply
        if (
          !content.text.trim() &&
          content.media.length === 0 &&
          !content.poll &&
          !quotedPost
        ) {
          showError('Reply must contain text, media, or a poll');
          throw new Error('Reply must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Publishing your reply...');

        const optimistic = createOptimisticReply({
          parentId: replyingToPost.id,
          parentName: replyingToPost.name,
          userName: auth.name,
          text: content.text,
          richText: content.richText,
          richTextAfter: content.richTextAfter,
          plainLinks: content.plainLinks,
          media: content.media,
          poll: content.poll,
        });
        setOptimisticReplies((list) => addOptimisticReply(list, optimistic));
        setIsPostModalOpen(false);
        setReplyingToPost(null);

        try {
          const identifier = await publishReply({
            text: content.text,
            richText: content.richText,
            richTextAfter: content.richTextAfter,
            media: content.media,
            identifierOperations,
            addNewResources: lists.addNewResources,
            userName: auth.name,
            replyToPostIdentifier: optimistic.parentId,
            replyToPostName: replyingToPost.name,
            publishMultipleResources,
            groupId: replyingToPost.groupId, // Pass groupId for encrypted replies
            poll: content.poll || undefined,
            plainLinks: content.plainLinks,
          });
          setOptimisticReplies((list) =>
            confirmOptimisticReply(list, optimistic.id, identifier)
          );
        } catch (error) {
          setOptimisticReplies((list) =>
            removeOptimisticReply(list, optimistic.id)
          );
          throw error;
        }

        showSuccess('Reply published successfully!');
      } else if (editingPost) {
        // Handle edit
        if (
          !content.text.trim() &&
          content.media.length === 0 &&
          !content.poll
        ) {
          showError('Post must contain text, media, or a poll');
          throw new Error('Post must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Updating your post...');

        const editName = auth.name;
        const editId = editingPost.id;
        const editedPost = editingPost.post;
        const decryptedContent = editingPost.decryptedContent;
        const encryptedSource = editedPost.data?.encryptedContent
          ? editedPost.data
          : null;
        setOptimisticEdits((edits) =>
          saveOptimisticEdit(
            edits,
            editName,
            editId,
            optimisticEditFromContent(editedPost.data, {
              text: content.text,
              richText: content.richText,
              richTextAfter: content.richTextAfter,
              media: content.media,
              poll: content.poll,
              plainLinks: content.plainLinks,
            }),
            { encryptedSource }
          )
        );
        setIsPostModalOpen(false);
        setEditingPost(null);

        try {
          const { published, display } = await updatePost(
            editName,
            editId,
            content.text,
            identifierOperations,
            lists.updateNewResources,
            editedPost,
            publishMultipleResources,
            content.media,
            decryptedContent,
            content.poll,
            content.richText,
            content.plainLinks,
            content.richTextAfter
          );
          setOptimisticEdits((edits) =>
            saveOptimisticEdit(
              edits,
              editName,
              editId,
              display,
              published.encryptedContent ? undefined : { encryptedSource: null }
            )
          );
        } catch (error) {
          setOptimisticEdits((edits) =>
            clearOptimisticEdit(edits, editName, editId)
          );
          throw error;
        }

        showSuccess('Post updated successfully!');
      } else {
        // Handle new post
        if (
          shouldPublishAsRepost({
            quotedPost,
            text: content.text,
            hasMedia: content.media.length > 0,
            hasPoll: Boolean(content.poll),
            plainLinks: content.plainLinks,
          })
        ) {
          if (!quotedPost) {
            showError('Post must contain text, media, or a poll');
            throw new Error('Post must contain text, media, or a poll');
          }

          setIsPublishing(true);
          loadId = showLoading('Reposting...');

          const original = await fetchPost(
            quotedPost.name,
            quotedPost.identifier
          );
          if (!original) {
            throw new Error('Could not find that post to repost');
          }

          await publishRepost({
            identifierOperations,
            addNewResources: lists.addNewResources,
            userName: auth.name,
            originalPost: fetchedPostToPostData(
              quotedPost.name,
              quotedPost.identifier,
              original
            ),
          });

          setIsPostModalOpen(false);
          showSuccess('Reposted successfully!');
          return;
        }

        if (
          !content.text.trim() &&
          content.media.length === 0 &&
          !content.poll
        ) {
          showError('Post must contain text, media, or a poll');
          throw new Error('Post must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Publishing your post...');

        const identifier = await publishPost({
          text: content.text,
          richText: content.richText,
          richTextAfter: content.richTextAfter,
          media: content.media,
          identifierOperations,
          addNewResources: lists.addNewResources,
          userName: auth.name,
          publishMultipleResources,
          updateNewResources: lists.updateNewResources,
          groupId: content.groupId,
          poll: content.poll || undefined,
          plainLinks: content.plainLinks,
        });

        setIsPostModalOpen(false);
        showSuccess('Post published successfully!');
      }
    } catch (error) {
      console.error('Error with post:', error);
      showError(
        error instanceof Error
          ? error.message
          : 'Failed to process post. Please try again.'
      );
      // Re-throw the error so the form knows not to clear
      throw error;
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
      publishingRef.current = false;
      setIsPublishing(false);
    }
  };

  const setOptimisticLikes = useSetAtom(optimisticLikesAtom);
  const setLikeBursts = useSetAtom(likeBurstAtom);
  const setOptimisticReposts = useSetAtom(optimisticRepostsAtom);
  const setRemovedResources = useSetAtom(removedResourcesAtom);
  const likeGeneration = useRef(new Map<string, number>());
  const likeQueue = useRef(new Map<string, Promise<void>>());
  const handleLike = useCallback(
    (postId: string, isLiked: boolean) => {
      if (!auth?.name) {
        showError('You must be logged in to like a post');
        return;
      }

      const userName = auth.name;
      const wantLiked = !isLiked;
      const generation = (likeGeneration.current.get(postId) ?? 0) + 1;
      likeGeneration.current.set(postId, generation);

      const previous = likeQueue.current.get(postId) ?? Promise.resolve();
      const run = previous
        .catch(() => undefined)
        .then(async () => {
          try {
            await commitLikeAfterAccept({
              wantLiked,
              publishLike: () =>
                likePost(
                  postId,
                  identifierOperations,
                  userName,
                  lists.addNewResources
                ),
              publishUnlike: () =>
                unlikePost(
                  postId,
                  identifierOperations,
                  userName,
                  lists.deleteResource
                ),
              commit: (liked) => {
                if (likeGeneration.current.get(postId) !== generation) return;
                setOptimisticLikes((current) =>
                  setOptimisticLike(current, { postId, userName, liked })
                );
                if (liked) {
                  setLikeBursts((current) => bumpLikeBurst(current, postId));
                }
              },
            });
          } catch (error) {
            if (likeGeneration.current.get(postId) !== generation) return;
            showError(
              error instanceof Error
                ? error.message
                : 'Failed to like/unlike post. Please try again.'
            );
          }
        });
      likeQueue.current.set(
        postId,
        run.then(
          () => undefined,
          () => undefined
        )
      );
    },
    [
      auth?.name,
      identifierOperations,
      lists.addNewResources,
      lists.deleteResource,
      setLikeBursts,
      setOptimisticLikes,
    ]
  );

  const handleRetweet = useCallback(
    async (postId: string, post?: PostData) => {
      if (!post) {
        console.error('Post data is required for reposting');
        return;
      }

      // Check if user is trying to repost their own content
      if (auth?.name === post.qortalMetadata.name) {
        showError('You cannot repost your own content');
        return;
      }

      // Confirm before reposting
      setConfirmDialog({
        open: true,
        title: 'Repost this post?',
        message: `This will repost @${post.qortalMetadata.name}'s post to your followers.`,
        confirmText: 'Repost',
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, open: false }));

          let loadId: string | undefined;

          try {
            if (!auth?.name) {
              showError('A Qortal name is required to repost');
              throw new Error('A Qortal name is required to repost');
            }

            loadId = showLoading('Reposting...');

            const publishedRepostId = await publishRepost({
              identifierOperations,
              addNewResources: lists.addNewResources,
              userName: auth.name,
              originalPost: post,
            });
            const repostedId =
              post.data?.repostMetadata?.originalPostIdentifier || postId;
            setOptimisticReposts((current) =>
              setOptimisticRepost(current, {
                postId: repostedId,
                userName: auth.name,
                reposted: true,
                resource: { name: auth.name, identifier: publishedRepostId },
              })
            );

            showSuccess('Reposted successfully!');
          } catch (error) {
            console.error('Error reposting:', error);
            showError(
              error instanceof Error
                ? error.message
                : 'Failed to repost. Please try again.'
            );
          } finally {
            if (loadId) {
              dismissToast(loadId);
            }
          }
        },
      });
    },
    [
      auth?.name,
      identifierOperations,
      lists.addNewResources,
      setOptimisticReposts,
    ]
  );

  const handleReply = useCallback(
    (postId: string, postName: string, groupId?: number) => {
      // Open the reply modal
      setReplyingToPost({ id: postId, name: postName, groupId });
      setIsPostModalOpen(true);
    },
    []
  );

  const handleNewReply = async (
    postId: string,
    postName: string,
    content: PostContent,
    groupId?: number
  ) => {
    if (publishingRef.current || isPublishing) return;
    publishingRef.current = true;

    let loadId: string | undefined;

    try {
      if (!auth?.name) {
        showError('A Qortal name is required to publish');
        throw new Error('A Qortal name is required to publish');
      }

      if (
        !content.text.trim() &&
        content.media.length === 0 &&
        !content.poll &&
        !content.quotedPost
      ) {
        showError('Reply must contain text, media, or a poll');
        throw new Error('Reply must contain text, media, or a poll');
      }

      setIsPublishing(true);
      loadId = showLoading('Publishing your reply...');

      const optimistic = createOptimisticReply({
        parentId: postId,
        parentName: postName,
        userName: auth.name,
        text: content.text,
        richText: content.richText,
        richTextAfter: content.richTextAfter,
        plainLinks: content.plainLinks,
        media: content.media,
        poll: content.poll,
      });
      setOptimisticReplies((list) => addOptimisticReply(list, optimistic));

      try {
        const identifier = await publishReply({
          text: content.text,
          richText: content.richText,
          richTextAfter: content.richTextAfter,
          media: content.media,
          identifierOperations,
          addNewResources: lists.addNewResources,
          userName: auth.name,
          replyToPostIdentifier: postId,
          replyToPostName: postName,
          publishMultipleResources,
          groupId, // Pass groupId for encrypted replies
          poll: content.poll || undefined,
          plainLinks: content.plainLinks,
        });
        setOptimisticReplies((list) =>
          confirmOptimisticReply(list, optimistic.id, identifier)
        );
      } catch (error) {
        setOptimisticReplies((list) =>
          removeOptimisticReply(list, optimistic.id)
        );
        throw error;
      }

      showSuccess('Reply published successfully!');
    } catch (error) {
      console.error('Error publishing reply:', error);
      showError(
        error instanceof Error
          ? error.message
          : 'Failed to publish reply. Please try again.'
      );
      // Re-throw the error so the form knows not to clear
      throw error;
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
      publishingRef.current = false;
      setIsPublishing(false);
    }
  };

  const handleShare = useCallback(
    async (
      postId: string,
      postName: string,
      parentId?: string,
      parentName?: string
    ) => {
      try {
        if (!postId) {
          showError('Failed to copy link. Please try again. Missing post ID.');
          return;
        }
        if (!postName) {
          showError(
            'Failed to copy link. Please try again. Missing post name.'
          );
          return;
        }
        const postUrl = buildSharedPostLink(postName, postId, {
          name: parentName,
          identifier: parentId,
        });
        await copyToClipboard(postUrl);
        showSuccess('Link copied to clipboard!');
      } catch (error) {
        console.error('Error copying to clipboard:', error);
        showError('Failed to copy link. Please try again.');
      }
    },
    []
  );

  const handleEdit = useCallback(
    async (postId: string, post: PostData) => {
      const overlay =
        optimisticEdits[
          optimisticEditKey(post.qortalMetadata?.name || '', postId)
        ];
      const encryptedSource = overlay?.encryptedSource;
      if (
        encryptedSource &&
        typeof encryptedSource.encryptedContent === 'string' &&
        encryptedSource.encryptedContent &&
        encryptedSource.groupId
      ) {
        const shown = overlay.data;
        setEditingPost({
          id: postId,
          post: {
            ...post,
            data: encryptedSource as unknown as PostData['data'],
          },
          decryptedContent: editableContentFromShown(shown),
        });
        setIsPostModalOpen(true);
        return;
      }

      // Check if this is an encrypted group post
      if (post.data?.encryptedContent && post.data?.groupId) {
        try {
          // Decrypt the content first
          const decrypted = await qortalRequest({
            action: 'DECRYPT_QORTAL_GROUP_DATA',
            groupId: post.data.groupId,
            base64: post.data.encryptedContent,
          });

          // Parse the decrypted content
          const jsonString = decodeURIComponent(escape(atob(decrypted)));
          const parsedContent = JSON.parse(jsonString);

          setEditingPost({
            id: postId,
            post,
            decryptedContent: parsedContent,
          });
        } catch (error) {
          console.error('Failed to decrypt post content for editing:', error);
          showError(
            'Failed to decrypt post content. You may not have access to this group.'
          );
          return;
        }
      } else {
        // Non-encrypted post
        setEditingPost({ id: postId, post });
      }
      setIsPostModalOpen(true);
    },
    [optimisticEdits, showError]
  );

  const handleDelete = useCallback(
    async (post: PostData) => {
      // Uploaded videos and files are deleted with the post.
      const hasUploads = Boolean(
        post.data?.videos?.length ||
          post.data?.attachments?.some(
            (attachment: { source?: string }) => attachment.source === 'upload'
          )
      );

      // Confirm before deleting
      setConfirmDialog({
        open: true,
        title: 'Delete this post?',
        message: hasUploads
          ? 'Are you sure you want to delete this post? This action cannot be undone.\n\nVideos and files uploaded with it are deleted too.'
          : 'Are you sure you want to delete this post? This action cannot be undone.',
        confirmText: 'Delete',
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, open: false }));

          const removedName = post.qortalMetadata?.name;
          const removedId = post.qortalMetadata?.identifier;
          const originalRepostId =
            post.data?.repostMetadata?.originalPostIdentifier;
          if (removedName && removedId) {
            setRemovedResources((current) =>
              rememberRemoved(current, {
                name: removedName,
                identifier: removedId,
              })
            );
          }
          if (originalRepostId && auth?.name) {
            const userName = auth.name;
            setOptimisticReposts((current) =>
              setOptimisticRepost(current, {
                postId: originalRepostId,
                userName,
                reposted: false,
              })
            );
          }

          let loadId: string | undefined;

          try {
            loadId = showLoading('Deleting post...');

            await deletePost(
              post.qortalMetadata,
              post.data,
              lists.deleteResource
            );

            showSuccess('Post deleted successfully!');

            if (
              auth?.name &&
              pinnedByUser[auth.name]?.pin?.postIdentifier ===
                post.qortalMetadata.identifier
            ) {
              try {
                await unpinPost(
                  auth.name,
                  identifierOperations,
                  lists.deleteResource
                );
              } catch (unpinError) {
                console.error('Error unpinning deleted post:', unpinError);
              }
              setPinnedByUser((prev) => ({
                ...prev,
                [auth.name]: { pin: null, fetched: true },
              }));
            }
          } catch (error) {
            if (removedName && removedId) {
              setRemovedResources((current) =>
                forgetRemoved(current, removedName, removedId)
              );
            }
            if (originalRepostId && auth?.name) {
              const userName = auth.name;
              setOptimisticReposts((current) =>
                setOptimisticRepost(current, {
                  postId: originalRepostId,
                  userName,
                  reposted: true,
                })
              );
            }
            console.error('Error deleting post:', error);
            showError(
              error instanceof Error
                ? error.message
                : 'Failed to delete post. Please try again.'
            );
          } finally {
            if (loadId) {
              dismissToast(loadId);
            }
          }
        },
      });
    },
    [
      auth,
      identifierOperations,
      lists.deleteResource,
      pinnedByUser,
      setOptimisticReposts,
      setPinnedByUser,
      setRemovedResources,
    ]
  );

  const handlePin = useCallback(
    async (postId: string, postName: string) => {
      if (!auth?.name) {
        showError('You must be logged in to pin a post');
        return;
      }

      const currentName = auth.name;
      const currentPin = pinnedByUser[currentName]?.pin ?? null;
      const isUnpinning = currentPin?.postIdentifier === postId;
      const nextPin = isUnpinning ? null : { postIdentifier: postId, postName };

      setPinnedByUser((prev) => ({
        ...prev,
        [currentName]: { pin: nextPin, fetched: true },
      }));

      let loadId: string | undefined;

      try {
        loadId = showLoading(
          isUnpinning ? 'Unpinning post...' : 'Pinning post to your profile...'
        );

        if (isUnpinning) {
          await unpinPost(
            currentName,
            identifierOperations,
            lists.deleteResource
          );
          showSuccess('Post unpinned from your profile');
        } else {
          await pinPost(postId, postName, currentName, identifierOperations);
          showSuccess('Post pinned to the top of your profile');
        }
      } catch (error) {
        setPinnedByUser((prev) => ({
          ...prev,
          [currentName]: { pin: currentPin, fetched: true },
        }));
        console.error('Error updating pinned post:', error);
        showError(
          error instanceof Error
            ? error.message
            : 'Failed to update pinned post. Please try again.'
        );
      } finally {
        if (loadId) {
          dismissToast(loadId);
        }
      }
    },
    [
      auth,
      identifierOperations,
      lists.deleteResource,
      pinnedByUser,
      setPinnedByUser,
    ]
  );

  const handlePostClick = useCallback(
    (postId: string, postName: string, focusReplyId?: string) => {
      if (isFeedPage) rememberFeedScroll();
      const hash = focusReplyId
        ? `/reply/${encodeURIComponent(focusReplyId)}`
        : '';
      navigate(`/post/${postName}/${postId}${hash}`);
    },
    [isFeedPage, navigate]
  );

  const handleUserClick = useCallback(
    (userName: string) => {
      navigate(`/user/${userName}`);
    },
    [navigate]
  );

  // Read in handlers that must keep one identity for the memoized cards.
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const handleTrendClick = (trend: string) => {
    // Navigate to hashtag search page with hashtag query
    const hashtag = trend.startsWith('#') ? trend.substring(1) : trend;
    navigate(`/search/hashtags?q=${encodeURIComponent(hashtag)}`, {
      replace: pathnameRef.current.startsWith('/search/'),
    });
  };

  const handleHashtagClick = useCallback(
    (hashtag: string) => {
      // Another hashtag from Discover replaces the search, like a new query.
      navigate(`/search/hashtags?q=${encodeURIComponent(hashtag)}`, {
        replace: pathnameRef.current.startsWith('/search/'),
      });
    },
    [navigate]
  );

  const handleFollow = useCallback(
    async (targetUserName: string) => {
      if (!auth?.name) {
        showError('You must be logged in to follow a user');
        return;
      }

      let loadId: string | undefined;

      try {
        loadId = showLoading('Following user...');
        // 1. Publish to blockchain
        await followUser(
          targetUserName,
          identifierOperations,
          auth.name,
          lists.addNewResources
        );
        // 2. Update IndexedDB immediately for instant UI feedback
        await handleFollowUser(auth.name, targetUserName, identifierOperations);
        showSuccess(`You are now following @${targetUserName}`);
        // Refetch the follows list to update the UI
        await refetchFollows();
        updateFollowingPostsNotification(
          auth.name,
          identifierOperations,
          targetUserName,
          'follow'
        );
      } catch (error) {
        console.error('Error following user:', error);
        showError(
          error instanceof Error
            ? error.message
            : 'Failed to follow user. Please try again.'
        );
      } finally {
        if (loadId) {
          dismissToast(loadId);
        }
      }
    },
    [auth, identifierOperations, lists.addNewResources, refetchFollows]
  );

  const handleUnfollow = useCallback(
    async (targetUserName: string) => {
      if (!auth?.name) {
        showError('You must be logged in to unfollow a user');
        return;
      }

      let loadId: string | undefined;

      try {
        loadId = showLoading('Unfollowing user...');
        // 1. Delete from blockchain
        await unfollowUser(
          targetUserName,
          identifierOperations,
          auth.name,
          lists.deleteResource
        );
        // 2. Update IndexedDB immediately for instant UI feedback
        await handleUnfollowUser(auth.name, targetUserName);
        showSuccess(`You unfollowed @${targetUserName}`);
        // Refetch the follows list to update the UI
        await refetchFollows();
        updateFollowingPostsNotification(
          auth.name,
          identifierOperations,
          targetUserName,
          'unfollow'
        );
      } catch (error) {
        console.error('Error unfollowing user:', error);
        showError(
          error instanceof Error
            ? error.message
            : 'Failed to unfollow user. Please try again.'
        );
      } finally {
        if (loadId) {
          dismissToast(loadId);
        }
      }
    },
    [auth, identifierOperations, lists.deleteResource, refetchFollows]
  );

  const handleInputFocusChange = useCallback((isFocused: boolean) => {
    setIsInputFocused(isFocused);
  }, []);

  return (
    <AppContainer>
      <MainContent $wideFeed={hideRightPanel} data-testid="main-content">
        <LeftSection ref={leftPanelRef} data-testid="left-panel">
          <PanelAnchor $edge="left" data-side-panel-content>
            <RenderBoundary label="This menu couldn’t be shown.">
              <Sidebar
                onNavigate={handleNavigate}
                onTweet={handleTweet}
                activePage={
                  isOwnProfile
                    ? 'profile'
                    : isSearchPage
                      ? 'search'
                      : isNotificationsPage
                        ? 'notifications'
                        : isBookmarksPage
                          ? 'bookmarks'
                          : isSettingsPage || isBlockedUsersPage
                            ? 'settings'
                            : isGroupsPage
                              ? 'groups'
                              : !isPostPage && !isUserPage
                                ? 'home'
                                : undefined
                }
              />
            </RenderBoundary>
          </PanelAnchor>
        </LeftSection>

        <CenterSection>
          {/* Keep the loaded feed mounted. Leaving it unmounts the list and a refetch can drop the newest posts. */}
          <div hidden={!isFeedPage}>
            <RenderBoundary label="This page couldn’t be shown.">
              <Feed
                active={isFeedPage}
                onNewPost={handleNewPost}
                onLike={handleLike}
                onRetweet={handleRetweet}
                onReply={handleReply}
                onShare={handleShare}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onPin={handlePin}
                onPostClick={handlePostClick}
                onUserClick={handleUserClick}
                onHashtagClick={handleHashtagClick}
                onFollow={handleFollow}
                onUnfollow={handleUnfollow}
                userAvatar={userAvatar}
                userName={userName}
                isPublishing={isPublishing}
                pinnedPostIds={pinnedPostIds}
                onInputFocusChange={handleInputFocusChange}
              />
            </RenderBoundary>
          </div>
          {isFeedPage ? null : (
            <RenderBoundary
              key={location.pathname}
              label="This page couldn’t be shown."
            >
              {isPostPage && params.postId && params.name ? (
                <PostPage
                  postId={params.postId}
                  postName={params.name}
                  focusReplyId={params.replyId}
                  onBack={handleBackToHome}
                  onNewReply={handleNewReply}
                  onLike={handleLike}
                  onRetweet={handleRetweet}
                  onReply={handleReply}
                  onShare={handleShare}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onPin={handlePin}
                  onPostClick={handlePostClick}
                  onUserClick={handleUserClick}
                  onHashtagClick={handleHashtagClick}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                  userAvatar={userAvatar}
                  userName={userName}
                  isPublishing={isPublishing}
                  isPinned={pinnedPostIds.has(params.postId)}
                />
              ) : isSearchPage ? (
                <SearchPage
                  onBack={handleBackToHome}
                  onUserClick={handleUserClick}
                  onPostClick={handlePostClick}
                  onLike={handleLike}
                  onRetweet={handleRetweet}
                  onReply={handleReply}
                  onShare={handleShare}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onPin={handlePin}
                  pinnedPostIds={pinnedPostIds}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                />
              ) : isNotificationsPage ? (
                <NotificationsPage
                  onBack={handleBackToHome}
                  onUserClick={handleUserClick}
                  onPostClick={handlePostClick}
                />
              ) : isBookmarksPage ? (
                <BookmarksPage
                  onBack={handleBackToHome}
                  onLike={handleLike}
                  onRetweet={handleRetweet}
                  onReply={handleReply}
                  onShare={handleShare}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onPin={handlePin}
                  onPostClick={handlePostClick}
                  onUserClick={handleUserClick}
                  onHashtagClick={handleHashtagClick}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                />
              ) : isSettingsPage ? (
                <SettingsPage
                  onBack={handleBackToHome}
                  onBlockedUsers={() => navigate('/blocked')}
                />
              ) : isBlockedUsersPage ? (
                <BlockedUsersPage
                  onBack={() => navigate('/settings')}
                  onUserClick={handleUserClick}
                />
              ) : isGroupsPage ? (
                <GroupsPage
                  onLike={handleLike}
                  onRetweet={handleRetweet}
                  onReply={handleReply}
                  onShare={handleShare}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onPin={handlePin}
                  onPostClick={handlePostClick}
                  onUserClick={handleUserClick}
                  onHashtagClick={handleHashtagClick}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                />
              ) : isUserPage && params.userName ? (
                <UserFeed
                  userName={params.userName}
                  onBack={handleBackToHome}
                  onLike={handleLike}
                  onRetweet={handleRetweet}
                  onReply={handleReply}
                  onShare={handleShare}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onPin={handlePin}
                  onPostClick={handlePostClick}
                  onUserClick={handleUserClick}
                  onHashtagClick={handleHashtagClick}
                  pinnedPostIds={pinnedPostIds}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                />
              ) : null}
            </RenderBoundary>
          )}
        </CenterSection>

        {hideRightPanel ? null : (
          <RightSection ref={rightPanelRef} data-testid="right-panel">
            <PanelAnchor
              $edge="right"
              data-side-panel-content
              style={
                pinnedVideoHeight > 0 ? { top: pinnedVideoHeight } : undefined
              }
            >
              <RenderBoundary label="This panel couldn’t be shown.">
                <RightSidebar
                  onTrendClick={handleTrendClick}
                  onNavigate={handleNavigate}
                  onUserClick={handleUserClick}
                  onPostClick={handlePostClick}
                  activePage={
                    isNotificationsPage
                      ? 'notifications'
                      : isOwnProfile
                        ? 'profile'
                        : isSearchPage
                          ? 'search'
                          : undefined
                  }
                />
              </RenderBoundary>
            </PanelAnchor>
            {parkedVideos.length > 0 ? (
              <div ref={pinnedVideosRef}>
                <PinnedVideos>
                  <BackgroundVideoStack />
                </PinnedVideos>
              </div>
            ) : null}
          </RightSection>
        )}
      </MainContent>

      {isPostModalOpen && (
        <RenderBoundary quiet>
          <NewPostModal
            open={isPostModalOpen}
            onClose={() => {
              setIsPostModalOpen(false);
              setEditingPost(null);
              setReplyingToPost(null);
            }}
            onPost={handleNewPost}
            userAvatar={userAvatar}
            userName={userName}
            isPublishing={isPublishing}
            initialText={
              editingPost
                ? stripQuitterCompatLinks(
                    editingPost.decryptedContent?.text ||
                      editingPost.post.data.text ||
                      '',
                    {
                      name: editingPost.post.qortalMetadata.name,
                      identifier: editingPost.id,
                      plainLinks:
                        editingPost.decryptedContent?.plainLinks ||
                        editingPost.post.data.plainLinks,
                    }
                  )
                : undefined
            }
            initialRichText={
              editingPost
                ? stripQuitterCompatRichText(
                    editingPost.decryptedContent?.richText ||
                      editingPost.post.data.richText,
                    {
                      name: editingPost.post.qortalMetadata.name,
                      identifier: editingPost.id,
                      plainLinks:
                        editingPost.decryptedContent?.plainLinks ||
                        editingPost.post.data.plainLinks,
                    }
                  )
                : undefined
            }
            initialRichTextAfter={
              editingPost
                ? stripQuitterCompatRichText(
                    editingPost.decryptedContent?.richTextAfter ||
                      editingPost.post.data.richTextAfter,
                    {
                      name: editingPost.post.qortalMetadata.name,
                      identifier: editingPost.id,
                      plainLinks:
                        editingPost.decryptedContent?.plainLinks ||
                        editingPost.post.data.plainLinks,
                    }
                  )
                : undefined
            }
            initialPlainLinks={
              editingPost?.decryptedContent?.plainLinks ||
              editingPost?.post.data.plainLinks
            }
            initialPoll={
              editingPost?.decryptedContent?.poll || editingPost?.post.data.poll
            }
            initialMedia={
              editingPost
                ? [
                    ...(editingPost.decryptedContent?.images ||
                    editingPost.post.data.images
                      ? (
                          editingPost.decryptedContent?.images ||
                          editingPost.post.data.images ||
                          []
                        ).map((image, index) =>
                          postImageToMediaAttachment(image, index)
                        )
                      : []),
                    ...(editingPost.decryptedContent?.videos ||
                    editingPost.post.data.videos
                      ? (
                          editingPost.decryptedContent?.videos ||
                          editingPost.post.data.videos ||
                          []
                        ).map((video) =>
                          postVideoToMediaAttachment(
                            video,
                            findVideoSourceUrl(
                              editingPost.decryptedContent?.text ||
                                editingPost.post.data.text ||
                                '',
                              video
                            )
                          )
                        )
                      : []),
                    ...(
                      editingPost.decryptedContent?.gifs ||
                      editingPost.post.data.gifs ||
                      []
                    ).map((gif) => createLibraryGifAttachment(gif)),
                    ...(
                      editingPost.decryptedContent?.attachments ||
                      editingPost.post.data.attachments ||
                      []
                    ).map((attachment) =>
                      createLinkedAttachmentMedia(attachment)
                    ),
                  ]
                : []
            }
            isEditing={!!editingPost}
            isReplying={!!replyingToPost}
            replyToUsername={replyingToPost?.name}
            editingPostGroupId={editingPost?.post.data.groupId}
            replyingToGroupId={replyingToPost?.groupId}
          />
        </RenderBoundary>
      )}

      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      {/* Scroll to top button */}
      <RenderBoundary quiet>
        {phoneLayout ? (
          <ScrollToTopButton
            size="medium"
            onClick={handleScrollToTop}
            aria-label="scroll to top"
            visible={showScrollTop && mobileNavVisible}
          >
            <KeyboardArrowUpIcon />
          </ScrollToTopButton>
        ) : (
          <Zoom in={showScrollTop}>
            <ScrollToTopButton
              size="medium"
              onClick={handleScrollToTop}
              aria-label="scroll to top"
            >
              <KeyboardArrowUpIcon />
            </ScrollToTopButton>
          </Zoom>
        )}
      </RenderBoundary>

      {/* Mobile Navigation - hide only when on feed page with input focused */}
      {!(isFeedPage && isInputFocused) && (
        <RenderBoundary quiet>
          <MobileNavigation
            activePage={
              isOwnProfile
                ? 'profile'
                : isSearchPage
                  ? 'search'
                  : isNotificationsPage
                    ? 'notifications'
                    : isBookmarksPage
                      ? 'bookmarks'
                      : isSettingsPage || isBlockedUsersPage
                        ? 'settings'
                        : isGroupsPage
                          ? 'groups'
                          : !isPostPage && !isUserPage
                            ? 'home'
                            : undefined
            }
            onNavigate={handleNavigate}
            onTweet={handleTweet}
            visible={mobileNavVisible}
            showFloatingButton={isFeedPage && !isInputFocused}
            showBackButton={!isFeedPage}
            onBack={handleBackToHome}
          />
        </RenderBoundary>
      )}

      <BackgroundVideoHost chromeVisible={mobileNavVisible} />

      {/* Notification Snackbar */}
      <RenderBoundary quiet>
        <NotificationSnackbar
          onNotificationClick={() => {
            navigate('/notifications');
          }}
        />
      </RenderBoundary>
    </AppContainer>
  );
}
