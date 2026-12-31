import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Button, ButtonBase, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LockIcon from '@mui/icons-material/Lock';
import { useAtomValue, useSetAtom } from 'jotai';
import { useNavigate } from 'react-router-dom';
import {
  ResourceListDisplay,
  useGlobal,
  type LoaderListStatus,
  type QortalSearchParams,
} from 'qapp-core';
import {
  groupPostTimesAtom,
  memberGroupsFailedAtom,
  postableGroupIdsAtom,
  memberGroupsReloadAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../../state/global/profile';
import { composeSeedAtom } from '../../state/global/composeSeed';
import {
  groupPostPrefix,
  sortGroupsByActivity,
  type PrivateGroup,
} from '../../utils/privateGroups';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { GroupAvatarImage } from '../GroupAvatar';
import { InviteCard } from '../GroupInviteEmbed';
import { LoaderState, renderFeedLoaderItem } from '../LoaderState';
import { LoadFailed } from '../LoadFailed';
import { FeedWindowSlot } from '../FeedWindowSlot';
import { PostWrapper } from '../PostWrapper';
import type { PostData } from '../Post';

const List = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
});

const Row = styled(ButtonBase)(({ theme }) => ({
  alignItems: 'center',
  borderRadius: 12,
  display: 'flex',
  gap: theme.spacing(1.5),
  justifyContent: 'flex-start',
  padding: theme.spacing(1.25, 1),
  textAlign: 'left',
  width: '100%',
  '@media (hover: hover)': {
    '&:hover': { backgroundColor: theme.palette.action.hover },
  },
}));

const Avatar = ({ group, size }: { group: PrivateGroup; size: number }) => (
  <Box
    sx={{
      alignItems: 'center',
      bgcolor: 'action.selected',
      borderRadius: '50%',
      color: 'text.secondary',
      display: 'flex',
      flexShrink: 0,
      height: size,
      justifyContent: 'center',
      overflow: 'hidden',
      width: size,
    }}
  >
    <GroupAvatarImage
      ownerName={group.ownerName}
      groupId={group.groupId}
      alt=""
      fallback={<LockIcon sx={{ fontSize: size * 0.45 }} />}
      sx={{ height: '100%', objectFit: 'cover', width: '100%' }}
    />
  </Box>
);

function memberLine(
  group: PrivateGroup,
  subscription: boolean,
  lastPost: number | undefined
): string {
  const parts = [
    `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`,
  ];
  if (subscription) parts.push('Subscription');
  if (lastPost)
    parts.push(`last post ${formatNotificationTimestamp(lastPost)}`);
  return parts.join(' · ');
}

interface PostHandlers {
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post?: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  pinnedPostIds?: Set<string>;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

interface PrivateGroupsProps extends PostHandlers {
  /** The group open, from /search/groups/:groupId. */
  groupId?: number;
}

/**
 * Discover's Groups tab: the private groups you are in, and each one's
 * posts. Posts there are encrypted, so only members read them.
 */
export function PrivateGroups({ groupId, ...handlers }: PrivateGroupsProps) {
  if (groupId) return <GroupPage groupId={groupId} {...handlers} />;
  return <GroupList />;
}

function GroupList() {
  const navigate = useNavigate();
  const { auth } = useGlobal();
  const groups = useAtomValue(privateGroupsAtom);
  const postTimes = useAtomValue(groupPostTimesAtom);
  const subscriptionIds = useAtomValue(subscriptionGroupIdsAtom);
  const failed = useAtomValue(memberGroupsFailedAtom);
  const reload = useSetAtom(memberGroupsReloadAtom);
  const sorted = useMemo(
    () => (groups ? sortGroupsByActivity(groups, postTimes) : null),
    [groups, postTimes]
  );

  if (!auth?.address) {
    return (
      <LoaderState
        status="NO_RESULTS"
        emptyIcon="🔐"
        emptyTitle="Sign in to see your groups"
        emptyMessage="Your private groups and their members-only posts show here."
      />
    );
  }
  if (!sorted) {
    return failed ? (
      <LoadFailed
        title="Couldn't load your groups"
        onRetry={() => reload((count) => count + 1)}
      />
    ) : (
      <LoaderState status="LOADING" />
    );
  }
  if (sorted.length === 0) {
    return (
      <LoaderState
        status="NO_RESULTS"
        emptyIcon="🔐"
        emptyTitle="No private groups yet"
        emptyMessage="Join a private group in Qortal Hub, or apply to one from its link. Its members-only posts show here."
      />
    );
  }
  return (
    <List data-testid="private-groups">
      {sorted.map((group) => (
        <Row
          key={group.groupId}
          onClick={() => navigate(`/search/groups/${group.groupId}`)}
        >
          <Avatar group={group} size={44} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography fontWeight={600} noWrap>
              {group.groupName}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {memberLine(
                group,
                Boolean(subscriptionIds?.includes(group.groupId)),
                postTimes?.[group.groupId]
              )}
            </Typography>
          </Box>
          <ChevronRightIcon sx={{ color: 'text.secondary', flexShrink: 0 }} />
        </Row>
      ))}
    </List>
  );
}

function GroupPage({
  groupId,
  onUserClick,
  onPostClick,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  pinnedPostIds,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: PostHandlers & { groupId: number }) {
  const navigate = useNavigate();
  const { auth, identifierOperations } = useGlobal();
  const groups = useAtomValue(privateGroupsAtom);
  const subscriptionIds = useAtomValue(subscriptionGroupIdsAtom);
  const postableIds = useAtomValue(postableGroupIdsAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const group = groups?.find((item) => item.groupId === groupId) ?? null;
  const isSubscription = Boolean(subscriptionIds?.includes(groupId));
  const [prefix, setPrefix] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPrefix(null);
    void groupPostPrefix(groupId, identifierOperations).then((value) => {
      if (!cancelled) setPrefix(value || null);
    });
    return () => {
      cancelled = true;
    };
  }, [groupId, identifierOperations]);

  // In a subscription group only the owner's posts count.
  const ownerOnly = isSubscription && group?.ownerName ? group.ownerName : '';
  const search = useMemo((): QortalSearchParams | null => {
    if (!prefix) return null;
    return {
      service: 'DOCUMENT',
      identifier: prefix,
      prefix: true,
      reverse: true,
      limit: 20,
      ...(ownerOnly ? { names: [ownerOnly], exactMatchNames: true } : {}),
    };
  }, [ownerOnly, prefix]);

  const loaderList = useCallback(
    (status: LoaderListStatus) => (
      <LoaderState
        status={status}
        emptyIcon="🔐"
        emptyTitle="No posts yet"
        emptyMessage="Posts here are encrypted: only the group's members can read them, their replies and their polls."
      />
    ),
    []
  );

  const listItem = useCallback(
    (item: PostData) => (
      <FeedWindowSlot>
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
          isPinned={pinnedPostIds?.has(item.qortalMetadata.identifier)}
        />
      </FeedWindowSlot>
    ),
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
      pinnedPostIds,
    ]
  );

