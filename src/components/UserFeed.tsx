import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import {
  Typography,
  IconButton,
  Avatar,
  Button,
  CircularProgress,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import BlockIcon from '@mui/icons-material/Block';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { useCallback, useMemo, useState, useEffect, useLayoutEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
} from 'qapp-core';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { QortalDisplayName } from './QortalDisplayName';
import { HiddenUserNotice } from './HiddenUserNotice';
import {
  ENTITY_POST,
  ENTITY_ROOT,
  ENTITY_REPLY,
  LIST_POSTS_FEED,
  GROUP_PRIVATE,
} from '../constants/qdn';
import { useIsFollowing } from '../hooks/useIsFollowing';
import { useFollowerCount } from '../hooks/useFollowerCount';
import { useProfileSubscriptions } from '../hooks/useProfileSubscriptions';
import { LoaderState, LoaderItem } from './LoaderState';
import { HiddenPostRow } from './HiddenPostRow';
import { FollowersList } from './FollowersList';
import { UserFollowingList } from './UserFollowingList';
import { useFollowingList } from '../hooks/useFollowingList';
import { useFetchProfile } from '../hooks/useFetchProfile';
import { useNameExists } from '../hooks/useNameExists';
import { EditProfileModal } from './EditProfileModal';
import EditIcon from '@mui/icons-material/Edit';
import { useBlockedNames as useBlockedNamesQapp } from 'qapp-core';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useAtom, useAtomValue } from 'jotai';
import { userNamesAtom } from '../state/global/userNames';
import { isPublicNodeAtom } from '../state/global/system';
import {
  hiddenUsersAtom,
  subscriptionsEnabledAtom,
} from '../state/global/settings';
import { ProfileSubscribeButtons } from './ProfileSubscribeButtons';
import { isHiddenUser, removeHiddenUser } from '../utils/contentFilters';
import {
  concealHiddenPublisher,
  revealHiddenPublisher,
} from '../utils/hiddenFeed';
import { usePinnedPost } from '../hooks/usePinnedPost';
import { BioText } from './BioText';
import { ProfileAvatarButton } from './ProfileAvatarButton';
import { ProfileLikes } from './ProfileLikes';
import { qortalAvatarUrl } from '../utils/mentionSearch';
import { useLoadedAvatar } from '../utils/loadedAvatar';

function profileTabLabel(activeTab: string): string {
  if (activeTab === 'replies') return 'Replies';
  if (activeTab === 'likes') return 'Likes';
  if (activeTab === 'followers') return 'Followers';
  if (activeTab === 'following') return 'Following';
  if (activeTab === 'group-posts') return 'Sub Posts';
  return 'Posts';
}

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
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
  alignItems: 'center',
  gap: theme.spacing(2.5),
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

const UserInfo = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: theme.spacing(1.5),
  padding: theme.spacing(3),
  borderBottom: `1px solid ${theme.palette.divider}`,
  position: 'relative',
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(2),
    gap: theme.spacing(1.5),
  },
}));

const ProfileTop = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'flex-start',
  gap: theme.spacing(2),
  width: '100%',
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
}));

const ProfileMain = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.5),
  flex: 1,
  minWidth: 0,
}));

const OwnActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  alignSelf: 'stretch',
  flexShrink: 0,
  gap: theme.spacing(1),
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    alignSelf: 'auto',
    width: '100%',
    '& [data-testid="profile-subscribe-control"]': {
      position: 'absolute',
      top: theme.spacing(2),
      right: theme.spacing(2),
      width: 'auto',
      maxWidth: '46%',
    },
    '& [data-testid="profile-subscribe-control"] .MuiButton-root': {
      flex: '0 0 auto',
      width: 'auto',
      minWidth: 0,
      padding: '4px 10px',
      fontSize: '0.75rem',
    },
  },
}));

const ProfileBio = styled('div')(({ theme }) => ({
  width: '100%',
  fontSize: '0.875rem',
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
  wordBreak: 'normal',
  [theme.breakpoints.down('sm')]: {
    fontSize: '0.875rem',
  },
}));

