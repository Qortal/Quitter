import { styled } from '@mui/system';
import { pinnedHeaderFill, primarySoft } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../styles/scrollAway';
import {
  Typography,
  IconButton,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import CloseIcon from '@mui/icons-material/Close';
import LockIcon from '@mui/icons-material/Lock';
import SettingsIcon from '@mui/icons-material/Settings';
import { useCallback, useMemo, useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
} from 'qapp-core';
import type { PostData } from './Post';
import { openSubscriptionsApp } from './ProfileSubscribeButtons';
import { isManageOwnedSubscriptionsSearch } from '../utils/manageOwnedSubscriptions';
import { PostWrapper } from './PostWrapper';
import { GROUP_PRIVATE } from '../constants/qdn';
import { LoaderState, LoaderItem } from './LoaderState';
import { AddGroupPage } from './AddGroupPage';
import { ScrollAwayHeader } from './ScrollAwayHeader';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  memberGroupsAtom,
  memberGroupsFailedAtom,
  memberGroupsReloadAtom,
} from '../state/global/profile';
import { LoadFailed } from './LoadFailed';
import { recordError } from '../utils/errorLog';

const PageContainer = styled('div')({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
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
  alignItems: 'center',
  gap: theme.spacing(2.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  // On a phone it makes way while you read down the page, as on Home.
  ...scrollAwayHeader(PHONE_LAYOUT_MEDIA),
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
  transition: 'background-color 160ms ease, transform 160ms ease',
  '&:hover': {
    backgroundColor: theme.palette.action.hover,
    transform: 'scale(1.1)',
  },
}));

const HeaderTitle = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

const PostsContainer = styled('div')(({ theme }) => ({
  minHeight: 'calc(var(--torq-app-height) - 64px)',
  marginTop: theme.spacing(2),
}));

const SubscriptionDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    [theme.breakpoints.down('sm')]: {
      borderRadius: 0,
      height: '100%',
      margin: 0,
      maxHeight: '100%',
      maxWidth: '100%',
      width: '100%',
    },
  },
}));

const InfoButton = styled('button')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(2),
  width: '100%',
  background: 'transparent',
  border: 'none',
  borderTop: `1px solid ${theme.palette.divider}`,
  borderBottom: `1px solid ${theme.palette.divider}`,
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  color: theme.palette.primary.main,
  '&:hover': {
    backgroundColor: theme.palette.action.hover,
  },
}));

const EmptyStateContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  textAlign: 'center',
  minHeight: '400px',
}));

const EmptyStateIcon = styled('div')(({ theme }) => ({
  fontSize: '64px',
  marginBottom: theme.spacing(2),
  opacity: 0.6,
}));

const EmptyStateTitle = styled(Typography)(({ theme }) => ({
  fontWeight: 700,
  marginBottom: theme.spacing(1),
  color: theme.palette.text.primary,
}));

const EmptyStateMessage = styled(Typography)(({ theme }) => ({
  color: theme.palette.text.secondary,
  maxWidth: '400px',
  marginBottom: theme.spacing(3),
}));

