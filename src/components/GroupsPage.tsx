import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import { Typography, IconButton, Box, Modal } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import CloseIcon from '@mui/icons-material/Close';
import LockIcon from '@mui/icons-material/Lock';
import SettingsIcon from '@mui/icons-material/Settings';
import { useCallback, useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
} from 'qapp-core';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { GROUP_PRIVATE } from '../constants/qdn';
import { LoaderState, LoaderItem } from './LoaderState';
import { AddGroupPage } from './AddGroupPage';
import { useAtomValue } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  memberGroupsAtom,
} from '../state/global/profile';

const PageContainer = styled('div')({
  width: '100%',
  maxWidth: '650px',
  margin: '0 auto',
  minHeight: '100vh',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
});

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
  alignItems: 'center',
  gap: theme.spacing(2.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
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

const HeaderTitle = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

const PostsContainer = styled('div')(({ theme }) => ({
  minHeight: 'calc(100vh - 64px)',
  marginTop: theme.spacing(2),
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
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.1)'
        : 'rgba(29, 155, 240, 0.05)',
  },
}));

const ModalContent = styled(Box)(({ theme }) => ({
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: '90%',
  maxWidth: '600px',
  maxHeight: '90vh',
  overflowY: 'auto',
  backgroundColor: theme.palette.background.paper,
  borderRadius: '16px',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 32px rgba(0, 0, 0, 0.5)'
      : '0 8px 32px rgba(0, 0, 0, 0.15)',
  padding: theme.spacing(3),
}));

const ModalHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: theme.spacing(3),
}));

const CloseButton = styled(IconButton)(({ theme }) => ({
  color: theme.palette.text.secondary,
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(0, 0, 0, 0.05)',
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
  const { identifierOperations } = useGlobal();
  const groupOwnerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const [groupPostsPrefix, setGroupPostsPrefix] = useState<string>('');
  const [primaryNamesGroup, setPrimaryNamesGroup] = useState<string[] | null>(
    null
  );
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);
  const memberGroups = useAtomValue(memberGroupsAtom);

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
      if (!identifierOperations || !memberGroups) return;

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
      }
    };

    buildPrefix();
  }, [identifierOperations, memberGroups]);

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

  const loaderItem = useCallback(() => {
    return <LoaderItem />;
  }, []);

  const handleBack = () => {
    navigate('/');
  };

  return (
    <PageContainer>
      <PageHeader>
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
      </PageHeader>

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

      {/* Info Modal */}
      <Modal
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
        aria-labelledby="subscriptions-info-modal"
      >
        <ModalContent>
          <ModalHeader>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <LockIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                How Subscriptions Work
              </Typography>
            </Box>
            <CloseButton onClick={() => setShowInfoModal(false)} size="small">
              <CloseIcon />
            </CloseButton>
          </ModalHeader>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>What are Subscriptions?</strong>
            <br />
            Subscriptions are powered by Qortal private groups. When group
            owners attach private groups to their profile, they can create
            encrypted posts that only members of those groups can decrypt and
            read.
          </Typography>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>For Group Owners (Publishers):</strong>
            <br />
            • Attach private groups you own to enable posting encrypted content
            <br />
            • Create private posts visible only to your group members
            <br />• Share exclusive content with your subscribers
          </Typography>

          <Typography variant="body2" color="text.secondary" paragraph>
            <strong>For Group Members (Subscribers):</strong>
            <br />
            • Join private groups owned by content creators
            <br />
            • View encrypted posts from group owners you've subscribed to
            <br />• Access exclusive content in this Subscriptions feed
          </Typography>

          <Box
            sx={{
              mt: 3,
              p: 2,
              borderRadius: '8px',
              backgroundColor: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'rgba(29, 155, 240, 0.1)'
                  : 'rgba(29, 155, 240, 0.05)',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              <strong>To see posts in this feed:</strong> Join groups owned by
              content creators you want to follow.
              <br />
              <strong>To post to this feed:</strong> Own a group and attach it
              to your profile using the section below.
            </Typography>
          </Box>
        </ModalContent>
      </Modal>

      {/* Manage Subscriptions Modal */}
      <Modal
        open={showManageModal}
        onClose={() => setShowManageModal(false)}
        aria-labelledby="manage-subscriptions-modal"
      >
        <ModalContent>
          <ModalHeader>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <SettingsIcon color="primary" />
              <Typography variant="h6" fontWeight={700}>
                Manage Owned Subscriptions
              </Typography>
            </Box>
            <CloseButton onClick={() => setShowManageModal(false)} size="small">
              <CloseIcon />
            </CloseButton>
          </ModalHeader>
          <AddGroupPage embedded />
        </ModalContent>
      </Modal>

      {/* Group Posts Feed */}
      <PostsContainer>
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
                  mt: 2,
                  p: 2,
                  borderRadius: '8px',
                  backgroundColor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(29, 155, 240, 0.1)'
                      : 'rgba(29, 155, 240, 0.05)',
                  maxWidth: '400px',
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