  const back = (
    <Button
      startIcon={<ArrowBackIcon />}
      onClick={() => navigate('/search/groups', { replace: true })}
      sx={{ alignSelf: 'flex-start', mb: 1, textTransform: 'none' }}
    >
      All groups
    </Button>
  );

  if (groups === null && auth?.address) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        {back}
        <LoaderState status="LOADING" />
      </Box>
    );
  }

  // Not a member: the group's card, to apply, and nothing to read.
  if (!group) {
    return (
      <Box
        sx={{ display: 'flex', flexDirection: 'column' }}
        data-testid="private-group-outside"
      >
        {back}
        <InviteCard groupId={groupId} label="PRIVATE GROUP" />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Only members can read this group's posts, their replies and their
          polls.
        </Typography>
      </Box>
    );
  }

  const canPost = Boolean(postableIds?.includes(groupId));

  return (
    <Box
      sx={{ display: 'flex', flexDirection: 'column' }}
      data-testid="private-group-page"
    >
      {back}
      <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.5, mb: 1 }}>
        <Avatar group={group} size={56} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" fontWeight={700} noWrap>
            {group.groupName}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {memberLine(group, isSubscription, undefined)}
          </Typography>
        </Box>
      </Box>
      {group.description ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            display: '-webkit-box',
            mb: 1,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 3,
          }}
        >
          {group.description}
        </Typography>
      ) : null}
      <Box
        sx={{
          alignItems: 'center',
          color: 'text.secondary',
          display: 'flex',
          gap: 0.75,
          mb: 2,
        }}
      >
        <LockIcon sx={{ fontSize: 16 }} />
        <Typography variant="caption">
          {isSubscription
            ? 'Subscription group: only its owner posts here, and only members read it.'
            : 'Only members read these posts, their replies and their polls.'}
        </Typography>
      </Box>
      {canPost ? (
        <Button
          variant="contained"
          startIcon={<EditOutlinedIcon />}
          onClick={() => setComposeSeed({ groupId })}
          sx={{
            alignSelf: 'flex-start',
            borderRadius: 999,
            mb: 2,
            textTransform: 'none',
          }}
        >
          Post to this group
        </Button>
      ) : null}
      {search ? (
        <ResourceListDisplay
          styles={{ gap: 20 }}
          retryAttempts={3}
          listName={`private-group-${groupId}`}
          direction="VERTICAL"
          disableVirtualization
          disableScrollTracker
          returnType="JSON"
          loaderList={loaderList}
          search={search}
          listItem={listItem}
          loaderItem={renderFeedLoaderItem}
        />
      ) : (
        <LoaderState status="LOADING" />
      )}
    </Box>
  );
}