const UserInfoContent = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'flex-start',
  gap: '16px',
  flex: 1,
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    gap: '12px',
  },
}));

const ButtonContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1),
  alignItems: 'flex-end',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
    width: '100%',
    '& > button': {
      width: '100%',
    },
  },
}));

const FollowRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: theme.spacing(1),
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
    width: '100%',
    '& > button, & > [data-testid="profile-subscribe-control"]': {
      width: '100%',
    },
  },
}));

const FollowButton = styled(Button)(({ theme }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
  minWidth: '120px',
  transition: 'all 0.2s ease',
  '&:hover': {
    transform: 'scale(1.05)',
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    minWidth: 'auto',
    padding: theme.spacing(0.875, 2),
    fontSize: '0.875rem',
  },
}));

const BlockButton = styled(Button)<{ isBlocked?: boolean }>(
  ({ theme, isBlocked }) => ({
    borderRadius: '20px',
    textTransform: 'none',
    fontWeight: 700,
    padding: theme.spacing(1, 2.5),
    minWidth: '120px',
    transition: 'all 0.2s ease',
    borderColor: isBlocked
      ? theme.palette.success.main
      : theme.palette.error.main,
    color: isBlocked ? theme.palette.success.main : theme.palette.error.main,
    '&:hover': {
      transform: 'scale(1.05)',
      borderColor: isBlocked
        ? theme.palette.success.dark
        : theme.palette.error.dark,
      backgroundColor: isBlocked
        ? theme.palette.mode === 'dark'
          ? 'rgba(46, 125, 50, 0.1)'
          : 'rgba(46, 125, 50, 0.05)'
        : theme.palette.mode === 'dark'
          ? 'rgba(211, 47, 47, 0.1)'
          : 'rgba(211, 47, 47, 0.05)',
    },
    // Mobile adjustments
    [theme.breakpoints.down('sm')]: {
      minWidth: 'auto',
      padding: theme.spacing(0.875, 2),
      fontSize: '0.875rem',
    },
  })
);

const TabsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  borderBottom: `1px solid ${theme.palette.divider}`,
  position: 'sticky',
  top: 69,
  background: headerFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  zIndex: 9,
  flexWrap: 'nowrap',
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  WebkitOverflowScrolling: 'touch',
  '&::-webkit-scrollbar': {
    display: 'none',
  },
  [theme.breakpoints.down('sm')]: {
    top: 57,
  },
}));

const Tab = styled('button')<{ active?: boolean }>(({ theme, active }) => ({
  flex: 1,
  padding: theme.spacing(2),
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  fontSize: '15px',
  fontWeight: active ? 700 : 400,
  color: active ? theme.palette.text.primary : theme.palette.text.secondary,
  position: 'relative',
  transition: 'all 0.2s ease',
  whiteSpace: 'nowrap',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.03)'
        : 'rgba(0, 0, 0, 0.03)',
  },
  '&::after': {
    content: '""',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '4px',
    background: active
      ? `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`
      : 'transparent',
    borderRadius: '4px 4px 0 0',
    transition: 'all 0.2s ease',
  },
  '@media (max-width: 1000px)': {
    flex: '0 0 auto',
    minWidth: 'fit-content',
    padding: theme.spacing(1.5, 1.5),
    fontSize: '14px',
  },
}));

const UserAvatar = styled(Avatar)(({ theme }) => ({
  width: 80,
  height: 80,
  border: `3px solid ${theme.palette.primary.main}`,
  flexShrink: 0,
  transition: 'transform 0.2s ease',
  'button:hover &': {
    transform: 'scale(1.04)',
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    width: 64,
    height: 64,
    border: `2px solid ${theme.palette.primary.main}`,
  },
}));

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  padding: theme.spacing(2, 0),
  overflowAnchor: 'auto', // CSS scroll anchoring to prevent jumps during content loading
}));

const LoadingContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  padding: theme.spacing(4),
}));

const ErrorContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  textAlign: 'center',
  gap: theme.spacing(2),
}));

const ErrorIcon = styled('div')(({ theme }) => ({
  fontSize: '64px',
  marginBottom: theme.spacing(2),
}));

const HiddenVisitBanner = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: theme.spacing(1.5),
  margin: theme.spacing(2),
  padding: theme.spacing(1.5, 2),
  borderRadius: theme.spacing(1.5),
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.08)'
      : 'rgba(29, 155, 240, 0.06)',
}));

interface UserFeedProps {
  userName: string;
  onBack?: () => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  pinnedPostIds?: Set<string>;
  onFollow?: (targetUserName: string) => void;
  onUnfollow?: (targetUserName: string) => void;
}

export function UserFeed({
  userName,
  onBack = () => {},
  onLike = () => {},
  onRetweet = () => {},
  onReply = () => {},
  onShare = () => {},
  onEdit,
  onDelete,
  onPin,
  onPostClick = () => {},
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: UserFeedProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [replyIdentifierPrefix, setReplyIdentifierPrefix] =
    useState<string>('');
  const [groupPostsIdentifierPrefix, setGroupPostsIdentifierPrefix] =
    useState<string>('');
  const { identifierOperations, auth, lists } = useGlobal();

  // Check if name exists on Qortal
  const {
    nameExists,
    isChecking: isCheckingName,
    error: nameError,
  } = useNameExists(userName);

  // Check blocked names first (before fetching any data)
  const { blockedNames, hasFetched } = useBlockedNames();
  const { addToBlockedList, removeFromBlockedList } = useBlockedNamesQapp();
  const userNames = useAtomValue(userNamesAtom);
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const [viewHiddenFeed, setViewHiddenFeed] = useState(false);
  const isBlocked = blockedNames.has(userName);
  const isHidden = isHiddenUser(userName, hiddenUsers);
  const showHiddenNotice = isHidden && !viewHiddenFeed && !isBlocked;
  const showHiddenFeedThisVisit = isHidden && viewHiddenFeed && !isBlocked;

  // Check if the user is trying to view their own name
  const isOwnName = userNames.includes(userName);

  // Only fetch profile and other data if user is not blocked
  const { isFollowing, isLoading: isFollowLoading } = useIsFollowing(userName);
  const followerCount = useFollowerCount(userName);
  const profileAvatar = useLoadedAvatar(userName);
  const { followingCount } = useFollowingList(userName);

  // Fetch user profile for bio (only if not blocked)
  useEffect(() => {
    setViewHiddenFeed(false);
  }, [userName]);

  useLayoutEffect(() => {
    if (!showHiddenFeedThisVisit) {
      concealHiddenPublisher(userName);
      return;
    }
    revealHiddenPublisher(userName);
    return () => concealHiddenPublisher(userName);
  }, [showHiddenFeedThisVisit, userName]);

  const { profile, refetch: refetchProfile } = useFetchProfile(
    isBlocked || showHiddenNotice ? undefined : userName,
    { fetchOnMount: !isBlocked && !showHiddenNotice }
  );
  const { subscriptions: profileSubscriptions, subscriberCount } =
    useProfileSubscriptions(userName, profile?.groups);
  const showSubPosts =
    subscriptionsEnabled && profileSubscriptions.length > 0;
  const { pin: pinnedRef, post: pinnedPost, isLoading: isLoadingPinned } =
    usePinnedPost(isBlocked || showHiddenNotice ? undefined : userName);
  const pinnedPostId = pinnedRef?.postIdentifier;

  // Check if viewing own profile
  const isOwnProfile = auth?.name === userName;

  // State for edit profile modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);

  const handleFollowClick = () => {
    if (!auth?.name) return; // Don't allow follow/unfollow if no auth.name
    if (isFollowing && onUnfollow) {
      onUnfollow(userName);
    } else if (!isFollowing && onFollow) {
      onFollow(userName);
    }
  };

  const handleBlock = async () => {
    if (!auth?.name) return;

    // Prevent blocking own names
    if (isOwnName && !isBlocked) {
      console.warn('Cannot block your own name');
      return;
    }

    try {
      if (isBlocked) {
        await removeFromBlockedList([userName]);
        // Delete the posts feed list after unblocking to refresh the feed
        lists.deleteList(LIST_POSTS_FEED);
      } else {
        await addToBlockedList([userName]);
      }
    } catch (error) {
      console.error('Error blocking/unblocking user:', error);
    }
  };

  // Determine active tab from route
  const getActiveTab = () => {
    if (location.pathname.endsWith('/replies')) return 'replies';
    if (location.pathname.endsWith('/likes')) return 'likes';
    if (showSubPosts && location.pathname.endsWith('/group-posts')) {
      return 'group-posts';
    }
    if (location.pathname.endsWith('/followers')) return 'followers';
    if (location.pathname.endsWith('/following')) return 'following';
    return 'posts';
  };

  const activeTab = getActiveTab();

  // Build the reply identifier prefix
  useEffect(() => {
    const buildReplyPrefix = async () => {
      try {
        if (!identifierOperations) return;

        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPLY,
          ''
        );

        if (prefix) {
          setReplyIdentifierPrefix(prefix);
        }
      } catch (error) {
        console.error('Error building reply identifier prefix:', error);
      }
    };

    buildReplyPrefix();
  }, [identifierOperations]);

  // Build the group posts identifier prefix
  useEffect(() => {
    const buildGroupPostsPrefix = async () => {
      try {
        if (!subscriptionsEnabled || !identifierOperations) return;

        const prefix = await identifierOperations.buildSearchPrefix(
          null,
          '',
          GROUP_PRIVATE
        );

        if (prefix) {
          setGroupPostsIdentifierPrefix(prefix);
        }
      } catch (error) {
        console.error('Error building group posts identifier prefix:', error);
      }
    };

    buildGroupPostsPrefix();
  }, [identifierOperations, subscriptionsEnabled]);

  const loaderItem = useCallback((status?: string) => {
    return <LoaderItem status={status} />;
  }, []);

  const loaderList = useCallback(
    (status: LoaderListStatus) => {
      return (
        <LoaderState
          status={status}
          emptyIcon="📭"
          emptyTitle={`No ${
            activeTab === 'replies'
              ? 'replies'
              : activeTab === 'group-posts'
                ? 'sub posts'
                : 'posts'
          } yet`}
          emptyMessage={
            activeTab === 'replies'
              ? `${userName} hasn't replied to any posts yet.`
              : activeTab === 'group-posts'
                ? `${userName} hasn't created any sub posts yet.`
                : `${userName} hasn't posted anything yet.`
          }
        />
      );
    },
    [activeTab, userName]
  );

  // Search for posts by this specific user
  const userPostsSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: '',
      limit: 20,
      reverse: true,
    };
  }, [userName]);

  // Search for replies by this specific user
  const userRepliesSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: replyIdentifierPrefix,
      prefix: true,
      limit: 20,
      reverse: true,
    };
  }, [userName, replyIdentifierPrefix]);

  // Search for group posts by this specific user
  const userGroupPostsSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: groupPostsIdentifierPrefix,
      prefix: true,
      limit: 20,
      reverse: true,
    };
  }, [userName, groupPostsIdentifierPrefix]);

  const renderPost = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, _index: number) => {
      if (pinnedPostId && item.qortalMetadata.identifier === pinnedPostId) {
        return <HiddenPostRow />;
      }

      return (
        <PostWrapper
          post={item}
          ignoreHiddenUserFilter={showHiddenFeedThisVisit}
          onLike={onLike}
          onRetweet={onRetweet}
          onReply={onReply}
          onShare={onShare}
          onEdit={onEdit}
          onDelete={onDelete}
          onPin={onPin}
          onClick={onPostClick}
          onUserClick={onUserClick}
          onHashtagClick={onHashtagClick}
          onFollow={onFollow}
          onUnfollow={onUnfollow}
          isPinned={false}
        />
      );
    },
    [
      onLike,
      onRetweet,
      onReply,
      onShare,
      onEdit,
      onDelete,
      onPin,
      onPostClick,
      onUserClick,
      onHashtagClick,
      onFollow,
      onUnfollow,
      pinnedPostId,
      showHiddenFeedThisVisit,
    ]
  );

  // Show loading state while checking if name exists
  if (isCheckingName) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Loading...
            </Typography>
          </div>
        </PageHeader>
        <LoadingContainer>
          <CircularProgress />
        </LoadingContainer>
      </PageContainer>
    );
  }

  // Show error if name doesn't exist
  if (!nameExists) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Profile
            </Typography>
          </div>
        </PageHeader>
        <ErrorContainer>
          <ErrorIcon>👤❌</ErrorIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            Name Not Found
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {nameError ||
              `The name "@${userName}" is not registered on Qortal.`}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Please check the spelling and try again.
          </Typography>
        </ErrorContainer>
      </PageContainer>
    );
  }

  if (showHiddenNotice) {
    return (
      <HiddenUserNotice
        userName={userName}
        onBack={onBack}
        onUnhide={() =>
          setHiddenUsers(removeHiddenUser(hiddenUsers, userName))
        }
        onViewFeed={() => setViewHiddenFeed(true)}
      />
    );
  }

  // Show blocked message if user is blocked
  if (isBlocked) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Profile
            </Typography>
          </div>
        </PageHeader>
        <ErrorContainer>
          <ErrorIcon>🚫</ErrorIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            User Blocked
          </Typography>
          <Typography variant="body1" color="text.secondary">
            You have blocked @{userName}. You won't see their posts or profile.
          </Typography>
          {auth?.name && !isPublicNode && (
            <ButtonContainer sx={{ mt: 3, alignItems: 'center' }}>
              <BlockButton
                variant="outlined"
                onClick={handleBlock}
                startIcon={<LockOpenIcon />}
                isBlocked={true}
              >
                Unblock
              </BlockButton>
            </ButtonContainer>
          )}
        </ErrorContainer>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader>
        <BackButton onClick={onBack} size="small">
          <ArrowBackIcon />
        </BackButton>
        <div>
          <Typography variant="h6" fontWeight={700}>
            <QortalDisplayName name={userName} />
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {profileTabLabel(activeTab)}
          </Typography>
        </div>
      </PageHeader>

      {showHiddenFeedThisVisit ? (
        <HiddenVisitBanner>
          <Typography variant="body2" color="text.secondary">
            Viewing this hidden account for this visit. Their posts stay off
            Home.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={() =>
              setHiddenUsers(removeHiddenUser(hiddenUsers, userName))
            }
          >
            Unhide
          </Button>
        </HiddenVisitBanner>
      ) : null}

      <UserInfo>
        <ProfileTop sx={isOwnProfile ? { alignItems: 'stretch' } : undefined}>
          <ProfileMain>
            <UserInfoContent
              sx={isOwnProfile ? { pr: { xs: '7.5rem', sm: 0 } } : undefined}
            >
              <ProfileAvatarButton name={userName}>
                <UserAvatar
                  src={profileAvatar || qortalAvatarUrl(userName)}
                  alt={`${userName} avatar`}
                >
                  {userName[0]}
                </UserAvatar>
              </ProfileAvatarButton>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Typography
                  variant="h5"
                  fontWeight={700}
                  sx={{
                    fontSize: { xs: '1.25rem', sm: '1.5rem' },
                  }}
                >
                  <QortalDisplayName name={userName} />
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    fontSize: { xs: '0.875rem', sm: '0.875rem' },
                  }}
                >
                  <QortalDisplayName name={userName} prefix="@" />
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    mt: 0.5,
                    display: 'block',
                    fontSize: { xs: '0.75rem', sm: '0.75rem' },
                    overflowWrap: 'anywhere',
                  }}
                >
                  {followerCount}{' '}
                  {followerCount === 1 ? 'Follower' : 'Followers'}
                  {subscriberCount != null && (
                    <>
                      {' · '}
                      <span data-testid="profile-subscriber-count">
                        {subscriberCount}{' '}
                        {subscriberCount === 1 ? 'Subscriber' : 'Subscribers'}
                      </span>
                    </>
                  )}
                  {' · '}
                  {followingCount} Following
                </Typography>
              </div>
            </UserInfoContent>
            {isOwnProfile && profile?.bio ? (
              <ProfileBio data-testid="profile-bio">
                <BioText text={profile.bio} />
              </ProfileBio>
            ) : null}
          </ProfileMain>
          {isOwnProfile ? (
            <OwnActions data-testid="profile-own-actions">
              <ProfileSubscribeButtons
                userName={userName}
                groupIds={profile?.groups}
              />
              <IconButton
                onClick={() => setIsEditProfileOpen(true)}
                aria-label="Edit Profile"
                data-testid="profile-edit-bio"
                size="small"
                sx={{
                  border: 1,
                  borderColor: 'divider',
                }}
              >
                <EditIcon fontSize="small" />
              </IconButton>
            </OwnActions>
          ) : (
            <ButtonContainer>
              <FollowRow data-testid="profile-follow-row">
                <FollowButton
                  variant={isFollowing ? 'outlined' : 'contained'}
                  color="primary"
                  startIcon={
                    isFollowLoading ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : isFollowing ? (
                      <PersonRemoveIcon />
                    ) : (
                      <PersonAddIcon />
                    )
                  }
                  onClick={handleFollowClick}
                  disabled={!auth?.name || isFollowLoading}
                >
                  {isFollowLoading
                    ? 'Loading...'
                    : isFollowing
                      ? 'Unfollow'
                      : 'Follow'}
                </FollowButton>
                <ProfileSubscribeButtons
                  userName={userName}
                  groupIds={profile?.groups}
                />
              </FollowRow>
              {auth?.name &&
                !isOwnProfile &&
                !isOwnName &&
                !isPublicNode &&
                hasFetched && (
                  <BlockButton
                    variant="outlined"
                    onClick={handleBlock}
                    startIcon={isBlocked ? <LockOpenIcon /> : <BlockIcon />}
                    isBlocked={isBlocked}
                  >
                    {isBlocked ? 'Unblock' : 'Block'}
                  </BlockButton>
                )}
            </ButtonContainer>
          )}
        </ProfileTop>
        {!isOwnProfile && profile?.bio ? (
          <ProfileBio data-testid="profile-bio">
            <BioText text={profile.bio} />
          </ProfileBio>
        ) : null}
      </UserInfo>

      <TabsContainer data-testid="profile-tabs">
        <Tab
          type="button"
          active={activeTab === 'posts'}
          data-active={activeTab === 'posts' ? 'true' : undefined}
          data-testid="profile-tab-posts"
          onClick={() => navigate(`/user/${userName}`, { replace: true })}
        >
          Posts
        </Tab>
        {showSubPosts && (
          <Tab
            type="button"
            active={activeTab === 'group-posts'}
            data-active={activeTab === 'group-posts' ? 'true' : undefined}
            data-testid="profile-tab-sub-posts"
            onClick={() =>
              navigate(`/user/${userName}/group-posts`, { replace: true })
            }
          >
            Sub Posts
          </Tab>
        )}
        <Tab
          type="button"
          active={activeTab === 'replies'}
          data-active={activeTab === 'replies' ? 'true' : undefined}
          data-testid="profile-tab-replies"
          onClick={() =>
            navigate(`/user/${userName}/replies`, { replace: true })
          }
        >
          Replies
        </Tab>
        <Tab
          type="button"
          active={activeTab === 'likes'}
          data-active={activeTab === 'likes' ? 'true' : undefined}
          data-testid="profile-tab-likes"
          onClick={() => navigate(`/user/${userName}/likes`, { replace: true })}
        >
          Likes
        </Tab>
        <Tab
          type="button"
          active={activeTab === 'followers'}
          data-active={activeTab === 'followers' ? 'true' : undefined}
          data-testid="profile-tab-followers"
          onClick={() =>
            navigate(`/user/${userName}/followers`, { replace: true })
          }
        >
          Followers
        </Tab>
        <Tab
          type="button"
          active={activeTab === 'following'}
          data-active={activeTab === 'following' ? 'true' : undefined}
          data-testid="profile-tab-following"
          onClick={() =>
            navigate(`/user/${userName}/following`, { replace: true })
          }
        >
          Following
        </Tab>
      </TabsContainer>

      <PostsContainer>
        {activeTab === 'posts' && (
          <>
            {isLoadingPinned && !pinnedPost ? <LoaderItem /> : null}
            {pinnedPost ? (
              <div style={{ marginBottom: 20 }}>
                <PostWrapper
                  post={pinnedPost}
                  ignoreHiddenUserFilter={showHiddenFeedThisVisit}
                  onLike={onLike}
                  onRetweet={onRetweet}
                  onReply={onReply}
                  onShare={onShare}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onPin={onPin}
                  onClick={onPostClick}
                  onUserClick={onUserClick}
                  onHashtagClick={onHashtagClick}
                  onFollow={onFollow}
                  onUnfollow={onUnfollow}
                  isPinned={true}
                />
              </div>
            ) : null}
          <ResourceListDisplay
            styles={{
              gap: 20,
            }}
            retryAttempts={3}
            listName={`user-posts-${userName}`}
            direction="VERTICAL"
            disableVirtualization
            returnType="JSON"
            loaderList={loaderList}
            entityParams={{
              entityType: ENTITY_POST,
              parentId: ENTITY_ROOT,
            }}
            search={userPostsSearch}
            listItem={renderPost}
            loaderItem={loaderItem}
          />
          </>
        )}

        {activeTab === 'likes' && (
          <ProfileLikes
            userName={userName}
            ignoreHiddenUserFilter={showHiddenFeedThisVisit}
            onLike={onLike}
            onRetweet={onRetweet}
            onReply={onReply}
            onShare={onShare}
            onEdit={onEdit}
            onDelete={onDelete}
            onPin={onPin}
            onClick={onPostClick}
            onUserClick={onUserClick}
            onHashtagClick={onHashtagClick}
            onFollow={onFollow}
            onUnfollow={onUnfollow}
          />
        )}

        {activeTab === 'replies' && (
          <ResourceListDisplay
            styles={{
              gap: 20,
            }}
            retryAttempts={3}
            listName={`user-replies-${userName}`}
            direction="VERTICAL"
            disableVirtualization
            returnType="JSON"
            loaderList={loaderList}
            search={userRepliesSearch}
            listItem={renderPost}
            loaderItem={loaderItem}
          />
        )}

        {showSubPosts && activeTab === 'group-posts' && (
          <ResourceListDisplay
            styles={{
              gap: 20,
            }}
            retryAttempts={3}
            listName={`user-group-posts-${userName}`}
            direction="VERTICAL"
            disableVirtualization
            returnType="JSON"
            loaderList={loaderList}
            search={userGroupPostsSearch}
            listItem={renderPost}
            loaderItem={loaderItem}
          />
        )}

        {activeTab === 'followers' && (
          <FollowersList userName={userName} onUserClick={onUserClick} />
        )}

        {activeTab === 'following' && (
          <UserFollowingList userName={userName} onUserClick={onUserClick} />
        )}
      </PostsContainer>

      {/* Edit Profile Modal */}
      <EditProfileModal
        open={isEditProfileOpen}
        onClose={() => {
          setIsEditProfileOpen(false);
          refetchProfile();
        }}
        currentProfile={profile}
      />
    </PageContainer>
  );
}