interface GroupsPageProps {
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
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

export function GroupsPage({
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
}: GroupsPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const manageOwned = isManageOwnedSubscriptionsSearch(searchParams.toString());
  const { identifierOperations } = useGlobal();
  const groupOwnerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const [groupPostsPrefix, setGroupPostsPrefix] = useState<string>('');
  const [primaryNamesGroup, setPrimaryNamesGroup] = useState<string[] | null>(
    null
  );
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(manageOwned);

  useEffect(() => {
    if (manageOwned) setShowManageModal(true);
  }, [manageOwned]);

  const closeManageModal = () => {
    setShowManageModal(false);
    if (!manageOwned) return;
    const next = new URLSearchParams(searchParams);
    next.delete('manage');
    setSearchParams(next, { replace: true });
  };
  const memberGroups = useAtomValue(memberGroupsAtom);
  const memberGroupsFailed = useAtomValue(memberGroupsFailedAtom);
  const reloadMemberGroups = useSetAtom(memberGroupsReloadAtom);
  const [prefixFailed, setPrefixFailed] = useState(false);
  const [prefixAttempt, setPrefixAttempt] = useState(0);

  const [secondaryDataSources, setSecondaryDataSources] = useState<
    any[] | undefined | null
  >(null);

  const myPrivateSubscriptions = useMemo(() => {
    if (memberGroups === null) return null;
    return Array.from(memberGroups.keys());
  }, [memberGroups]);
  // Build secondary data sources for all groups except the first one

  useEffect(() => {
    const buildSecondaryDataSources = async () => {
      if (myPrivateSubscriptions === null) return;

      if (myPrivateSubscriptions.length === 0) {
        setSecondaryDataSources(undefined);
        return;
      }
      if (myPrivateSubscriptions.length === 1) {
        setSecondaryDataSources(undefined);
        return;
      }

      try {
        const dataSources = await Promise.all(
          myPrivateSubscriptions.slice(1).map(async (groupId) => {
            const groupPrefix = await identifierOperations.buildSearchPrefix(
              groupId.toString(),
              '',
              GROUP_PRIVATE
            );
            return {
              params: {
                service: 'DOCUMENT' as const,
                identifier: groupPrefix,
                names: primaryNamesGroup,
                exactMatchNames: true,
                reverse: true,
                prefix: true,
              },
            };
          })
        );

        setSecondaryDataSources(dataSources);
      } catch (error) {
        console.error('Error building secondary data sources:', error);
        setSecondaryDataSources(undefined);
      }
    };

    buildSecondaryDataSources();
  }, [primaryNamesGroup, identifierOperations, myPrivateSubscriptions]);
  const loaderList = useCallback((status: LoaderListStatus) => {
    return (
      <LoaderState
        status={status}
        emptyIcon="📭"
        emptyTitle="No subscription posts yet"
        emptyMessage="No encrypted subscription posts from your group owners. Check back later for new content."
      />
    );
  }, []);

  // Build search prefix for group posts
  useEffect(() => {
    const buildPrefix = async () => {
      // No groups is the empty state below, not a failure.
      if (!identifierOperations || !memberGroups?.size) return;

      setPrefixFailed(false);
      try {
        const groupId = Array.from(memberGroups.keys())[0];
        const prefix = await identifierOperations.buildSearchPrefix(
          groupId.toString(),
          '',
          GROUP_PRIVATE
        );
        if (prefix) {
          setGroupPostsPrefix(prefix);
          setPrimaryNamesGroup(groupOwnerNames);
        }
      } catch (error) {
        console.error('Error building group posts prefix:', error);
        recordError(error, 'Subscriptions');
        setPrefixFailed(true);
      }
    };

    buildPrefix();
    // groupOwnerNames: the owners' names can arrive after the groups.
  }, [identifierOperations, memberGroups, groupOwnerNames, prefixAttempt]);

  // Search for group posts by group owners
  const groupPostsSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT' as const,
      identifier: groupPostsPrefix || '',
      names: primaryNamesGroup || undefined,
      exactMatchNames: true,
      reverse: true,
      prefix: true,
      limit: 20,
    };
  }, [groupPostsPrefix, primaryNamesGroup]);

  const renderPost = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, _index: number) => {
      return (
        <PostWrapper
          post={item}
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
    ]
  );

  const loaderItem = useCallback((status?: string) => {
    return <LoaderItem status={status} />;
  }, []);

  const handleBack = () => {
    navigate('/');
  };

  const loadFailed =
    (memberGroups === null && memberGroupsFailed) || prefixFailed;
  const feedWaiting =
    !loadFailed &&
    (memberGroups === null ||
      (memberGroups.size > 0 &&
        (!groupPostsPrefix ||
          !primaryNamesGroup ||
          secondaryDataSources === null)));
  const retryLoad = () => {
    if (memberGroups === null) reloadMemberGroups((count) => count + 1);
    setPrefixAttempt((count) => count + 1);
  };

  return (
    <PageContainer>
      <ScrollAwayHeader header={PageHeader}>
        <BackButton onClick={handleBack} size="small">
          <ArrowBackIcon />
        </BackButton>
        <HeaderTitle>
          <Typography variant="h6" fontWeight={700}>
            Subscriptions
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Posts published by group owners
          </Typography>
        </HeaderTitle>
      </ScrollAwayHeader>

      {/* Info Button */}
      <InfoButton onClick={() => setShowInfoModal(true)}>
        <InfoOutlinedIcon fontSize="small" />
        <Typography variant="body2" fontWeight={600}>
          About Subscriptions
        </Typography>
      </InfoButton>

      {/* Manage Subscriptions Button */}
      <InfoButton onClick={() => setShowManageModal(true)}>
        <SettingsIcon fontSize="small" />
        <Typography variant="body2" fontWeight={600}>
          Manage Owned Subscriptions
        </Typography>
      </InfoButton>

      <SubscriptionDialog
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
        aria-labelledby="subscriptions-info-modal"
        fullWidth
        maxWidth="sm"
      >
        <IconButton
          aria-label="Close"
          data-close-x="plain"
          onClick={() => setShowInfoModal(false)}
          size="small"
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
        <DialogTitle id="subscriptions-info-modal" sx={{ pr: 5 }}>
          <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 1, minWidth: 0 }}>
            <LockIcon color="primary" sx={{ flexShrink: 0, mt: '2px' }} />
            <Box component="span" sx={{ minWidth: 0 }}>
              How Subscriptions Work
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>What are Subscriptions?</strong>
            <br />
            Subscriptions use a private group you own. Attach that group to
            your profile to publish encrypted posts in Torq. People subscribe
            and join the group in the Subscriptions app. Only members can
            decrypt and read those posts.
          </Typography>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>For Group Owners (Publishers):</strong>
            <br />
            • Attach a private group you own in Manage Owned Subscriptions
            <br />
            • Open the Subscriptions app so people can subscribe and join
            <br />• Publish encrypted posts in Torq for those members
          </Typography>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>For Group Members (Subscribers):</strong>
            <br />
            • Subscribe to a creator in the Subscriptions app
            <br />• Read their encrypted posts in this Torq Subscriptions feed
          </Typography>

          <Box
            sx={{
              bgcolor: (theme) => primarySoft(theme),
              borderRadius: 1,
              mt: 1,
              p: 2,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              <strong>To see posts in this feed:</strong> Subscribe in the
              Subscriptions app to the creators you want to follow.
              <br />
              <strong>To post to this feed:</strong> Own a private group,
              attach it in Manage Owned Subscriptions, and publish encrypted
              posts in Torq.
            </Typography>
          </Box>
        </DialogContent>
      </SubscriptionDialog>

      <SubscriptionDialog
        open={showManageModal}
        onClose={closeManageModal}
        aria-labelledby="manage-subscriptions-modal"
        fullWidth
        maxWidth="sm"
      >
        <IconButton
          aria-label="Close"
          data-close-x="plain"
          onClick={closeManageModal}
          size="small"
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
        <DialogTitle id="manage-subscriptions-modal" sx={{ pr: 5 }}>
          <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 1, minWidth: 0 }}>
            <SettingsIcon color="primary" sx={{ flexShrink: 0, mt: '2px' }} />
            <Box component="span" sx={{ minWidth: 0 }}>
              Manage Owned Subscriptions
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent>
          <Button
            variant="contained"
            data-testid="manage-subscriptions-app"
            onClick={() => {
              void openSubscriptionsApp();
            }}
            sx={{ mb: 2, maxWidth: '100%', whiteSpace: 'normal' }}
          >
            Manage Subscriptions
          </Button>
          <AddGroupPage embedded />
        </DialogContent>
      </SubscriptionDialog>

      {/* Group Posts Feed */}
      <PostsContainer>
        {loadFailed ? (
          <LoadFailed
            title="Couldn't load your subscriptions"
            onRetry={retryLoad}
          />
        ) : feedWaiting ? (
          <LoaderState status="LOADING" />
        ) : null}

        {/* Show empty state when user has no subscriptions */}
        {memberGroups &&
          myPrivateSubscriptions &&
          myPrivateSubscriptions.length === 0 && (
            <EmptyStateContainer>
              <EmptyStateIcon>🔐</EmptyStateIcon>
              <EmptyStateTitle variant="h6">
                No Subscriptions Yet
              </EmptyStateTitle>
              <EmptyStateMessage variant="body2">
                You're not a member of any private groups yet. Join a private
                group owned by a content creator to see their exclusive posts
                here.
              </EmptyStateMessage>
              <Box
                sx={{
                  bgcolor: (theme) => primarySoft(theme),
                  borderRadius: 1,
                  maxWidth: '400px',
                  mt: 2,
                  p: 2,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  <strong>💡 Tip:</strong> Look for content creators who offer
                  private group memberships and join their groups to access
                  exclusive subscription content.
                </Typography>
              </Box>
            </EmptyStateContainer>
          )}

        {/* Show feed when user has subscriptions */}
        {memberGroups &&
          groupPostsPrefix &&
          primaryNamesGroup &&
          secondaryDataSources !== null &&
          myPrivateSubscriptions &&
          myPrivateSubscriptions.length > 0 && (
            <ResourceListDisplay
              styles={{
                gap: 20,
              }}
              retryAttempts={3}
              listName="group-posts-feed"
              direction="VERTICAL"
              disableVirtualization
              returnType="JSON"
              loaderList={loaderList}
              search={groupPostsSearch}
              listItem={renderPost}
              loaderItem={loaderItem}
              secondaryDataSources={secondaryDataSources}
            />
          )}
      </PostsContainer>
    </PageContainer>
  );
}
