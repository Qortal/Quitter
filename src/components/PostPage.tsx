import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import {
  CircularProgress,
  Divider,
  IconButton,
  LinearProgress,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { NewPostInput, PostContent } from './NewPostInput';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import { subscriptionsEnabledAtom } from '../state/global/settings';
import { useRemovalPhase } from '../hooks/useRemovedSnapshot';
import { LoaderItem } from './LoaderState';
import { sameUserName } from '../utils/contentFilters';
import { useConversationRoot } from '../hooks/useConversationRoot';
import { useConversationThread } from '../hooks/useConversationThread';
import { ReplyThread } from './ReplyThread';
import { PollChoicePost } from './PollChoiceMark';
import {
  expandParentsForPreview,
  repliesStillArriving,
} from '../hooks/replyThread';

/** Stop dimming the page if the node never finishes the first reply load. */
const REPLIES_DIM_MAX_MS = 10_000;

function hashReplyId(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#/, '').trim();
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const PageContainer = styled('div')({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
});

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
  '@media (max-width: 1000px)': {
    display: 'none',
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

const HeaderProgress = styled(LinearProgress)({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: -1,
  height: 2,
  backgroundColor: 'transparent',
});

/**
 * The post, the reply box and the replies dim while the first replies load,
 * so the page reads as still loading. The dim waits a moment before showing:
 * a thread that is already cached never flickers.
 */
const PageBody = styled('div')({
  position: 'relative',
  transition: 'opacity 260ms ease',
  '&[data-replies-loading]': {
    opacity: 0.5,
    transition: 'opacity 240ms ease 140ms',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&[data-replies-loading]': { transition: 'none' },
  },
});

const LoadingPillRow = styled('div')({
  position: 'sticky',
  top: 84,
  height: 0,
  zIndex: 11,
  display: 'flex',
  justifyContent: 'center',
  pointerEvents: 'none',
  '@media (max-width: 1000px)': {
    top: 12,
  },
});

const LoadingPill = styled('div')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  marginTop: theme.spacing(1.5),
  padding: theme.spacing(0.875, 1.75),
  borderRadius: 999,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.background.paper,
  color: theme.palette.text.primary,
  fontSize: 13,
  fontWeight: 650,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.45)'
      : '0 8px 24px rgba(0, 0, 0, 0.12)',
  animation: 'torqRepliesPillIn 220ms ease 140ms both',
  '@keyframes torqRepliesPillIn': {
    from: { opacity: 0, transform: 'translateY(-6px)' },
    to: { opacity: 1, transform: 'translateY(0)' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
  },
}));

const MainPostContainer = styled('div')(({ theme }) => ({
  padding: theme.spacing(3),
  borderBottom: `1px solid ${theme.palette.divider}`,
  '@media (max-width: 1000px)': {
    padding: theme.spacing(1.5, 1, 0),
  },
}));

const ReplyInputContainer = styled('div')(({ theme }) => ({
  padding: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.5),
  },
  '@media (max-width: 1000px)': {
    padding: '8px 2px 4px',
  },
}));

const RepliesContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  padding: theme.spacing(2, 0),
  overflowAnchor: 'auto',
}));

const PostNotFoundContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(8, 4),
  gap: theme.spacing(2),
  minHeight: '400px',
}));

const NotFoundIcon = styled('div')(({ theme }) => ({
  width: 120,
  height: 120,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '64px',
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.1), rgba(220, 38, 38, 0.05))'
      : 'linear-gradient(135deg, rgba(239, 68, 68, 0.08), rgba(220, 38, 38, 0.03))',
  border: `2px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(239, 68, 68, 0.2)'
      : 'rgba(239, 68, 68, 0.15)'
  }`,
  animation: 'fadeIn 0.5s ease-out',
  '@keyframes fadeIn': {
    from: {
      opacity: 0,
      transform: 'scale(0.8)',
    },
    to: {
      opacity: 1,
      transform: 'scale(1)',
    },
  },
}));

const NotFoundContent = styled('div')({
  textAlign: 'center',
  maxWidth: 400,
  animation: 'slideUp 0.5s ease-out 0.2s both',
  '@keyframes slideUp': {
    from: {
      opacity: 0,
      transform: 'translateY(20px)',
    },
    to: {
      opacity: 1,
      transform: 'translateY(0)',
    },
  },
});

