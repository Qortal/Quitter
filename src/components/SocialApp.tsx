import { styled } from '@mui/system';
import { appGlow, appSurface, headerFill } from '../styles/theme/theme';
import {
  Suspense,
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { flushSync } from 'react-dom';
import { useSidePanelContentShift } from '../hooks/useSidePanelsOnScroll';
import { requestHomeRefresh, scrollFeedToTop } from '../utils/homeFeedRefresh';
import { installHiddenPublisherListFilter } from '../utils/hiddenFeed';
import { rememberFeedScroll, scrollPageToTop } from '../utils/pageScroll';
import { revealScrollChrome, useScrolledPast } from '../utils/scrollChrome';
import { isStaleChunkError } from '../utils/staleChunks';
import { markStartupSettled } from '../utils/startupSettled';
import { playBackSwipeArrival } from '../utils/pageSwipe';
import { useGlideToTop } from '../hooks/useGlideToTop';
import { ensureQortalRequestWrapped } from '../utils/qdnMemoryCache';
import { profileBasePath } from '../utils/profileTabs';
import { isPhoneWidth } from '../utils/notificationBell';
import {
  useNavigate,
  useParams,
  useLocation,
  type NavigateFunction,
  type NavigateOptions,
  type To,
} from 'react-router-dom';
import { Fab, Zoom } from '@mui/material';
import { HOVER_MEDIA } from '../styles/pressable';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import { Feed } from './Feed';
import { RenderBoundary } from './RenderBoundary';
import { useBookmarksLoader } from '../hooks/useBookmarks';
import { useQdnBackupSync } from '../hooks/useQdnBackup';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { PostPage } from './PostPage';
import { UserFeed } from './UserFeed';
import {
  BlockedUsersPage,
  BookmarksPage,
  ChainPage,
  GroupsPage,
  NotificationsPage,
  SearchPage,
  SettingsPage,
  preloadPagePartsWhenIdle,
} from './pageParts';
import { PageWaiting } from './PageWaiting';
import { Sidebar, RightSidebar } from './Sidebar';
import { BackgroundVideoHost, BackgroundVideoStack } from './BackgroundVideos';
import { MobileNavigation } from './MobileNavigation';
import { SwipeBackPage } from './SwipeBackPage';
import { RevLayers } from './RevLayers';
import { PostContent } from './NewPostInput';
import {
  useGlobal,
  showError,
  showSuccess,
  showLoading,
  dismissToast,
  usePublish,
  type QortalMetadata,
} from 'qapp-core';
import { copyToClipboard } from '../utils/clipboard';
import { NotificationSnackbar } from './NotificationSnackbar';
import { BackupOfferBanner } from './BackupOfferBanner';
import { DraftUndoToast } from './DraftUndoToast';
import { NewPostModal } from './NewPostModal';
import {
  fetchPost,
  fetchedPostToPostData,
  publishPost,
  publishReply,
  publishRepost,
  deletePost,
  updatePost,
  followUser,
  unfollowUser,
  type PostVideo,
} from '../utils/postQdn';
import { publishCarriedReply } from '../utils/carriedReplies';
import { PostData } from './Post';
import {
  createLibraryGifAttachment,
  gifsFromPostSources,
  type PostLibraryGif,
} from '../utils/libraryGifs';
import {
  createQdnImageAttachment,
  findQdnImageEmbeds,
} from '../utils/qdnImageEmbeds';
import { isRevPostPhoto, readRevPostItems } from '../utils/revPost';
import {
  attachmentsFromPostSources,
  createLinkedAttachmentMedia,
  type PostAttachment,
} from '../utils/qdnAttachments';
import type { PostPoll } from '../utils/polls';
import {
  buildTorqPostLink,
  findTorqPostLinks,
  findVideoSourceUrl,
  shouldPublishAsRepost,
  stripQuitterCompatLinks,
  stripQuitterCompatRichText,
} from '../utils/quitterCompat';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { composeSeedAtom } from '../state/global/composeSeed';
import { buildSharedPostLink } from '../utils/hubLocation';
import { chainLinkFromPath } from '../utils/chainLinks';
import { isManageOwnedSubscriptionsSearch } from '../utils/manageOwnedSubscriptions';
import { useFollowsList } from '../hooks/useFollowsList';
import { useNotifications } from '../hooks/useNotifications';
import { useUnreadNotificationDot } from '../hooks/useUnreadNotificationDot';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useInitializePrivateGroups } from '../hooks/useInitializePrivateGroups';
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useComposeSeed } from '../hooks/useComposeSeed';
import {
  followActionsAtom,
  followedUsersAtom,
} from '../state/global/follows';
import { backgroundVideosAtom } from '../state/global/backgroundVideos';
import {
  rightPanelNotificationsEnabledAtom,
  shouldHideRightPanel,
  sidePanelsHideOnScrollAtom,
  subscriptionsEnabledAtom,
  trendingEnabledAtom,
} from '../state/global/settings';
import { pinnedPostsByUserAtom } from '../state/global/pins';
import { useToggleLike } from '../hooks/useToggleLike';
import { useStableCallback } from '../hooks/useStableCallback';
import {
  optimisticRepostsAtom,
  setOptimisticRepost,
} from '../state/global/reposts';
import {
  forgetRemoved,
  rememberRemoved,
  removedResourcesAtom,
} from '../state/global/removedContent';
import { buildPinIdentifier, pinPost, unpinPost } from '../utils/pinQdn';
import { isHubDecline } from '../utils/hubDecline';
import { recordError } from '../utils/errorLog';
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
import { revViewerAtom } from '../state/global/revs';
import { useRevComposeLink } from '../hooks/useRevComposeLink';
import { useTorqStandardLink } from '../hooks/useTorqStandardLink';
import { TorqStandardHost } from './torqStandard/TorqStandardHost';
import { fetchRevReply } from '../utils/revReplies';
import { parseRevLinkPath, revSearchPrefix } from '../utils/revQdn';
import {
  parseSuperLikeLinkPath,
  superLikeTargetPath,
} from '../utils/superLikeNotifications';
import { fetchSuperLikeTarget } from '../utils/superLikes';
import {
  handleFollowUser,
  handleUnfollowUser,
} from '../utils/followingHelpers';

