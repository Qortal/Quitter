import { styled } from '@mui/system';
import { appGlow, appSurface, headerFill } from '../styles/theme/theme';
import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Fab, Zoom } from '@mui/material';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import { Feed } from './Feed';
import { BookmarksPage } from './BookmarksPage';
import { useBookmarksList } from '../hooks/useBookmarks';
import { PostPage } from './PostPage';
import { UserFeed } from './UserFeed';
import { SearchPage } from './SearchPage';
import { NotificationsPage } from './NotificationsPage';
import { BlockedUsersPage } from './BlockedUsersPage';
import { SettingsPage } from './SettingsPage';
import { GroupsPage } from './GroupsPage';
import { Sidebar, RightSidebar } from './Sidebar';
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
import type { PostPoll } from '../utils/polls';
import {
  findTorqPostLinks,
  findVideoSourceUrl,
  shouldPublishAsRepost,
  stripQuitterCompatLinks,
} from '../utils/quitterCompat';
import { buildPublishedPostLink } from '../utils/hubLocation';
import { useFollowsList } from '../hooks/useFollowsList';
import { useNotifications } from '../hooks/useNotifications';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useGroupOwnerNames } from '../hooks/useGroupOwnerNames';
import { useAtom, useSetAtom } from 'jotai';
import { followedUsersAtom } from '../state/global/follows';
import { pinnedPostsByUserAtom } from '../state/global/pins';
import { pinPost, unpinPost } from '../utils/pinQdn';
import { usePinnedPostRef } from '../hooks/usePinnedPost';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  removeOptimisticReply,
  optimisticRepliesAtom,
} from '../state/global/optimisticReplies';
import { ConfirmDialog } from './ConfirmDialog';
import {
  handleFollowUser,
  handleUnfollowUser,
} from '../utils/followingHelpers';
import { DISABLE_SUBSCRIPTIONS } from '../constants/qdn';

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
  const base64 = image.src;
  // Create data URL from base64
  const dataUrl = `data:image/jpeg;base64,${base64}`;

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
  minHeight: '100vh',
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

const MainContent = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  flex: 1,
  maxWidth: '1280px',
  margin: '0 auto',
  width: '100%',
  position: 'relative',
  zIndex: 1,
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