const FetchErrorIcon = styled('div')(({ theme }) => ({
  width: 120,
  height: 120,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '64px',
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(251, 146, 60, 0.1), rgba(249, 115, 22, 0.05))'
      : 'linear-gradient(135deg, rgba(251, 146, 60, 0.08), rgba(249, 115, 22, 0.03))',
  border: `2px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(251, 146, 60, 0.2)'
      : 'rgba(251, 146, 60, 0.15)'
  }`,
  animation: 'fadeIn 0.5s ease-out',
  '@keyframes fadeIn': {
    from: {
      opacity: 0,
      transform: 'scale(0.8)',
    },
    to: {
      opacity: 1,
      transform: 'scale(1)',
    },
  },
}));

interface PostPageProps {
  postId: string;
  postName: string;
  focusReplyId?: string;
  onBack?: () => void;
  onNewReply?: (
    postId: string,
    postName: string,
    content: PostContent,
    groupId?: number
  ) => void | Promise<void>;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onPostClick?: (
    postId: string,
    postName: string,
    focusReplyId?: string
  ) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
  isPinned?: boolean;
}

export function PostPage({
  postId,
  postName,
  focusReplyId,
  onBack = () => {},
  onNewReply = () => {},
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
  userAvatar,
  userName = 'User',
  isPublishing = false,
  isPinned = false,
}: PostPageProps) {
  const { auth } = useGlobal();
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const conversation = useConversationRoot(postName, postId);
  const [hashFocus, setHashFocus] = useState<string | null>(hashReplyId);
  const [focusOverride, setFocusOverride] = useState<string | null>(null);
  const [overridePostId, setOverridePostId] = useState(postId);
  if (overridePostId !== postId) {
    setOverridePostId(postId);
    setFocusOverride(null);
  }

  useEffect(() => {
    const read = () => setHashFocus(hashReplyId());
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [postId, postName]);

  const openReply = useCallback((replyId: string) => {
    setFocusOverride(replyId);
  }, []);

  const heroPost = conversation.opened;
  const heroId = heroPost?.qortalMetadata.identifier || postId;
  const heroName = heroPost?.qortalMetadata.name || postName;
  const heroRemoved = useRemovalPhase(heroName, heroId) === 'gone';
  const explicitFocus = focusOverride || hashFocus || focusReplyId || null;
  const focusId =
    explicitFocus && explicitFocus !== heroId ? explicitFocus : null;
  const expandParentIds = useMemo(
    () => (focusId ? expandParentsForPreview(focusId) : []),
    [focusId]
  );
  const groupId = subscriptionsEnabled ? heroPost?.data?.groupId : undefined;
  const showHiddenRepliesOnMyPost = sameUserName(auth?.name, heroName);

  const thread = useConversationThread(heroId, groupId, {
    enabled: Boolean(heroPost && conversation.hasResource),
    focusId,
    expandParentIds,
  });

  const heroShown = Boolean(heroPost && !heroRemoved);
  const rootBranch = thread.branches[heroId];
  const repliesFetching =
    heroShown &&
    (thread.isLoadingRoot ||
      !rootBranch?.bodiesLoaded ||
      repliesStillArriving(thread.branches));
  // Only the first load dims the page. Load more, or a reply arriving later,
  // keeps the thread readable.
  const [repliesSettledFor, setRepliesSettledFor] = useState<string | null>(
    null
  );
  useEffect(() => {
    if (heroShown && !repliesFetching) setRepliesSettledFor(heroId);
  }, [heroId, heroShown, repliesFetching]);
  useEffect(() => {
    if (!heroShown) return;
    const timer = window.setTimeout(
      () => setRepliesSettledFor(heroId),
      REPLIES_DIM_MAX_MS
    );
    return () => window.clearTimeout(timer);
  }, [heroId, heroShown]);
  const dimForReplies = repliesFetching && repliesSettledFor !== heroId;

  const handleReplySubmit = useCallback(
    async (content: PostContent) => {
      if (!heroPost) {
        console.error('Cannot reply: post data not available');
        return;
      }

      await onNewReply(
        heroPost.qortalMetadata.identifier,
        heroPost.qortalMetadata.name,
        content,
        groupId
      );
    },
    [groupId, heroPost, onNewReply]
  );

  const handleHeroClick = useCallback(
    (clickedId?: string, clickedName?: string, quotedFocusId?: string) => {
      const name = clickedName?.trim() || '';
      if (!clickedId || !name) return;
      if (clickedId === heroId && !quotedFocusId) return;
      onPostClick(clickedId, name, quotedFocusId);
    },
    [heroId, onPostClick]
  );

  const focusPageReply = useCallback(() => {
    const field = document.querySelector<HTMLElement>(
      '[data-post-reply-composer] [data-testid="new-post-composer"]'
    );
    if (!field) {
      if (!heroPost) return;
      onReply(heroPost.qortalMetadata.identifier, heroPost.qortalMetadata.name);
      return;
    }
    field.focus({ preventScroll: true });
  }, [heroPost, onReply]);

  const header = (
    <PageHeader data-post-page-header>
      <BackButton onClick={onBack} size="small" aria-label="Back">
        <ArrowBackIcon />
      </BackButton>
      <Typography variant="h6" fontWeight={700}>
        Post
      </Typography>
      {dimForReplies ? (
        <HeaderProgress aria-hidden data-testid="replies-loading-progress" />
      ) : null}
    </PageHeader>
  );

  return (
    <PageContainer>
      {header}

      {dimForReplies ? (
        <LoadingPillRow>
          <LoadingPill role="status" data-testid="replies-loading-pill">
            <CircularProgress size={14} thickness={5} />
            Loading replies…
          </LoadingPill>
        </LoadingPillRow>
      ) : null}

      <PageBody
        data-replies-loading={dimForReplies ? '' : undefined}
        aria-busy={dimForReplies || undefined}
      >
        <MainPostContainer data-post-hero>
          {heroPost && !heroRemoved ? (
            <PostWrapper
              post={heroPost}
              ignoreContentFilter
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={focusPageReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              onClick={handleHeroClick}
              onUserClick={onUserClick}
              onHashtagClick={onHashtagClick}
              onFollow={onFollow}
              onUnfollow={onUnfollow}
              onOpenReply={openReply}
              isPinned={isPinned}
              repliesBelow
              wide
            />
          ) : conversation.isLoading ? (
            <LoaderItem />
          ) : heroRemoved ? (
            <PostNotFoundContainer>
              <NotFoundIcon>🔍</NotFoundIcon>
              <NotFoundContent>
                <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
                  Post deleted
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ lineHeight: 1.6 }}
                >
                  This post was removed.
                </Typography>
              </NotFoundContent>
            </PostNotFoundContainer>
          ) : conversation.hasResource === false ? (
            <PostNotFoundContainer>
              <NotFoundIcon>🔍</NotFoundIcon>
              <NotFoundContent>
                <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
                  Post Not Found
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ lineHeight: 1.6 }}
                >
                  This post may have been deleted, or the link you followed is
                  incorrect.
                </Typography>
              </NotFoundContent>
            </PostNotFoundContainer>
          ) : (
            <PostNotFoundContainer>
              <FetchErrorIcon>⚠️</FetchErrorIcon>
              <NotFoundContent>
                <Typography variant="h5" fontWeight={700} sx={{ mb: 1 }}>
                  Couldn't Fetch Post
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ lineHeight: 1.6 }}
                >
                  We're having trouble loading this post. Please try again later
                  or check your connection.
                </Typography>
              </NotFoundContent>
            </PostNotFoundContainer>
          )}
        </MainPostContainer>

        {auth?.name && heroPost && !heroRemoved ? (
          <ReplyInputContainer data-post-reply-composer="">
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Reply to this post
            </Typography>
            <NewPostInput
              onPost={handleReplySubmit}
              userAvatar={userAvatar}
              userName={userName}
              isPublishing={isPublishing}
              placeholder="Post your reply..."
              replyingToGroupId={groupId}
              isReplying={true}
            />
          </ReplyInputContainer>
        ) : null}

        <Divider />

        <RepliesContainer>
          <Typography variant="h6" fontWeight={700} sx={{ px: 2, mb: 2 }}>
            Replies
          </Typography>
          {heroPost && !heroRemoved ? (
            <PollChoicePost postId={heroId}>
              <ReplyThread
                rootId={heroId}
                groupId={groupId}
                thread={thread}
                focusId={focusId}
                showHiddenRepliesOnMyPost={showHiddenRepliesOnMyPost}
                onNewReply={onNewReply}
                onLike={onLike}
                onRetweet={onRetweet}
                onShare={onShare}
                onEdit={onEdit}
                onDelete={onDelete}
                onUserClick={onUserClick}
                onHashtagClick={onHashtagClick}
                onFollow={onFollow}
                onUnfollow={onUnfollow}
                onPostClick={onPostClick}
                onOpenReply={openReply}
                userAvatar={userAvatar}
                userName={userName}
                isPublishing={isPublishing}
              />
            </PollChoicePost>
          ) : null}
        </RepliesContainer>
      </PageBody>
    </PageContainer>
  );
}