import { updateFollowingPostsNotification } from '../hooks/useMentionNotificationRegistration';
import { FriendlyError } from '../utils/friendlyError';
import { showFailure } from '../utils/showFailure';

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
// The whole stored video goes back to the composer: its card choice and
// whether it was uploaded decide what the composer offers.
function postVideoToMediaAttachment(
  video: PostVideo,
  sourceUrl?: string
): {
  type: 'video';
  file: File;
  preview: string;
  sourceUrl?: string;
  existingVideo: PostVideo;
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

// Clips sideways overflow without turning the box into a scroller, as
// hidden does, so sticky headers inside stick to the page on phones too.
const clipX = {
  overflowX: 'clip',
  '@supports not (overflow: clip)': {
    overflowX: 'hidden',
  },
} as const;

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
    ...clipX,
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
    ...clipX,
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

const CenterSection = styled('div')(() => ({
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
    ...clipX, // Prevent horizontal scroll only on mobile
    // Hide scrollbar on mobile
    '&::-webkit-scrollbar': {
      display: 'none',
    },
    scrollbarWidth: 'none', // Firefox
    msOverflowStyle: 'none', // IE and Edge
  },
}));

// The centre column centres its children, so a child without a width is only
// as wide as its content: while the feed loads, its top bar and first cards
// were a narrow strip that widened once posts came in.
const FeedSlot = styled('div')({
  width: '100%',
});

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

// Zoom scales this spot, which leaves the button's own hover motion free.
const ScrollToTopSpot = styled('div')(({ theme }) => ({
  position: 'fixed',
  bottom: theme.spacing(3),
  right: theme.spacing(3),
  zIndex: 1000,
}));

// A phone has its own scroll-to-top button among the round ones.
const ScrollToTopButton = styled(Fab)(() => {
  const shadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
  return {
    width: '56px',
    height: '56px',
    boxShadow: shadow,
    transition:
      'background-color 0.3s ease, transform 0.3s ease, box-shadow 0.3s ease',
    // Fab's own pressed shadow would pop.
    '&:active': { boxShadow: shadow },
    // A touch screen keeps :hover after a tap.
    [HOVER_MEDIA]: {
      '&:hover': {
        transform: 'translateY(-4px)',
        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.25)',
      },
      '&:active': { transform: 'translateY(-2px)' },
    },
  };
});

/** Follows the scroll by itself, so showing it re-renders nothing else. */
function DesktopScrollToTop() {
  const show = useScrolledPast(400);
  const glideToTop = useGlideToTop();
  return (
    <Zoom in={show}>
      <ScrollToTopSpot>
        <ScrollToTopButton
          color="primary"
          size="medium"
          onClick={glideToTop}
          aria-label="Scroll to top"
        >
          <KeyboardArrowUpIcon />
        </ScrollToTopButton>
      </ScrollToTopSpot>
    </Zoom>
  );
}