const LeftSection = styled('div')(({ theme }) => ({
  flexShrink: 0,
  borderRight: `1px solid ${theme.palette.divider}`,
  backgroundColor: headerFill(theme, 'chromeMuted'),
  backdropFilter: 'blur(10px)',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const CenterSection = styled('div')(({ theme }) => ({
  flex: 1,
  minWidth: 0,
  maxWidth: '650px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
  // Add bottom padding on mobile to account for bottom navigation
  '@media (max-width: 1000px)': {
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

const RightSection = styled('div')(({ theme }) => ({
  flexShrink: 0,
  borderLeft: `1px solid ${theme.palette.divider}`,
  backgroundColor: headerFill(theme, 'chromeMuted'),
  backdropFilter: 'blur(10px)',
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
      transform: visible ? 'scale(1)' : 'scale(0)',
      opacity: visible ? 1 : 0,
      transition: 'transform 0.3s ease-in-out, opacity 0.3s ease-in-out',
      '&:hover': {
        backgroundColor: theme.palette.primary.dark,
        transform: visible ? 'scale(1.05)' : 'scale(0)',
        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.25)',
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
  const { publishMultipleResources } = usePublish();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{
    name?: string;
    postId?: string;
    userName?: string;
  }>();
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [editingPost, setEditingPost] = useState<{
    id: string;
    post: PostData;
    decryptedContent?: {
      text: string;
      images?: any[];
      videos?: any[];
      gifs?: PostLibraryGif[];
      poll?: PostPoll;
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
    if (DISABLE_SUBSCRIPTIONS && location.pathname === '/groups') {
      navigate('/', { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (auth?.name && !hasBlockedNamesFetched) {
      refetchBlockedNames();
    }
  }, [auth?.name, hasBlockedNamesFetched, refetchBlockedNames]);

  const setFollowedUsers = useSetAtom(followedUsersAtom);
  const setOptimisticReplies = useSetAtom(optimisticRepliesAtom);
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

  // Scroll detection for scroll-to-top button
  // Handle scroll for "scroll to top" button and mobile nav visibility
  useEffect(() => {
    let scrollTimeout: number;

    const updateScrollState = () => {
      const currentScrollY = window.scrollY;
      const scrollDiff = currentScrollY - lastScrollY.current;

      // Show button when scrolled down more than 400px
      setShowScrollTop(currentScrollY > 400);

      // Mobile nav visibility logic - Twitter-style behavior
      if (window.innerWidth <= 1000) {
        // Only update if scrolled more than 5px to avoid jitter
        if (Math.abs(scrollDiff) > 5) {
          if (scrollDiff > 0 && currentScrollY > 100) {
            // Scrolling down - hide nav
            setMobileNavVisible(false);
          } else if (scrollDiff < 0) {
            // Scrolling up - show nav
            setMobileNavVisible(true);
          }
        }

        lastScrollY.current = currentScrollY;
      } else {
        // Always show on desktop
        if (!mobileNavVisible) {
          setMobileNavVisible(true);
        }
      }

      scrollTicking.current = false;
    };

    const handleScroll = () => {
      // Throttle using requestAnimationFrame for better performance
      if (!scrollTicking.current) {
        window.requestAnimationFrame(() => {
          updateScrollState();
        });
        scrollTicking.current = true;
      }

      // Reset visibility if user stops scrolling at the top
      clearTimeout(scrollTimeout);
      scrollTimeout = window.setTimeout(() => {
        if (window.scrollY < 100 && window.innerWidth <= 1000) {
          setMobileNavVisible(true);
        }
      }, 150);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      clearTimeout(scrollTimeout);
    };
  }, [mobileNavVisible]);

  const handleScrollToTop = useCallback(() => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }, []);

  // Determine which page we're on
  const isPostPage = !!params.postId && !!params.name;
  const isUserPage = !!params.userName && !params.postId;
  const isSearchPage = location.pathname.startsWith('/search');
  const isNotificationsPage = location.pathname === '/notifications';
  const isBlockedUsersPage = location.pathname === '/blocked';
  const isSettingsPage = location.pathname === '/settings';
  const isBookmarksPage = location.pathname === '/bookmarks';
  const isGroupsPage =
    !DISABLE_SUBSCRIPTIONS && location.pathname === '/groups';
  const isOwnProfile = isUserPage && params.userName === auth?.name;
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
    if (page === 'home') {
      navigate('/');
    } else if (page === 'profile') {
      // Navigate to current user's profile
      if (auth?.name) {
        navigate(`/user/${auth.name}`);
      }
    } else if (page === 'search') {
      navigate('/search/users');
    } else if (page === 'notifications') {
      navigate('/notifications');
    } else if (page === 'bookmarks') {
      navigate('/bookmarks');
    } else if (page === 'settings') {
      navigate('/settings');
    } else if (page === 'blocked') {
      navigate('/blocked');
    } else if (!DISABLE_SUBSCRIPTIONS && page === 'groups') {
      navigate('/groups');
    }
  };

  const handleBackToHome = useCallback(() => {
    // Check if the previous path was a post page, user page, search page, or any user tab page
    const postPagePattern = /^\/post\/[^/]+\/[^/]+$/;
    const userPagePattern = /^\/user\/[^/]+$/;
    const userRepliesPattern = /^\/user\/[^/]+\/replies$/;
    const userFollowersPattern = /^\/user\/[^/]+\/followers$/;
    const userFollowingPattern = /^\/user\/[^/]+\/following$/;
    const searchPagePattern = /^\/search\/(users|hashtags)/;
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
    setIsPostModalOpen(true);
  };

  const handleNewPost = async (content: PostContent) => {
    if (isPublishing) return; // Prevent duplicate submissions

    let loadId: string | undefined;

    try {
      if (!auth?.name) {
        showError('A Qortal name is required to publish');
        throw new Error('A Qortal name is required to publish');
      }

      const quotedPost =
        content.quotedPost || findTorqPostLinks(content.text)[0] || null;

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
          userName: auth.name,
          text: content.text,
          media: content.media,
          poll: content.poll,
        });
        setOptimisticReplies((list) => addOptimisticReply(list, optimistic));
        setIsPostModalOpen(false);
        setReplyingToPost(null);

        try {
          const identifier = await publishReply({
            text: content.text,
            media: content.media,
            identifierOperations,
            addNewResources: lists.addNewResources,
            userName: auth.name,
            replyToPostIdentifier: optimistic.parentId,
            replyToPostName: replyingToPost.name,
            publishMultipleResources,
            groupId: replyingToPost.groupId, // Pass groupId for encrypted replies
            poll: content.poll || undefined,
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
        if (!content.text.trim() && content.media.length === 0 && !content.poll) {
          showError('Post must contain text, media, or a poll');
          throw new Error('Post must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Updating your post...');

        await updatePost(
          auth.name,
          editingPost.id,
          content.text,
          identifierOperations,
          lists.updateNewResources,
          editingPost.post,
          publishMultipleResources,
          content.media,
          editingPost.decryptedContent, // Pass decrypted content for encrypted posts
          content.poll
        );

        showSuccess('Post updated successfully!');
        setIsPostModalOpen(false);
        setEditingPost(null);
      } else {
        // Handle new post
        if (
          shouldPublishAsRepost({
            quotedPost,
            text: content.text,
            hasMedia: content.media.length > 0,
            hasPoll: Boolean(content.poll),
          })
        ) {
          if (!quotedPost) {
            showError('Post must contain text, media, or a poll');
            throw new Error('Post must contain text, media, or a poll');
          }

          setIsPublishing(true);
          loadId = showLoading('Reposting...');

          const original = await fetchPost(quotedPost.name, quotedPost.identifier);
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

        if (!content.text.trim() && content.media.length === 0 && !content.poll) {
          showError('Post must contain text, media, or a poll');
          throw new Error('Post must contain text, media, or a poll');
        }

        setIsPublishing(true);
        loadId = showLoading('Publishing your post...');

        const identifier = await publishPost({
          text: content.text,
          media: content.media,
          identifierOperations,
          addNewResources: lists.addNewResources,
          userName: auth.name,
          publishMultipleResources,
          updateNewResources: lists.updateNewResources,
          groupId: content.groupId,
          poll: content.poll || undefined,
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
      setIsPublishing(false);
    }
  };

  const handleLike = useCallback(
    async (postId: string, isLiked: boolean) => {
      if (!auth?.name) {
        showError('You must be logged in to like a post');
        return;
      }

      let loadId: string | undefined;

      try {
        if (isLiked) {
          // Unlike the post
          loadId = showLoading('Unliking post...');
          await unlikePost(
            postId,
            identifierOperations,
            auth.name,
            lists.deleteResource
          );
          showSuccess('Post unliked');
        } else {
          // Like the post
          loadId = showLoading('Liking post...');
          await likePost(
            postId,
            identifierOperations,
            auth.name,
            lists.addNewResources
          );
          showSuccess('Post liked');
        }
      } catch (error) {
        console.error('Error liking/unliking post:', error);
        showError(
          error instanceof Error
            ? error.message
            : 'Failed to like/unlike post. Please try again.'
        );
      } finally {
        if (loadId) {
          dismissToast(loadId);
        }
      }
    },
    [auth, identifierOperations, lists.deleteResource, lists.addNewResources]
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

            await publishRepost({
              identifierOperations,
              addNewResources: lists.addNewResources,
              userName: auth.name,
              originalPost: post,
            });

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
    [auth?.name, identifierOperations, lists.addNewResources]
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
    if (isPublishing) return; // Prevent duplicate submissions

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
        userName: auth.name,
        text: content.text,
        media: content.media,
        poll: content.poll,
      });
      setOptimisticReplies((list) => addOptimisticReply(list, optimistic));

      try {
        const identifier = await publishReply({
          text: content.text,
          media: content.media,
          identifierOperations,
          addNewResources: lists.addNewResources,
          userName: auth.name,
          replyToPostIdentifier: postId,
          replyToPostName: postName,
          publishMultipleResources,
          groupId, // Pass groupId for encrypted replies
          poll: content.poll || undefined,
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
      setIsPublishing(false);
    }
  };

  const handleShare = useCallback(async (postId: string, postName: string) => {
    try {
      if (!postId) {
        showError('Failed to copy link. Please try again. Missing post ID.');
        return;
      }
      if (!postName) {
        showError('Failed to copy link. Please try again. Missing post name.');
        return;
      }
      const postUrl = buildPublishedPostLink(postName, postId);
      await copyToClipboard(postUrl);
      showSuccess('Link copied to clipboard!');
    } catch (error) {
      console.error('Error copying to clipboard:', error);
      showError('Failed to copy link. Please try again.');
    }
  }, []);

  const handleEdit = useCallback(
    async (postId: string, post: PostData) => {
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
    [showError]
  );

  const handleDelete = useCallback(
    async (post: PostData) => {
      // Check if post has videos
      const hasVideos = post.data?.videos && post.data.videos.length > 0;

      // Confirm before deleting
      setConfirmDialog({
        open: true,
        title: 'Delete this post?',
        message: hasVideos
          ? 'Are you sure you want to delete this post? This action cannot be undone.\n\nNote: Videos will not be deleted. To delete videos, please use the Q-Tube app.'
          : 'Are you sure you want to delete this post? This action cannot be undone.',
        confirmText: 'Delete',
        onConfirm: async () => {
          setConfirmDialog((prev) => ({ ...prev, open: false }));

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

            // TODO: Refresh the feed or remove the post optimistically
          } catch (error) {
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
    [auth, identifierOperations, lists.deleteResource, pinnedByUser, setPinnedByUser]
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
      const nextPin = isUnpinning
        ? null
        : { postIdentifier: postId, postName };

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
          await pinPost(
            postId,
            postName,
            currentName,
            identifierOperations
          );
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
    (postId: string, postName: string) => {
      navigate(`/post/${postName}/${postId}`);
    },
    [navigate]
  );

  const handleUserClick = useCallback(
    (userName: string) => {
      navigate(`/user/${userName}`);
    },
    [navigate]
  );

  const handleTrendClick = (trend: string) => {
    // Navigate to hashtag search page with hashtag query
    const hashtag = trend.startsWith('#') ? trend.substring(1) : trend;
    navigate(`/search/hashtags?q=${encodeURIComponent(hashtag)}`);
  };

  const handleHashtagClick = useCallback(
    (hashtag: string) => {
      // Navigate to hashtag search page with hashtag query
      navigate(`/search/hashtags?q=${encodeURIComponent(hashtag)}`);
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
      <MainContent>
        <LeftSection>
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
        </LeftSection>

        <CenterSection>
          {isPostPage && params.postId && params.name ? (
            <PostPage
              postId={params.postId}
              postName={params.name}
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
          ) : (
            <Feed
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
          )}
        </CenterSection>

        <RightSection>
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
        </RightSection>
      </MainContent>

      {isPostModalOpen && (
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
                    }
                  )
                : undefined
            }
            initialPoll={
              editingPost?.decryptedContent?.poll ||
              editingPost?.post.data.poll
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
                  ]
                : []
            }
            isEditing={!!editingPost}
            isReplying={!!replyingToPost}
            replyToUsername={replyingToPost?.name}
            editingPostGroupId={editingPost?.post.data.groupId}
            replyingToGroupId={replyingToPost?.groupId}
          />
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
      <Zoom in={showScrollTop}>
        <ScrollToTopButton
          size="medium"
          onClick={handleScrollToTop}
          aria-label="scroll to top"
          visible={mobileNavVisible}
        >
          <KeyboardArrowUpIcon />
        </ScrollToTopButton>
      </Zoom>

      {/* Mobile Navigation - hide only when on feed page with input focused */}
      {!(isFeedPage && isInputFocused) && (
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
        />
      )}

      {/* Notification Snackbar */}
      <NotificationSnackbar
        onNotificationClick={() => {
          navigate('/notifications');
        }}
      />
    </AppContainer>
  );
}
