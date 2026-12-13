import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import { HOVER_MEDIA } from '../styles/pressable';
import { Button, Divider, IconButton, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { NewPostInput, PostContent } from './NewPostInput';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { pageScrollTop, placeBelowPageHeader } from '../utils/pageScroll';
import { useGlobal } from 'qapp-core';
import { useRemovalPhase } from '../hooks/useRemovedSnapshot';
import { LoaderItem } from './LoaderState';
import { isOwnName } from '../utils/contentFilters';
import { useOwnNames } from '../hooks/useOwnNames';
import { useConversationRoot } from '../hooks/useConversationRoot';
import { useConversationThread } from '../hooks/useConversationThread';
import { ReplyThread } from './ReplyThread';
import { PollChoicePost } from './PollChoiceMark';
import { expandParentsForPreview } from '../hooks/replyThread';
import { replyDraftKey } from '../utils/composerDrafts';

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
  minHeight: 'var(--torq-page-min-height)',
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

const PageBody = styled('div')({
  position: 'relative',
});

const MainPostContainer = styled('div')(({ theme }) => ({
  padding: theme.spacing(3),
  borderBottom: `1px solid ${theme.palette.divider}`,
  '@media (max-width: 1000px)': {
    padding: theme.spacing(1.5, 1, 0),
  },
}));

/** What the opened reply answers, from the first post down, above it. */
const ConversationAbove = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

/** The line from one post to the reply under it. */
const ThreadLine = styled('div')(({ theme }) => ({
  width: 2,
  height: 14,
  marginLeft: 44,
  borderRadius: 1,
  backgroundColor: theme.palette.divider,
  '@media (max-width: 1000px)': {
    marginLeft: 26,
  },
}));

const ShowEarlierButton = styled(Button)(({ theme }) => ({
  alignSelf: 'flex-start',
  marginLeft: theme.spacing(3),
  textTransform: 'none',
  fontWeight: 600,
}));

/** Posts above the reply before the middle ones fold away. */
const MAX_SHOWN_ABOVE = 3;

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

  // A long chain shows its first post and the reply's parent; the ones
  // between open on a tap.
  const [allAboveFor, setAllAboveFor] = useState<string | null>(null);
  const ancestors = conversation.ancestors;
  const foldedAbove =
    allAboveFor !== postId && ancestors.length > MAX_SHOWN_ABOVE
      ? ancestors.length - 2
      : 0;
  const openAncestor = useCallback(
    (clickedId?: string, clickedName?: string) => {
      const name = clickedName?.trim() || '';
      if (clickedId && name) onPostClick(clickedId, name);
    },
    [onPostClick]
  );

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

  // Opened from an alert, the reply and what it answers come into view; the
  // posts before them are above. They stay put while the posts above load,
  // for a few seconds or until the reader scrolls. The browser moves the
  // page by itself as content above grows, so the reader's own input is
  // what counts.
  const aboveRef = useRef<HTMLDivElement>(null);
  const placingRef = useRef<{ postId: string; active: boolean } | null>(null);
  useLayoutEffect(() => {
    const box = aboveRef.current;
    if (!ancestors.length || explicitFocus || !box) return;
    if (placingRef.current?.postId !== postId) {
      // Only a page that opened at the top; one scrolled back to stays.
      placingRef.current = { postId, active: pageScrollTop() <= 4 };
    }
    const placing = placingRef.current;
    if (!placing.active) return;
    const place = () => {
      const parent = box.querySelector<HTMLElement>('[data-above-parent]');
      if (parent) placeBelowPageHeader(parent);
    };
    place();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(box);
    const inputs = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    const detach = () => {
      observer?.disconnect();
      window.clearTimeout(settled);
      for (const type of inputs) window.removeEventListener(type, finish);
    };
    function finish() {
      placing.active = false;
      detach();
    }
    const settled = window.setTimeout(finish, 5000);
    for (const type of inputs) {
      window.addEventListener(type, finish, { passive: true });
    }
    return detach;
  }, [ancestors.length, explicitFocus, foldedAbove, postId]);

  // A group post's replies are encrypted to the group too.
  const groupId = heroPost?.data?.groupId;
  const ownNames = useOwnNames();
  const showHiddenRepliesOnMyPost = isOwnName(heroName, ownNames);

  const thread = useConversationThread(heroId, groupId, {
    enabled: Boolean(heroPost && conversation.hasResource),
    focusId,
    expandParentIds,
  });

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
    </PageHeader>
  );

  return (
    <PageContainer>
      {header}

      {/* Loading shows where it happens: ghost replies in the thread. */}
      <PageBody>
        <MainPostContainer data-post-hero>
          {heroPost && !heroRemoved && ancestors.length > 0 ? (
            <ConversationAbove ref={aboveRef} data-post-above>
              {ancestors.map((ancestor, index) => {
                const folded =
                  foldedAbove > 0 && index > 0 && index < ancestors.length - 1;
                if (folded && index > 1) return null;
                return (
                  <Fragment key={ancestor.qortalMetadata.identifier}>
                    {index > 0 ? <ThreadLine /> : null}
                    {folded ? (
                      <ShowEarlierButton
                        size="small"
                        onClick={() => setAllAboveFor(postId)}
                      >
                        {foldedAbove === 1
                          ? 'Show 1 more reply'
                          : `Show ${foldedAbove} more replies`}
                      </ShowEarlierButton>
                    ) : (
                      <div
                        data-above-parent={
                          index === ancestors.length - 1 ? '' : undefined
                        }
                      >
                        <PostWrapper
                          post={ancestor}
                          isReplyInThread
                          onLike={onLike}
                          onRetweet={onRetweet}
                          onReply={onReply}
                          onShare={onShare}
                          onEdit={onEdit}
                          onDelete={onDelete}
                          onClick={openAncestor}
                          onUserClick={onUserClick}
                          onHashtagClick={onHashtagClick}
                          onFollow={onFollow}
                          onUnfollow={onUnfollow}
                          wide
                        />
                      </div>
                    )}
                  </Fragment>
                );
              })}
              <ThreadLine />
            </ConversationAbove>
          ) : null}
          {heroPost && !heroRemoved ? (
            <PostWrapper
              post={heroPost}
              parentShownAbove={ancestors.length > 0}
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
                <Button
                  variant="outlined"
                  onClick={conversation.retry}
                  sx={{ mt: 2, minHeight: 44 }}
                >
                  Try again
                </Button>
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
              replyTo={{ name: heroName, identifier: heroId }}
              draftKey={replyDraftKey(heroId)}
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