/** Home reloads the feed at its top, again once posts above have grown in. */
function refreshHome() {
  requestHomeRefresh();
  window.requestAnimationFrame(scrollFeedToTop);
  window.setTimeout(scrollFeedToTop, 250);
}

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
  // A reply or edit hides its dialog while the Hub asks for approval. It
  // closes once published, and comes back with the draft if declined.
  const [isPostModalHidden, setIsPostModalHidden] = useState(false);
  const setRevViewerRequest = useSetAtom(revViewerAtom);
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
      layout?: string[];
    };
  } | null>(null);
  const [replyingToPost, setReplyingToPost] = useState<{
    id: string;
    name: string;
    groupId?: number;
  } | null>(null);
  // A photo picked to post from a long press, or a Rev shared to the feed,
  // opens a fresh composer with it.
  // An edited Rev post's Revs, which stay as they were published.
  const editingRevs = useMemo(() => {
    if (!editingPost || editingPost.post.data?.groupId) return undefined;
    const items = readRevPostItems({
      name: editingPost.post.qortalMetadata.name,
      revs: editingPost.post.data?.revs,
    });
    return items.length ? items : undefined;
  }, [editingPost]);
  const composeSeed = useComposeSeed(isPostModalOpen, () => {
    setEditingPost(null);
    setReplyingToPost(null);
    setIsPostModalOpen(true);
  });
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmText?: string;
    secondaryText?: string;
    onSecondary?: () => void;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  const phoneLayout = usePhoneLayout();
  const [isInputFocused, setIsInputFocused] = useState(false);

  // Track navigation history to determine if we came from another post
  const previousPathRef = useRef<string>('');

  // Fetch the authenticated user's follows when their name becomes available
  // This hook stores the data in Jotai atoms for app-wide access
  const {
    followedUsers,
    error: followsError,
    refetch: refetchFollows,
  } = useFollowsList();

  // Fetch notifications when user's name becomes available
  // This hook stores the data in Jotai atoms and polls every 80 seconds
  useNotifications();
  // Bookmarks load once here; post cards read their own from the store.
  useBookmarksLoader();
  // Settings and bookmarks back up by themselves, and come back from it.
  useQdnBackupSync();

  // Pages Home doesn't show load once Torq has opened.
  useEffect(() => preloadPagePartsWhenIdle(), []);

  // The private groups the viewer is in, for Home, Discover and the composer.
  useInitializePrivateGroups();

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
  const jotai = useStore();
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

  // Update previous path when location changes
  const currentPathRef = useRef(location.pathname);
  useEffect(() => {
    const from = currentPathRef.current;
    currentPathRef.current = location.pathname;
    if (from === location.pathname) return;
    // The open moved on from its first page: nothing waits for that page.
    markStartupSettled();
    // Profile tabs replace one another in history, so the page before the
    // profile stays the one Back returns to.
    const profile = profileBasePath(location.pathname);
    if (profile && profile === profileBasePath(from)) return;
    previousPathRef.current = from;
    // A new page opens with its header and round buttons showing. This runs
    // after the page is placed, so Home put back far down counts from there.
    revealScrollChrome();
  }, [location.pathname]);

  // Home's refresh scrolls to the top, so from another page it waits until
  // Home is in: the page being left would jump. This runs before paint and
  // before AppWrapper places the page, which then finds no feed spot to put
  // back and opens Home at the top.
  const refreshOnHomeRef = useRef(false);
  useLayoutEffect(() => {
    if (!refreshOnHomeRef.current) return;
    refreshOnHomeRef.current = false;
    if (location.pathname === '/') refreshHome();
  }, [location.pathname]);

  // A Rev link opens the viewer over Home.
  const revLink = parseRevLinkPath(location.pathname);
  const revLinkKind = revLink?.kind ?? 'rev';
  const revLinkName = revLink?.name ?? '';
  const revLinkId = revLink?.identifier ?? '';
  const revLinkReplies =
    new URLSearchParams(location.search).get('replies') === '1';
  useEffect(() => {
    if (!revLinkName || !revLinkId) return;
    let alive = true;
    const open = (
      name: string,
      identifier: string,
      openReplies: boolean,
      showReply?: string
    ) =>
      setRevViewerRequest({
        people: [{ name, revs: [{ name, identifier, created: 0 }] }],
        startIdentifier: identifier,
        fromLink: true,
        openReplies,
        ...(showReply && { showReply }),
      });
    if (revLinkKind === 'rev-reply') {
      void fetchRevReply(revLinkName, revLinkId).then((reply) => {
        if (!alive) return;
        if (reply) {
          // The replies open at that reply, lit for a moment.
          open(reply.revName, reply.revIdentifier, true, revLinkId);
        } else {
          showError("This reply isn't available right now.");
          navigate('/', { replace: true });
        }
      });
    } else {
      open(revLinkName, revLinkId, revLinkReplies);
    }
    return () => {
      alive = false;
    };
  }, [
    revLinkKind,
    revLinkName,
    revLinkId,
    revLinkReplies,
    setRevViewerRequest,
    navigate,
  ]);

  // A SuperLike alert names the SuperLike; open the post or Rev it is on.
  const superLikeLink = parseSuperLikeLinkPath(location.pathname);
  const superLikeLinkName = superLikeLink?.name ?? '';
  const superLikeLinkId = superLikeLink?.identifier ?? '';
  useEffect(() => {
    // The Rev prefix needs the identifier tools, which come with Hub.
    if (!superLikeLinkName || !superLikeLinkId || !identifierOperations) return;
    let alive = true;
    void Promise.all([
      fetchSuperLikeTarget(superLikeLinkName, superLikeLinkId),
      revSearchPrefix(identifierOperations).catch(() => ''),
    ]).then(([target, revPrefix]) => {
      if (!alive) return;
      if (target) {
        navigate(superLikeTargetPath(target, revPrefix), { replace: true });
      } else {
        showError("This SuperLike isn't available right now.");
        navigate('/', { replace: true });
      }
    });
    return () => {
      alive = false;
    };
  }, [superLikeLinkName, superLikeLinkId, identifierOperations, navigate]);

  // qortal://APP/Torq/rev/new and GO's share sheet: the Rev editor.
  useRevComposeLink({
    pathname: location.pathname,
    navigate,
    authName: auth?.name,
    isLoadingUser: auth?.isLoadingUser,
  });
  // qortal://APP/Torq/standard: the Torq Standard guide over Home.
  useTorqStandardLink(location.pathname, navigate);

  // Determine which page we're on
  const isPostPage = !!params.postId && !!params.name;
  const isUserPage = !!params.userName && !params.postId;
  const isSearchPage = location.pathname.startsWith('/search');
  const isNotificationsPage = location.pathname === '/notifications';
  useUnreadNotificationDot(isNotificationsPage);
  const isBlockedUsersPage = location.pathname === '/blocked';
  const isSettingsPage = location.pathname === '/settings';
  const isBookmarksPage = location.pathname === '/bookmarks';
  const manageOwnedSubscriptions = isManageOwnedSubscriptionsSearch(
    location.search
  );
  const isGroupsPage =
    location.pathname === '/groups' &&
    (subscriptionsEnabled || manageOwnedSubscriptions);
  // A transaction's or a trade's page, from a chain card or link.
  const chainLink = useMemo(
    () => chainLinkFromPath(location.pathname),
    [location.pathname]
  );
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
  // Tabs of one profile are one page, and so are Discover's: changing tab
  // must not rebuild it.
  const pageKey =
    profileBasePath(location.pathname) ??
    (isSearchPage ? '/search' : location.pathname);
  const isFeedPage =
    !isPostPage &&
    !isUserPage &&
    !isSearchPage &&
    !isNotificationsPage &&
    !isBlockedUsersPage &&
    !isSettingsPage &&
    !isBookmarksPage &&
    !isGroupsPage &&
    !chainLink;
  // Home uncovered by a page swiped away fades in, as other pages do.
  const feedRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (isFeedPage) playBackSwipeArrival(feedRef.current);
  }, [isFeedPage]);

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
      if (location.pathname === '/') {
        refreshHome();
      } else {
        refreshOnHomeRef.current = true;
        navigate('/');
      }
    } else if (page === 'profile') {
      // Navigate to current user's profile
      if (auth?.name) {
        go(`/user/${auth.name}`);
      }
    } else if (page === 'search') {
      go('/search/creators');
    } else if (page === 'notifications') {
      // Like every side bar row, the one already open stays on its page.
      go('/notifications');
      if (isPhoneWidth()) {
        scrollPageToTop();
        window.requestAnimationFrame(() => scrollPageToTop());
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
    const userRevsPattern = /^\/user\/[^/]+\/revs$/;
    const userFollowersPattern = /^\/user\/[^/]+\/followers$/;
    const userFollowingPattern = /^\/user\/[^/]+\/following$/;
    const userGroupPostsPattern = /^\/user\/[^/]+\/group-posts$/;
    const searchPagePattern = /^\/search\/(creators|users|hashtags)/;
    const notificationsPagePattern = /^\/notifications$/;
    const bookmarksPagePattern = /^\/bookmarks$/;
    const settingsPagePattern = /^\/settings$/;
    const blockedPagePattern = /^\/blocked$/;
    const addGroupPagePattern = /^\/add-group$/;
    const chainPagePattern = /^\/(?:tx|trade|block)\/[^/]+$/;
    const canGoBack =
      previousPathRef.current &&
      (postPagePattern.test(previousPathRef.current) ||
        userPagePattern.test(previousPathRef.current) ||
        userRepliesPattern.test(previousPathRef.current) ||
        userLikesPattern.test(previousPathRef.current) ||
        userRevsPattern.test(previousPathRef.current) ||
        userFollowersPattern.test(previousPathRef.current) ||
        userFollowingPattern.test(previousPathRef.current) ||
        userGroupPostsPattern.test(previousPathRef.current) ||
        searchPagePattern.test(previousPathRef.current) ||
        notificationsPagePattern.test(previousPathRef.current) ||
        bookmarksPagePattern.test(previousPathRef.current) ||
        settingsPagePattern.test(previousPathRef.current) ||
        blockedPagePattern.test(previousPathRef.current) ||
        addGroupPagePattern.test(previousPathRef.current) ||
        chainPagePattern.test(previousPathRef.current));

    if (canGoBack) {
      // Go back in history if we came from another post, user page (any tab), or search page
      navigate(-1);
    } else {
      // Otherwise, go to home
      navigate('/');
    }
  }, [navigate]);

  const closeComposer = () => {
    setIsPostModalOpen(false);
    setEditingPost(null);
    setReplyingToPost(null);
  };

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
        throw new FriendlyError('Sign in with a Qortal name to post.');
      }

      // A Rev post is never a repost, whatever links its words hold.
      const isRevPost = Boolean(content.revs?.length);
      const quotedPost = isRevPost
        ? null
        : content.quotedPost ||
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
          throw new FriendlyError('Reply must contain text, media, or a poll');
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
          layout: content.layout,
          media: content.media,
          poll: content.poll,
        });
        setOptimisticReplies((list) => addOptimisticReply(list, optimistic));
        setIsPostModalHidden(true);

        try {
          // In a conversation a post brought in: into the item's thread.
          const carried = replyingToPost.groupId
            ? null
            : await publishCarriedReply({
                parentId: optimistic.parentId,
                userName: auth.name,
                content: { ...content, quotedPost },
              });
          const identifier =
            carried ??
            (await publishReply({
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
              layout: content.layout,
            }));
          setOptimisticReplies((list) =>
            confirmOptimisticReply(list, optimistic.id, identifier)
          );
        } catch (error) {
          setOptimisticReplies((list) =>
            removeOptimisticReply(list, optimistic.id)
          );
          throw error;
        }

        setIsPostModalOpen(false);
        setReplyingToPost(null);
        showSuccess('Reply published');
      } else if (editingPost) {
        // Handle edit
        if (
          !content.text.trim() &&
          content.media.length === 0 &&
          !content.poll
        ) {
          throw new FriendlyError('Post must contain text, media, or a poll');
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
              layout: content.layout,
            }),
            { encryptedSource }
          )
        );
        setIsPostModalHidden(true);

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
            content.richTextAfter,
            content.layout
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

        setIsPostModalOpen(false);
        setEditingPost(null);
        showSuccess('Post updated');
      } else {
        // Handle new post
        if (
          !isRevPost &&
          shouldPublishAsRepost({
            quotedPost,
            text: content.text,
            hasMedia: content.media.length > 0,
            hasPoll: Boolean(content.poll),
            plainLinks: content.plainLinks,
          })
        ) {
          if (!quotedPost) {
            throw new FriendlyError('Post must contain text, media, or a poll');
          }

          setIsPublishing(true);
          loadId = showLoading('Reposting...');

          const original = await fetchPost(
            quotedPost.name,
            quotedPost.identifier
          );
          if (!original) {
            throw new FriendlyError("Couldn't find that post to repost.");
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
          showSuccess('Reposted');
          return;
        }

        if (
          !content.text.trim() &&
          content.media.length === 0 &&
          !content.poll &&
          !isRevPost
        ) {
          throw new FriendlyError('Post must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Publishing your post...');

        await publishPost({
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
          layout: content.layout,
          revs: content.revs,
          conversation: content.groupId ? undefined : content.conversation,
        });

        setIsPostModalOpen(false);
        showSuccess(
          isRevPost
            ? content.revs!.length > 1
              ? 'Your Revs are in the feed'
              : 'Your Rev is in the feed'
            : 'Post published'
        );
      }
    } catch (error) {
      showFailure(
        error,
        replyingToPost
          ? "Couldn't send your reply. Try again."
          : editingPost
            ? "Couldn't update your post. Try again."
            : "Couldn't publish your post. Try again.",
        'Post'
      );
      // Re-throw the error so the form knows not to clear
      throw error;
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
      publishingRef.current = false;
      setIsPublishing(false);
      setIsPostModalHidden(false);
    }
  };

  const setOptimisticReposts = useSetAtom(optimisticRepostsAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const setRemovedResources = useSetAtom(removedResourcesAtom);
  const toggleLike = useToggleLike();
  // Settles once Hub has answered, so the Rev viewer can wait for it.
  const handleLike = useStableCallback(
    async (postId: string, isLiked: boolean) => {
      await toggleLike(postId, isLiked);
    }
  );

  const handleRetweet = useStableCallback(
    async (postId: string, post?: PostData) => {
      if (!post) {
        console.error('Post data is required for reposting');
        return;
      }

      // Check if user is trying to repost their own content
      if (auth?.name === post.qortalMetadata.name) {
        showError("You can't repost your own post.");
        return;
      }

      // Repost as it is, or quote it with words of your own over it.
      const quoteName =
        post.data?.repostMetadata?.originalPostName || post.qortalMetadata.name;
      const quoteIdentifier =
        post.data?.repostMetadata?.originalPostIdentifier || postId;
      setConfirmDialog({
        open: true,
        title: 'Repost this post?',
        message: `Repost @${quoteName}'s post to your followers, or quote it to add your own words above it.`,
        confirmText: 'Repost',
        secondaryText: 'Quote',
        onSecondary: () => {
          setConfirmDialog((prev) => ({ ...prev, open: false }));
          setComposeSeed({
            quote: {
              url: buildTorqPostLink(quoteName, quoteIdentifier),
              name: quoteName,
              identifier: quoteIdentifier,
            },
          });
        },
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, open: false }));

          let loadId: string | undefined;

          try {
            const userName = auth?.name;
            if (!userName) {
              throw new FriendlyError('Sign in with a Qortal name to repost.');
            }

            loadId = showLoading('Reposting...');

            const publishedRepostId = await publishRepost({
              identifierOperations,
              addNewResources: lists.addNewResources,
              userName,
              originalPost: post,
            });
            const repostedId =
              post.data?.repostMetadata?.originalPostIdentifier || postId;
            setOptimisticReposts((current) =>
              setOptimisticRepost(current, {
                postId: repostedId,
                userName,
                reposted: true,
                resource: { name: userName, identifier: publishedRepostId },
              })
            );

            showSuccess('Reposted');
          } catch (error) {
            showFailure(error, "Couldn't repost. Try again.", 'Repost');
          } finally {
            if (loadId) {
              dismissToast(loadId);
            }
          }
        },
      });
    }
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
        throw new FriendlyError('Sign in with a Qortal name to reply.');
      }

      if (
        !content.text.trim() &&
        content.media.length === 0 &&
        !content.poll &&
        !content.quotedPost
      ) {
        throw new FriendlyError('Reply must contain text, media, or a poll');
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
        layout: content.layout,
        media: content.media,
        poll: content.poll,
      });
      setOptimisticReplies((list) => addOptimisticReply(list, optimistic));

      try {
        // In a conversation a post brought in: into the item's thread.
        const carried = groupId
          ? null
          : await publishCarriedReply({
              parentId: postId,
              userName: auth.name,
              content,
            });
        const identifier =
          carried ??
          (await publishReply({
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
            layout: content.layout,
          }));
        setOptimisticReplies((list) =>
          confirmOptimisticReply(list, optimistic.id, identifier)
        );
      } catch (error) {
        setOptimisticReplies((list) =>
          removeOptimisticReply(list, optimistic.id)
        );
        throw error;
      }

      showSuccess('Reply published');
    } catch (error) {
      showFailure(error, "Couldn't send your reply. Try again.", 'Reply');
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
        if (!postId || !postName) {
          showError("Couldn't copy the link: this post has no address yet.");
          return;
        }
        const postUrl = buildSharedPostLink(postName, postId, {
          name: parentName,
          identifier: parentId,
        });
        await copyToClipboard(postUrl);
        showSuccess('Link copied to clipboard!');
      } catch (error) {
        showFailure(error, "Couldn't copy the link. Try again.", 'Copy link');
      }
    },
    []
  );

  const handleEdit = useStableCallback(
    async (postId: string, post: PostData) => {
      const overlay =
        jotai.get(optimisticEditsAtom)[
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
          showFailure(
            error,
            "Couldn't open this post to edit it. You may no longer be in its group.",
            'Edit post'
          );
          return;
        }
      } else {
        // Non-encrypted post
        setEditingPost({ id: postId, post });
      }
      setIsPostModalOpen(true);
    }
  );

  const handleDelete = useStableCallback(async (post: PostData) => {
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

          const pinnedBy =
            auth?.name &&
            pinnedByUser[auth.name]?.pin?.postIdentifier ===
              post.qortalMetadata.identifier
              ? auth.name
              : null;
          // The pin goes in the same approval, so it can't outlive the post.
          const pin: QortalMetadata[] = pinnedBy
            ? [
                {
                  name: pinnedBy,
                  service: 'DOCUMENT',
                  identifier: await buildPinIdentifier(identifierOperations),
                } as QortalMetadata,
              ]
            : [];

          const { mediaKept } = await deletePost(
            post.qortalMetadata,
            post.data,
            lists.deleteResource,
            undefined,
            pin
          );

          showSuccess(
            mediaKept
              ? "Post deleted. Its videos and files are still on QDN: Torq couldn't open the post to find them."
              : 'Post deleted'
          );

          if (pinnedBy) {
            setPinnedByUser((prev) => ({
              ...prev,
              [pinnedBy]: { pin: null, fetched: true },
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
          if (!isHubDecline(error)) {
            recordError(error, 'Delete post');
            showError("Couldn't delete the post. Try again.");
          }
        } finally {
          if (loadId) {
            dismissToast(loadId);
          }
        }
      },
    });
  });

  const handlePin = useStableCallback(
    async (postId: string, postName: string) => {
      if (!auth?.name) {
        showError('Sign in with a Qortal name to pin a post.');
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
        showFailure(
          error,
          isUnpinning
            ? "Couldn't unpin the post. Try again."
            : "Couldn't pin the post. Try again.",
          'Pin post'
        );
      } finally {
        if (loadId) {
          dismissToast(loadId);
        }
      }
    }
  );

  const handlePostClick = useStableCallback(
    (postId: string, postName: string, focusReplyId?: string) => {
      if (isFeedPage) rememberFeedScroll();
      const hash = focusReplyId
        ? `/reply/${encodeURIComponent(focusReplyId)}`
        : '';
      navigate(`/post/${postName}/${postId}${hash}`);
    }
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

  const handleFollow = useStableCallback(async (targetUserName: string) => {
    if (!auth?.name) {
      showError('Sign in with a Qortal name to follow people.');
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
      showFailure(
        error,
        `Couldn't follow ${targetUserName}. Try again.`,
        'Follow'
      );
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
    }
  });

  const handleUnfollow = useStableCallback(async (targetUserName: string) => {
    if (!auth?.name) {
      showError('Sign in with a Qortal name to unfollow people.');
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
      showFailure(
        error,
        `Couldn't unfollow ${targetUserName}. Try again.`,
        'Unfollow'
      );
    } finally {
      if (loadId) {
        dismissToast(loadId);
      }
    }
  });

  // Cards in posts (a Q-Tube channel) follow the same way.
  const setFollowActions = useSetAtom(followActionsAtom);
  const followViewer = auth?.name || '';
  useEffect(() => {
    setFollowActions(
      followViewer
        ? {
            viewer: followViewer,
            follow: handleFollow,
            unfollow: handleUnfollow,
          }
        : null
    );
    return () => setFollowActions(null);
  }, [followViewer, handleFollow, handleUnfollow, setFollowActions]);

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
                              : !isPostPage && !isUserPage && !chainLink
                                ? 'home'
                                : undefined
                }
              />
            </RenderBoundary>
          </PanelAnchor>
        </LeftSection>

        <CenterSection>
          {/* Keep the loaded feed mounted. Leaving it unmounts the list and a refetch can drop the newest posts. */}
          <FeedSlot ref={feedRef} hidden={!isFeedPage}>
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
          </FeedSlot>
          {/* Always here, so a page still loading its file leaves the one
              before it on screen until it can show (the router's changes
              are transitions). */}
          <Suspense fallback={<PageWaiting />}>
            {isFeedPage ? null : (
              // On a phone a swipe to the right, or in from the right edge,
              // goes back, as the round Back button does.
              <SwipeBackPage
                key={pageKey}
                enabled={phoneLayout}
                onBack={handleBackToHome}
              >
                <RenderBoundary
                  resetKey={location.pathname}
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
                  ) : chainLink ? (
                    <ChainPage
                      link={chainLink}
                      onBack={handleBackToHome}
                      onUserClick={handleUserClick}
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
              </SwipeBackPage>
            )}
          </Suspense>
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

      {/* A composer that breaks closes, so Post, Reply and Edit open a new
          one; one missing because Torq was published again says so first. */}
      {isPostModalOpen && (
        <RenderBoundary
          quiet
          onError={(error) => {
            if (isStaleChunkError(error)) return;
            // A post's or reply's draft waits for the next composer.
            showError(
              editingPost
                ? 'Something went wrong. Try again.'
                : 'Something went wrong. Your draft is kept.'
            );
            closeComposer();
          }}
          onDismiss={closeComposer}
        >
          <NewPostModal
            open={isPostModalOpen}
            hidden={isPostModalHidden}
            onClose={closeComposer}
            onReopen={
              editingPost
                ? undefined
                : replyingToPost
                  ? () =>
                      handleReply(
                        replyingToPost.id,
                        replyingToPost.name,
                        replyingToPost.groupId
                      )
                  : handleTweet
            }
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
            initialLayout={
              editingPost?.decryptedContent?.layout ||
              editingPost?.post.data.layout
            }
            initialCards={editingPost ? undefined : composeSeed?.cards}
            initialQuotedPost={editingPost ? undefined : composeSeed?.quote}
            initialRevs={editingRevs ?? composeSeed?.revs}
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
                        )
                          // A Rev post's videos stay with its Revs.
                          .filter((video) => video?.source !== 'rev')
                          .map((video) =>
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
                    // GIFs and files linked only in the text count too. The
                    // editor strips those links, so without a tile they were
                    // invisible and lost on save.
                    ...gifsFromPostSources({
                      gifs:
                        editingPost.decryptedContent?.gifs ||
                        editingPost.post.data.gifs,
                      text:
                        editingPost.decryptedContent?.text ||
                        editingPost.post.data.text,
                    }).map((gif) => createLibraryGifAttachment(gif)),
                    // Linked QDN pictures (Q-MEME memes) come back as tiles
                    // too, unless the author kept the link as text.
                    ...findQdnImageEmbeds(
                      editingPost.decryptedContent?.text ||
                        editingPost.post.data.text ||
                        ''
                    )
                      .filter(
                        (embed) =>
                          !isPlainQortalLink(
                            embed.link,
                            editingPost.decryptedContent?.plainLinks ||
                              editingPost.post.data.plainLinks
                          ) && !isRevPostPhoto(editingRevs ?? [], embed)
                      )
                      .map((embed) => createQdnImageAttachment(embed)),
                    ...attachmentsFromPostSources({
                      attachments:
                        editingPost.decryptedContent?.attachments ||
                        editingPost.post.data.attachments,
                      text:
                        editingPost.decryptedContent?.text ||
                        editingPost.post.data.text,
                      richText:
                        editingPost.decryptedContent?.richText ||
                        editingPost.post.data.richText,
                    }).map((attachment) =>
                      createLinkedAttachmentMedia(attachment)
                    ),
                  ]
                : composeSeed?.media || []
            }
            isEditing={!!editingPost}
            isReplying={!!replyingToPost}
            replyToUsername={replyingToPost?.name}
            replyToIdentifier={replyingToPost?.id}
            editingPostGroupId={editingPost?.post.data.groupId}
            replyingToGroupId={replyingToPost?.groupId}
            initialGroupId={
              editingPost || replyingToPost ? undefined : composeSeed?.groupId
            }
          />
        </RenderBoundary>
      )}

      <RevLayers name={auth?.name} />

      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        secondaryText={confirmDialog.secondaryText}
        onSecondary={confirmDialog.onSecondary}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
      />

      {phoneLayout ? null : (
        <RenderBoundary quiet>
          <DesktopScrollToTop />
        </RenderBoundary>
      )}

      {/* The round phone buttons stay mounted, so they always animate. */}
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
                        : !isPostPage && !isUserPage && !chainLink
                          ? 'home'
                          : undefined
          }
          onNavigate={handleNavigate}
          onTweet={handleTweet}
          forceHidden={isFeedPage && isInputFocused}
          showBackButton={!isFeedPage}
          onBack={handleBackToHome}
          routeKey={location.key}
        />
      </RenderBoundary>

      <BackgroundVideoHost />

      {/* The Torq Standard guide, from Settings, a card or its link. */}
      <RenderBoundary quiet>
        <TorqStandardHost />
      </RenderBoundary>

      <DraftUndoToast />

      {/* Offers to save new settings and bookmarks to QDN. */}
      <RenderBoundary quiet>
        <BackupOfferBanner />
      </RenderBoundary>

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
