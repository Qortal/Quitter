import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import {
  Box,
  Button,
  CircularProgress,
  Collapse,
  IconButton,
  Skeleton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { keyframes, styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { InlineMention } from './InlineMentions';
import { PostWrapper } from './PostWrapper';
import { RenderBoundary } from './RenderBoundary';
import { PollChoicePost } from './PollChoiceMark';
import { NewPostInput, type PostContent } from './NewPostInput';
import { LoaderItem } from './LoaderState';
import type { PostData } from './Post';
import { useReplies } from '../hooks/useReplies';
import {
  peekReplyCount,
  publishReplyCount,
  useReplyCountSnapshot,
} from '../hooks/replyCountStore';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useIntersectionObserver } from '../hooks/useIntersectionObserver';
import { useReplyPreviewVersion } from '../hooks/useReplyPreviewVersion';
import type { UseConversationThreadResult } from '../hooks/useConversationThread';
import { optimisticRepliesAtom } from '../state/global/optimisticReplies';
import { settledRemovedIdentifierSet } from '../state/global/removedContent';
import { useRemovedSnapshot } from '../hooks/useRemovedSnapshot';
import { expandNestedRepliesAtom } from '../state/global/settings';
import {
  discardComposerDraft,
  offerDraftUndo,
  replyDraftKey,
} from '../utils/composerDrafts';
import { focusReplyOnPage, glideRevealIntoView } from '../utils/pageScroll';
import { pageKeepsItsPlace } from '../utils/pagePlaces';
import {
  isPendingReplyBody,
  isTopLevelConversationReply,
  mergeReplyMetas,
  overlayRecognizedReplies,
  replyHasVisibleContent,
  previewShowsInThread,
  readReplyPreviews,
  countDescendantReplies,
  recognizedReplyCount,
  repliesStillArriving,
  retiredOptimisticIds,
  seededReplyPost,
  threadFamilyColor,
  threadFamilyPalette,
} from '../hooks/replyThread';

const THREAD_REVEAL_MS = 420;
/** Past this many cards, off-screen replies skip paint again (see index.css). */
const LONG_THREAD_CARDS = 80;
/**
 * Replies nested deeper than this line up under their parent instead of
 * indenting again, so the 4th reply in a chain sets the narrowest card.
 */
const MAX_INDENT_DEPTH = 3;

const threadReveal = keyframes`
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
`;

const ThreadRoot = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

function readyReplyCard(data: unknown): boolean {
  return replyHasVisibleContent(data);
}

function countReadyReplyCards(
  branches: UseConversationThreadResult['branches'],
  visible: PostData[] = []
): number {
  const seen = new Set<string>();
  const consider = (id: string | undefined, data: unknown) => {
    if (!id || seen.has(id) || !readyReplyCard(data)) return;
    seen.add(id);
  };
  for (const branch of Object.values(branches)) {
    for (const [id, post] of Object.entries(branch?.posts || {})) {
      consider(id, post?.data);
    }
  }
  for (const post of visible) {
    consider(post.qortalMetadata.identifier, post.data);
  }
  return seen.size;
}

const ThreadBranch = styled('div')({
  position: 'relative',
  minWidth: 0,
  '--card-gap': '6px',
  '--avatar-mid': '32px',
  '--avatar-left': '8px',
  '--toggle-left': '0px',
  '--toggle-pad': '8px',
  '--toggle-dot': '8px',
  '--stem-join': '14px',
  // Space a reply card's top margin leaves above it.
  '--card-top': '0px',
  // Extra room a capped reply leaves above itself for its link.
  '--drop-gap': '6px',
  '--stem-x':
    'calc(var(--toggle-left) + var(--toggle-pad) + var(--toggle-dot) / 2)',
  '&[data-depth="0"]': {
    '--card-gap': '8px',
  },
  '&[data-flat]': {
    paddingTop: 'var(--drop-gap)',
  },
  '@media (max-width: 1000px)': {
    '--card-gap': '0px',
    '--card-top': '6px',
    '--avatar-mid': '30px',
    '--avatar-left': '6px',
  },
});

const CardAnchor = styled('div')({
  position: 'relative',
  '&[data-branch="open"] [data-torq-post-card], &[data-branch="closed"] [data-torq-post-card], &[data-branch="open"] [data-torq-hidden-reply], &[data-branch="closed"] [data-torq-hidden-reply]':
    {
      paddingBottom: 42,
    },
});

const ChildStack = styled('div', {
  shouldForwardProp: (prop) => prop !== '$color',
})<{ $color: string }>(({ $color }) => ({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  '&[data-stem="root"]': {
    '--stem-gutter': '36px',
  },
  '&[data-stem="nested"]': {
    '--stem-gutter': '32px',
  },
  '@media (max-width: 1000px)': {
    '&[data-stem="root"], &[data-stem="nested"]': {
      '--stem-gutter': '22px',
    },
  },
  '&[data-stem="flat"]': {
    '--stem-gutter': '0px',
  },
  '&::before': {
    content: '""',
    position: 'absolute',
    left: 'calc(var(--stem-x) - 1px)',
    top: 'calc(var(--stem-join) * -1)',
    width: 2,
    height: 'calc(var(--stem-join) + 1px)',
    backgroundColor: $color,
    pointerEvents: 'none',
    zIndex: 2,
  },
}));

const ChildRow = styled('div', {
  shouldForwardProp: (prop) =>
    prop !== '$color' && prop !== '$last' && prop !== '$flat',
})<{ $color: string; $last?: boolean; $flat?: boolean }>(
  ({ $color, $last, $flat }) => ({
    position: 'relative',
    paddingLeft: 'var(--stem-gutter)',
    // Flat rows sit under their parent card: a rail here would cross it.
    '&::after':
      $last || $flat
        ? { content: 'none' }
        : {
            content: '""',
            position: 'absolute',
            left: 'calc(var(--stem-x) - 1px)',
            top: 0,
            width: 2,
            bottom: 0,
            backgroundColor: $color,
            borderRadius: 1,
            pointerEvents: 'none',
            zIndex: 1,
          },
  })
);

const AvatarLink = styled('span', {
  shouldForwardProp: (prop) => prop !== '$color',
})<{ $color: string }>(({ $color, theme }) => ({
  position: 'absolute',
  left: 'calc(var(--stem-x) - var(--stem-gutter) - 1px)',
  // Reaches up through the card's top margin to meet the stem.
  top: 'calc(var(--card-top) * -1)',
  width: 'calc(var(--avatar-left) - (var(--stem-x) - var(--stem-gutter)))',
  height: 'calc(var(--avatar-mid) + var(--card-top))',
  boxSizing: 'border-box',
  borderLeft: `2px solid ${$color}`,
  borderBottom: `2px solid ${$color}`,
  borderBottomLeftRadius: 12,
  pointerEvents: 'none',
  zIndex: 2,
  '&::after': {
    content: '""',
    position: 'absolute',
    width: 'var(--toggle-dot)',
    height: 'var(--toggle-dot)',
    borderRadius: '50%',
    backgroundColor: $color,
    boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
    right: 'calc(var(--toggle-dot) / -2)',
    bottom: 'calc(var(--toggle-dot) / -2)',
  },
}));

/**
 * A reply past MAX_INDENT_DEPTH keeps its parent's width, so its link drops
 * straight down from the toggle (or tag) above into the card's top edge.
 */
const DropLink = styled('span', {
  shouldForwardProp: (prop) => prop !== '$color',
})<{ $color: string }>(({ $color, theme }) => ({
  position: 'absolute',
  left: 'calc(var(--stem-x) - 1px)',
  top: 0,
  width: 2,
  height: 'calc(var(--drop-gap) + var(--card-top))',
  backgroundColor: $color,
  pointerEvents: 'none',
  zIndex: 2,
  '&::after': {
    content: '""',
    position: 'absolute',
    width: 'var(--toggle-dot)',
    height: 'var(--toggle-dot)',
    borderRadius: '50%',
    backgroundColor: $color,
    boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
    left: 'calc(1px - var(--toggle-dot) / 2)',
    bottom: 'calc(var(--toggle-dot) / -2)',
  },
}));

/**
 * A capped reply below the first only sits under its sibling's branch, so it
 * names the post it answers.
 */
const ReplyToRow = styled('div')({
  display: 'flex',
  paddingTop: 6,
});

const ReplyToTag = styled('span', {
  shouldForwardProp: (prop) => prop !== '$color',
})<{ $color: string }>(({ theme, $color }) => ({
  position: 'relative',
  zIndex: 1,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
  maxWidth: '100%',
  marginLeft: 'var(--toggle-left)',
  border: `1px solid ${alpha($color, 0.45)}`,
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.text.secondary,
  fontSize: 12,
  fontWeight: 650,
  lineHeight: 1.2,
  letterSpacing: '0.01em',
  padding: '4px 10px 4px 8px',
  borderRadius: 999,
  '&::before': {
    content: '""',
    width: 'var(--toggle-dot)',
    height: 'var(--toggle-dot)',
    borderRadius: '50%',
    backgroundColor: $color,
    flexShrink: 0,
  },
  '& > span': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
}));

const ThreadRail = styled('button', {
  shouldForwardProp: (prop) => prop !== '$last',
})<{ $last?: boolean }>(({ $last }) => ({
  appearance: 'none',
  border: 0,
  padding: 0,
  margin: 0,
  position: 'absolute',
  left: 'calc(var(--stem-x) - 8px)',
  top: 0,
  width: 18,
  height: $last ? 'var(--avatar-mid)' : '100%',
  background: 'transparent',
  cursor: 'pointer',
  zIndex: 1,
}));

const RailToggle = styled('button', {
  shouldForwardProp: (prop) => prop !== '$color' && prop !== '$loading',
})<{ $color: string; $loading?: boolean }>(({ theme, $color, $loading }) => ({
  position: 'absolute',
  zIndex: 4,
  left: 'var(--toggle-left)',
  bottom: 0,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  border: `1px solid ${alpha($color, 0.45)}`,
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.text.primary,
  font: 'inherit',
  fontSize: 12,
  fontWeight: 650,
  lineHeight: 1.2,
  letterSpacing: '0.01em',
  padding: '4px 10px 4px 8px',
  borderRadius: 999,
  cursor: 'pointer',
  boxShadow: `0 1px 2px ${alpha(theme.palette.common.black, 0.12)}`,
  '&:disabled': {
    cursor: 'default',
    opacity: 1,
    color: theme.palette.text.primary,
  },
  '&::before': $loading
    ? { content: 'none' }
    : {
        content: '""',
        width: 'var(--toggle-dot)',
        height: 'var(--toggle-dot)',
        borderRadius: '50%',
        backgroundColor: $color,
        flexShrink: 0,
      },
  '&:hover': {
    backgroundColor: alpha($color, theme.palette.mode === 'dark' ? 0.18 : 0.1),
  },
}));

const RevealMotion = styled('div', {
  shouldForwardProp: (prop) => prop !== '$open',
})<{ $open: boolean }>(({ $open }) => ({
  opacity: $open ? 1 : 0,
  transform: $open ? 'none' : 'translateY(-10px)',
  animation: $open ? `${threadReveal} ${THREAD_REVEAL_MS}ms ease` : 'none',
  transition: $open
    ? 'none'
    : `opacity ${THREAD_REVEAL_MS}ms ease, transform ${THREAD_REVEAL_MS}ms ease`,
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
    transform: 'none',
  },
}));

const ReplySkeletonCard = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5, 2, 1.5, 0),
}));

const BranchActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  padding: theme.spacing(0.25, 2, 0.75, 0),
}));

const ComposerWrap = styled('div')(({ theme }) => ({
  padding: theme.spacing(0, 2, 2, 0),
}));

const ComposerBar = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  padding: theme.spacing(0.5, 0, 1),
}));

const HighlightWrap = styled('div')({
  borderRadius: 16,
});

interface ReplyThreadProps {
  rootId: string;
  groupId?: number;
  thread: UseConversationThreadResult;
  focusId?: string | null;
  showHiddenRepliesOnMyPost?: boolean;
  onNewReply: (
    postId: string,
    postName: string,
    content: PostContent,
    groupId?: number
  ) => void | Promise<void>;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  onPostClick?: (
    postId: string,
    postName: string,
    focusReplyId?: string
  ) => void;
  onOpenReply?: (replyId: string, replyName: string) => void;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
}

interface ReplyNodeProps extends Omit<ReplyThreadProps, 'rootId'> {
  post: PostData;
  depth: number;
  familyColor: string;
  composingId: string | null;
  setComposingId: (id: string | null) => void;
  renderedIds: RenderedReplies;
}

function replyCountLabel(count: number) {
  return count === 1 ? 'Show 1 reply' : `Show ${count} replies`;
}

function hideReplyLabel(count: number) {
  return count === 1 ? 'Hide reply' : 'Hide replies';
}

/** Leaves out removed replies and the temp ids of replies that have published. */
function visibleMetaCount(
  metas: Array<{ identifier?: string }>,
  removedIds: Set<string>,
  retired: Set<string>
) {
  if (removedIds.size === 0 && retired.size === 0) return metas.length;
  return metas.filter(
    (meta) =>
      !meta.identifier ||
      (!removedIds.has(meta.identifier) && !retired.has(meta.identifier))
  ).length;
}

/**
 * Which parent shows each reply, so a reply listed under two parents renders
 * once. A parent that re-renders on its own keeps its children: the set of
 * ids alone made them look already shown and they vanished while scrolling.
 */
type RenderedReplies = Map<string, string>;

function claimReply(
  renderedIds: RenderedReplies,
  identifier: string,
  parentId: string
): boolean {
  const owner = renderedIds.get(identifier);
  if (owner !== undefined && owner !== parentId) return false;
  renderedIds.set(identifier, parentId);
  return true;
}

function takeUnseenPosts(
  posts: PostData[],
  renderedIds: RenderedReplies,
  parentId: string
) {
  return posts.filter((post) => {
    const identifier = post.qortalMetadata.identifier;
    return Boolean(identifier) && claimReply(renderedIds, identifier, parentId);
  });
}

function withCachedPreviews(
  posts: PostData[],
  parentId: string,
  retired: Set<string>,
  renderedIds: RenderedReplies,
  removedIds?: Set<string>
) {
  const visible = takeUnseenPosts(posts, renderedIds, parentId);
  for (const preview of readReplyPreviews(parentId) || []) {
    if (
      !preview.identifier ||
      !preview.userName ||
      retired.has(preview.identifier) ||
      removedIds?.has(preview.identifier) ||
      !previewShowsInThread(preview)
    ) {
      continue;
    }
    const seeded = seededReplyPost(preview, parentId) as unknown as PostData;
    const existingIndex = visible.findIndex(
      (post) => post.qortalMetadata.identifier === preview.identifier
    );
    if (existingIndex >= 0) {
      if (
        !replyHasVisibleContent(visible[existingIndex].data) &&
        replyHasVisibleContent(seeded.data)
      ) {
        visible[existingIndex] = seeded;
      }
      continue;
    }
    if (!claimReply(renderedIds, preview.identifier, parentId)) continue;
    visible.push(seeded);
  }
  return visible;
}

function claimedByNestedHover(
  thread: UseConversationThreadResult,
  rootId: string,
  optimistic: Array<{ id: string; parentId: string; publishedId?: string }>
): Set<string> {
  const parents = new Set<string>();
  for (const [parentId, branch] of Object.entries(thread.branches)) {
    if (parentId !== rootId) parents.add(parentId);
    for (const identifier of Object.keys(branch.posts)) {
      if (identifier !== rootId) parents.add(identifier);
    }
  }
  for (const post of thread.displayPosts(rootId)) {
    const identifier = post.qortalMetadata.identifier;
    if (identifier && identifier !== rootId) parents.add(identifier);
  }
  const claimed = new Set<string>();
  for (const parentId of parents) {
    for (const preview of readReplyPreviews(parentId) || []) {
      if (preview.identifier) claimed.add(preview.identifier);
    }
  }
  for (const item of optimistic) {
    if (item.parentId && item.parentId !== rootId) {
      claimed.add(item.publishedId || item.id);
    }
  }
  return claimed;
}

function collectExpandedChildIds(
  thread: UseConversationThreadResult,
  rootId: string
): Set<string> {
  const ids = new Set<string>();
  for (const [parentId, branch] of Object.entries(thread.branches)) {
    if (parentId === rootId || !branch.expanded) continue;
    for (const child of thread.displayPosts(parentId)) {
      const identifier = child.qortalMetadata.identifier;
      if (identifier) ids.add(identifier);
    }
  }
  return ids;
}

function ReplyNode(props: ReplyNodeProps) {
  const {
    post,
    depth,
    familyColor,
    groupId,
    thread,
    composingId,
    setComposingId,
    renderedIds,
    showHiddenRepliesOnMyPost,
    onNewReply,
    userAvatar,
    userName,
    isPublishing,
  } = props;
  const identifier = post.qortalMetadata.identifier;
  const author = post.qortalMetadata.name;
  const branch = thread.branches[identifier];
  const expanded = Boolean(branch?.expanded);
  const expandNestedReplies = useAtomValue(expandNestedRepliesAtom);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const railColor = familyColor;
  const prefetchRef = useRef<HTMLDivElement>(null);
  const nearViewport = useIntersectionObserver(prefetchRef, {
    threshold: 0.1,
    rootMargin: '160px',
    triggerOnce: true,
  });
  const shouldFetchReplies =
    nearViewport ||
    (!expandNestedReplies && !(branch?.bodiesLoaded || branch?.metasLoaded));
  const {
    count,
    directCount,
    isLoading: countLoading,
  } = useReplies(identifier, groupId, shouldFetchReplies);
  const { removed, now } = useRemovedSnapshot();
  const removedIds = useMemo(
    () => settledRemovedIdentifierSet(removed, now),
    [now, removed]
  );
  const retired = retiredOptimisticIds(optimisticReplies);
  const knownCount =
    branch &&
    (branch.bodiesLoaded ||
      branch.metasLoaded ||
      branch.rawMetas.length > 0 ||
      branch.metas.length > 0 ||
      (branch.inheritedMetas?.length || 0) > 0)
      ? visibleMetaCount(
          mergeReplyMetas(branch.rawMetas, branch.metas, branch.inheritedMetas),
          removedIds,
          retired
        )
      : null;
  const recognized = recognizedReplyCount(
    identifier,
    optimisticReplies,
    removedIds
  );
  const childCount = Math.max(knownCount ?? directCount ?? 0, recognized);
  const loadedDescendants = useMemo(
    () =>
      countDescendantReplies(
        thread.branches,
        identifier,
        removedIds,
        optimisticReplies
      ),
    [identifier, optimisticReplies, removedIds, thread.branches]
  );
  const replyTotal = Math.max(loadedDescendants, count, childCount);
  const previewCount = (readReplyPreviews(identifier) || []).filter(
    (item) => !removedIds.has(item.identifier)
  ).length;
  const userHidReplies = thread.hiddenReplyIds?.has(identifier) ?? false;
  const hasReplies = replyTotal > 0 || previewCount > 0 || recognized > 0;
  const childQueryPending =
    expandNestedReplies &&
    !userHidReplies &&
    !branch?.metasLoaded &&
    !branch?.bodiesLoaded;
  const open =
    !userHidReplies &&
    (expanded ||
      (expandNestedReplies &&
        (recognized > 0 ||
          previewCount > 0 ||
          hasReplies ||
          childQueryPending)));
  const [heldOpen, setHeldOpen] = useState(open);
  useEffect(() => {
    if (open) setHeldOpen(true);
  }, [open]);
  const listing = open || heldOpen;
  const branchPosts = listing
    ? overlayRecognizedReplies(
        thread.displayPosts(identifier),
        identifier,
        optimisticReplies
      ).filter((post) => !removedIds.has(post.qortalMetadata.identifier))
    : [];
  const visibleChildren = listing
    ? withCachedPreviews(
        branchPosts,
        identifier,
        retired,
        renderedIds,
        removedIds
      )
    : [];
  const alreadyShown = branchPosts.length - visibleChildren.length;
  // Listed replies whose body is still on its way hold a ghost each.
  const unreadChildren = visibleChildren.filter((child) =>
    isPendingReplyBody(child.data)
  ).length;
  const pendingSkeleton =
    open && childQueryPending && visibleChildren.length === 0 ? 1 : 0;
  const skeletonCount = open
    ? Math.max(
        pendingSkeleton,
        Math.min(
          3,
          unreadChildren +
            Math.max(0, childCount - visibleChildren.length - alreadyShown)
        )
      )
    : 0;
  const showComposer = composingId === identifier;
  const composerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showComposer) return;
    composerRef.current
      ?.querySelector<HTMLElement>('[data-testid="new-post-composer"]')
      ?.focus({ preventScroll: true });
  }, [showComposer]);

  useEffect(() => {
    if (nearViewport && childCount > 0 && !branch?.metasLoaded) {
      void thread.prefetch(identifier);
    }
  }, [
    branch?.metasLoaded,
    childCount,
    identifier,
    nearViewport,
    thread.prefetch,
  ]);

  const autoExpandKey = useRef<string | null>(null);
  useEffect(() => {
    if (!expandNestedReplies || userHidReplies) return;
    if ((branch?.metasLoaded || branch?.bodiesLoaded) && expanded) return;
    const key = `${identifier}:${thread.epoch ?? 0}`;
    if (autoExpandKey.current === key) return;
    autoExpandKey.current = key;
    void thread.expand(identifier);
  }, [
    branch?.bodiesLoaded,
    branch?.metasLoaded,
    expandNestedReplies,
    expanded,
    identifier,
    thread.epoch,
    thread.expand,
    userHidReplies,
  ]);

  // Replies the reader asked to see glide into view once they are on screen.
  const revealOnOpenRef = useRef(false);
  const stopRevealRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRevealRef.current(), []);
  const showReplies = () => {
    revealOnOpenRef.current = true;
    void thread.expand(identifier);
  };

  const toggleExpanded = () => {
    if (expandNestedReplies) {
      if (!open) showReplies();
      return;
    }
    if (open) thread.collapse(identifier);
    else showReplies();
  };

  const handleCardClick = () => {
    if (replyTotal > 0) toggleExpanded();
  };

  const handlePostActivate = (
    clickedId?: string,
    clickedName?: string,
    focusReplyId?: string
  ) => {
    const name = clickedName?.trim() || '';
    const opensAnotherPost = Boolean(
      clickedId &&
        name &&
        (clickedId !== identifier ||
          (focusReplyId && focusReplyId !== identifier))
    );
    if (opensAnotherPost) {
      props.onPostClick?.(clickedId as string, name, focusReplyId);
      return;
    }
    handleCardClick();
  };

  // The card is memoized. Fresh closures on every thread update would
  // re-render every reply card whenever any branch loads.
  const cardHandlersRef = useRef({ handlePostActivate, composingId });
  cardHandlersRef.current = { handlePostActivate, composingId };
  const handleCardActivate = useCallback(
    (clickedId?: string, clickedName?: string, focusReplyId?: string) =>
      cardHandlersRef.current.handlePostActivate(
        clickedId,
        clickedName,
        focusReplyId
      ),
    []
  );
  const handleCardReply = useCallback(
    () =>
      setComposingId(
        cardHandlersRef.current.composingId === identifier ? null : identifier
      ),
    [identifier, setComposingId]
  );

  const handleInlineReply = async (content: PostContent) => {
    await onNewReply(identifier, author, content, groupId);
    setComposingId(null);
    void thread.expand(identifier);
  };

  const publishedCount = useReplyCountSnapshot(identifier);
  const hasVisibleReply = visibleChildren.some((child) =>
    replyHasVisibleContent(child.data)
  );
  const shownChildren = visibleChildren.filter((child) =>
    replyHasVisibleContent(child.data)
  );
  const readyChildren = visibleChildren.filter((child) =>
    readyReplyCard(child.data)
  ).length;
  const moreRepliesComing =
    publishedCount.count > readyChildren &&
    (!publishedCount.settled ||
      Boolean(branch?.loading) ||
      Boolean(branch?.loadingMore) ||
      Boolean(open && branch && !branch.bodiesLoaded));
  const branchSettled =
    Boolean(branch?.bodiesLoaded) && !branch?.loading && !branch?.loadingMore;
  const awaitingReplies =
    open &&
    !hasVisibleReply &&
    (moreRepliesComing ||
      (!branchSettled &&
        (replyTotal > 0 ||
          childCount > 0 ||
          previewCount > 0 ||
          recognized > 0 ||
          Boolean(branch?.loading))));
  const firstShownId = shownChildren[0]?.qortalMetadata.identifier || '';
  const lastShownId =
    shownChildren[shownChildren.length - 1]?.qortalMetadata.identifier || '';
  useEffect(() => {
    if (!revealOnOpenRef.current || !open || !firstShownId) return;
    revealOnOpenRef.current = false;
    // The branch slides open, moving the replies as it goes. Measure once
    // they stop moving (or after 600ms), then glide them into view.
    let frame = 0;
    let lastTop: number | null = null;
    let still = 0;
    const started = performance.now();
    const settle = () => {
      const first = document.getElementById(`reply-${firstShownId}`);
      if (!first) return;
      const top = first.getBoundingClientRect().top;
      still = lastTop !== null && Math.abs(top - lastTop) < 1 ? still + 1 : 0;
      lastTop = top;
      if (still < 3 && performance.now() - started < 600) {
        frame = window.requestAnimationFrame(settle);
        return;
      }
      const last = document.getElementById(`reply-${lastShownId}`);
      stopRevealRef.current();
      stopRevealRef.current = glideRevealIntoView(first, last || first);
    };
    frame = window.requestAnimationFrame(settle);
    return () => window.cancelAnimationFrame(frame);
  }, [firstShownId, lastShownId, open]);

  const showReplyControl =
    hasReplies && (hasVisibleReply || awaitingReplies || !open);
  const keepMounted = Boolean(branch?.bodiesLoaded) || hasVisibleReply;
  const branchEdge = hasReplies ? (open ? 'open' : 'closed') : 'leaf';
  const flatChildren = depth >= MAX_INDENT_DEPTH;
  const revealChildren = shownChildren.length > 0 || skeletonCount > 0;

  return (
    <ThreadBranch
      ref={prefetchRef}
      data-testid={`reply-node-${identifier}`}
      data-reply-id={identifier}
      data-thread-depth={depth}
      data-depth={depth}
      data-flat={depth > MAX_INDENT_DEPTH ? '' : undefined}
      data-branch={branchEdge}
      data-rail-color={railColor}
      id={`reply-${identifier}`}
    >
      {depth > MAX_INDENT_DEPTH ? (
        <DropLink $color={railColor} aria-hidden />
      ) : depth > 0 ? (
        <AvatarLink $color={railColor} aria-hidden />
      ) : null}
      <CardAnchor data-branch={branchEdge}>
        <HighlightWrap>
          <PostWrapper
            post={post}
            ignoreHiddenUserFilter={showHiddenRepliesOnMyPost}
            onLike={props.onLike}
            onRetweet={props.onRetweet}
            onReply={handleCardReply}
            onShare={props.onShare}
            onEdit={props.onEdit}
            onDelete={props.onDelete}
            onClick={handleCardActivate}
            onUserClick={props.onUserClick}
            onHashtagClick={props.onHashtagClick}
            onFollow={props.onFollow}
            onUnfollow={props.onUnfollow}
            onOpenReply={props.onOpenReply}
            isReplyInThread
            showThreadReplyTo={false}
            threadDepth={depth}
            threadTint={familyColor}
            replyCountOverride={replyTotal}
          />
        </HighlightWrap>
        {showReplyControl ? (
          <RailToggle
            type="button"
            $color={railColor}
            $loading={awaitingReplies}
            disabled={awaitingReplies}
            onClick={() => (open ? thread.collapse(identifier) : showReplies())}
            data-testid={
              awaitingReplies
                ? `loading-replies-${identifier}`
                : open
                  ? `hide-replies-${identifier}`
                  : `show-replies-${identifier}`
            }
          >
            {awaitingReplies ? (
              <>
                <CircularProgress size={12} thickness={5} color="inherit" />
                Loading replies
              </>
            ) : open ? (
              hideReplyLabel(childCount || visibleChildren.length)
            ) : countLoading && childCount === 0 ? (
              'Show replies'
            ) : (
              replyCountLabel(replyTotal || previewCount || recognized)
            )}
          </RailToggle>
        ) : null}
      </CardAnchor>

      {showComposer ? (
        <ComposerWrap ref={composerRef}>
          <ComposerBar>
            <Typography variant="caption" color="text.secondary">
              Reply to @{author}
            </Typography>
            <IconButton
              size="small"
              aria-label="Close reply composer"
              data-close-x="plain"
              onClick={() => {
                // The ✕ throws the reply away, with a moment to undo it;
                // the card's reply button closes it and keeps the draft.
                const key = replyDraftKey(identifier);
                const discarded = discardComposerDraft(key);
                setComposingId(null);
                if (discarded) {
                  offerDraftUndo({
                    key,
                    draft: discarded,
                    reopen: () => setComposingId(identifier),
                  });
                }
              }}
              data-testid={`close-composer-${identifier}`}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </ComposerBar>
          <NewPostInput
            onPost={handleInlineReply}
            userAvatar={userAvatar}
            userName={userName}
            isPublishing={isPublishing}
            placeholder={`Reply to @${author}…`}
            replyingToGroupId={groupId}
            isReplying
            replyTo={{ name: author, identifier }}
            draftKey={replyDraftKey(identifier)}
          />
        </ComposerWrap>
      ) : null}

      <Collapse
        sx={{ '&.MuiCollapse-entered': { overflow: 'visible' } }}
        in={
          open &&
          (revealChildren ||
            Boolean(branch?.loading) ||
            Boolean(branch?.hasMore))
        }
        timeout={
          reduceMotion ? 0 : { enter: THREAD_REVEAL_MS, exit: THREAD_REVEAL_MS }
        }
        unmountOnExit={!keepMounted}
        onExited={() => {
          if (!keepMounted) setHeldOpen(false);
        }}
      >
        <RevealMotion $open={open}>
          {branch?.loading &&
          visibleChildren.length === 0 &&
          skeletonCount === 0 ? (
            <LoaderItem />
          ) : null}
          {revealChildren ? (
            <PollChoicePost postId={identifier}>
              <ChildStack
                $color={railColor}
                data-stem={
                  flatChildren ? 'flat' : depth === 0 ? 'root' : 'nested'
                }
                data-testid={`thread-children-${identifier}`}
              >
                {shownChildren.map((child, index) => {
                  const last =
                    index === shownChildren.length - 1 && skeletonCount === 0;
                  return (
                    <ChildRow
                      key={child.qortalMetadata?.identifier || index}
                      $color={railColor}
                      $last={last}
                      $flat={flatChildren}
                      data-testid={`thread-connector-${child.qortalMetadata?.identifier || index}`}
                      data-rail-color={railColor}
                      data-last-child={last ? 'true' : 'false'}
                    >
                      {flatChildren ? (
                        index > 0 ? (
                          <ReplyToRow>
                            <ReplyToTag
                              $color={railColor}
                              data-testid={`reply-to-${child.qortalMetadata?.identifier || index}`}
                            >
                              <span>
                                Replying to{' '}
                                <InlineMention
                                  name={author}
                                  onClick={
                                    props.onUserClick
                                      ? (event) => {
                                          event.stopPropagation();
                                          props.onUserClick?.(author);
                                        }
                                      : undefined
                                  }
                                />
                              </span>
                            </ReplyToTag>
                          </ReplyToRow>
                        ) : null
                      ) : (
                        <ThreadRail
                          type="button"
                          $last={last}
                          aria-label="Hide replies"
                          onClick={toggleExpanded}
                        />
                      )}
                      <RenderBoundary
                        label="This reply couldn’t be shown."
                        resetKey={child.qortalMetadata?.identifier}
                      >
                        <ReplyNode
                          {...props}
                          post={child}
                          depth={depth + 1}
                          familyColor={familyColor}
                        />
                      </RenderBoundary>
                    </ChildRow>
                  );
                })}
                {Array.from({ length: skeletonCount }, (_, index) => {
                  const last = index === skeletonCount - 1;
                  return (
                    <ChildRow
                      key={`pending-${index}`}
                      $color={railColor}
                      $last={last}
                      $flat={flatChildren}
                      data-testid={`reply-skeleton-${identifier}-${index}`}
                    >
                      <ReplySkeletonCard aria-hidden>
                        <Skeleton variant="circular" width={40} height={40} />
                        <Box sx={{ flex: 1 }}>
                          <Skeleton width="28%" height={18} />
                          <Skeleton width="72%" height={18} />
                        </Box>
                      </ReplySkeletonCard>
                    </ChildRow>
                  );
                })}
              </ChildStack>
            </PollChoicePost>
          ) : null}
          {branch?.hasMore ? (
            <BranchActions>
              <Button
                size="small"
                onClick={() => void thread.loadMore(identifier)}
                disabled={branch.loadingMore}
                data-testid={`load-more-${identifier}`}
              >
                {branch.loadingMore ? 'Loading…' : 'Load more'}
              </Button>
            </BranchActions>
          ) : null}
        </RevealMotion>
      </Collapse>
    </ThreadBranch>
  );
}

/** Ghost posts shown at most, however many replies are still coming. */
const MAX_GHOST_REPLIES = 5;
const GHOST_COUNT_WAIT_MS = 12_000;

export function ReplyThread(props: ReplyThreadProps) {
  const { rootId, thread, focusId } = props;
  const isPhone = usePhoneLayout();
  const replyCount = useReplyCountSnapshot(rootId);
  // Re-read the cached previews below when they change.
  useReplyPreviewVersion();
  const optimisticReplies = useAtomValue(optimisticRepliesAtom);
  const theme = useTheme();
  const familyPalette = threadFamilyPalette(theme.palette.mode, theme.torq?.id);
  const [composingId, setComposingId] = useState<string | null>(null);
  const nestedIds = collectExpandedChildIds(thread, rootId);
  const claimedNested = claimedByNestedHover(thread, rootId, optimisticReplies);
  const rootCandidates = thread.displayPosts(rootId).filter((post) => {
    const identifier = post.qortalMetadata.identifier;
    if (identifier && nestedIds.has(identifier)) return false;
    if (identifier && claimedNested.has(identifier)) return false;
    return isTopLevelConversationReply(post.data, rootId);
  });
  const renderedIds: RenderedReplies = new Map();
  const retired = retiredOptimisticIds(optimisticReplies);
  const rootPosts = withCachedPreviews(
    overlayRecognizedReplies(rootCandidates, rootId, optimisticReplies),
    rootId,
    retired,
    renderedIds
  );
  const rootBranch = thread.branches[rootId];
  const loadedReplyCount = countDescendantReplies(
    thread.branches,
    rootId,
    undefined,
    optimisticReplies
  );
  const readyCards = countReadyReplyCards(thread.branches, rootPosts);
  const stillArriving = repliesStillArriving(thread.branches);
  const listedDirect = rootBranch?.rawMetas.length ?? 0;
  const listShort = replyCount.settled && replyCount.directCount > listedDirect;
  const [listingMore, setListingMore] = useState(false);
  const listAttempt = useRef<string | null>(null);
  const listKey = `${rootId}:${replyCount.directCount}:${listedDirect}`;
  useEffect(() => {
    if (!rootId || loadedReplyCount <= 0) return;
    const prev = peekReplyCount(rootId);
    if (prev && loadedReplyCount <= prev.count) return;
    publishReplyCount(rootId, {
      count: loadedReplyCount,
      directCount: Math.max(listedDirect, rootPosts.length),
      settled: Boolean(rootBranch?.bodiesLoaded) && !rootBranch?.hasMore,
    });
  }, [
    listedDirect,
    loadedReplyCount,
    rootBranch?.bodiesLoaded,
    rootBranch?.hasMore,
    rootId,
    rootPosts.length,
  ]);
  useEffect(() => {
    if (!isPhone || !listShort) return;
    if (rootBranch?.loading || rootBranch?.loadingMore) return;
    if (listAttempt.current === listKey) return;
    listAttempt.current = listKey;
    let cancelled = false;
    setListingMore(true);
    void Promise.resolve(thread.expand(rootId)).finally(() => {
      if (!cancelled) setListingMore(false);
    });
    return () => {
      cancelled = true;
    };
  }, [
    isPhone,
    listKey,
    listShort,
    rootBranch?.loading,
    rootBranch?.loadingMore,
    rootId,
    thread.expand,
  ]);
  // A cached count or a listing can promise replies that never arrive
  // (hidden or deleted ones). Trust them only for a while.
  const [countWaitOver, setCountWaitOver] = useState(false);
  useEffect(() => {
    setCountWaitOver(false);
    const timer = window.setTimeout(
      () => setCountWaitOver(true),
      GHOST_COUNT_WAIT_MS
    );
    return () => window.clearTimeout(timer);
  }, [rootId]);
  const rootBodiesPending = rootBranch
    ? rootBranch.metas.filter(
        (meta) => meta.identifier && !rootBranch.posts[meta.identifier]
      ).length
    : 0;
  const rootFetching =
    thread.isLoadingRoot ||
    listingMore ||
    Boolean(rootBranch?.loading || rootBranch?.loadingMore) ||
    (rootBranch ? !rootBranch.bodiesLoaded : false) ||
    // A listed reply that never arrives (deleted, blocked) stops waiting.
    (rootBodiesPending > 0 && !countWaitOver);
  const countAhead =
    !countWaitOver &&
    replyCount.count > readyCards &&
    (!replyCount.settled || stillArriving);
  const expectedRoot = Math.max(
    rootBranch?.metas.length ?? 0,
    replyCount.directCount || 0
  );
  // A ghost post for each reply still on its way, where it will appear.
  const ghostReplies =
    rootFetching || countAhead
      ? Math.min(
          MAX_GHOST_REPLIES,
          Math.max(
            expectedRoot - rootPosts.length,
            rootPosts.length === 0 && rootFetching ? 1 : 0,
            countAhead ? 1 : 0
          )
        )
      : 0;
  const ghosts =
    ghostReplies > 0 ? (
      <Box
        data-testid="ghost-replies"
        aria-busy="true"
        aria-label="Loading replies"
      >
        {Array.from({ length: ghostReplies }, (_, index) => (
          <LoaderItem key={`ghost-${index}`} />
        ))}
      </Box>
    ) : null;
  const scrolledOptimistic = useRef<string | null>(null);
  useEffect(() => {
    const latest = optimisticReplies[optimisticReplies.length - 1];
    if (!latest) return;
    const id = latest.publishedId || latest.id;
    if (scrolledOptimistic.current === id) return;
    const node = document.getElementById(`reply-${id}`);
    if (!node) return;
    scrolledOptimistic.current = id;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [optimisticReplies, rootPosts, thread.branches]);

  useEffect(() => {
    // Back to this page: it stays where the reader left it.
    if (!focusId || pageKeepsItsPlace()) return;
    return focusReplyOnPage(focusId);
  }, [focusId]);

  // A reply whose body came back empty has nothing to show; one still on
  // its way shows as a ghost post where it will appear.
  const sentIds = new Set(
    optimisticReplies.flatMap((item) => [item.id, item.publishedId || ''])
  );
  const shownRootPosts = rootPosts.filter(
    (post) =>
      replyHasVisibleContent(post.data) ||
      isPendingReplyBody(post.data) ||
      sentIds.has(post.qortalMetadata.identifier)
  );

  if (shownRootPosts.length === 0) {
    if (ghosts) {
      return <ThreadRoot data-testid="reply-thread">{ghosts}</ThreadRoot>;
    }
    return (
      <Box sx={{ px: 2, py: 4, textAlign: 'center' }}>
        <Typography variant="body1" color="text.secondary">
          Be the first to reply to this post!
        </Typography>
      </Box>
    );
  }

  return (
    <ThreadRoot
      data-testid="reply-thread"
      data-long-thread={
        thread.loadedCardCount > LONG_THREAD_CARDS ? '' : undefined
      }
    >
      {shownRootPosts.map((post, index) =>
        isPendingReplyBody(post.data) ? (
          <Box
            key={post.qortalMetadata?.identifier || index}
            data-testid={`ghost-reply-${post.qortalMetadata?.identifier}`}
            aria-busy="true"
            aria-label="Loading reply"
          >
            <LoaderItem />
          </Box>
        ) : (
          <RenderBoundary
            key={post.qortalMetadata?.identifier || index}
            label="This reply couldn’t be shown."
            resetKey={post.qortalMetadata?.identifier}
          >
            <ReplyNode
              {...props}
              post={post}
              depth={0}
              familyColor={threadFamilyColor(index, familyPalette)}
              composingId={composingId}
              setComposingId={setComposingId}
              renderedIds={renderedIds}
            />
          </RenderBoundary>
        )
      )}
      {ghosts}
      {rootBranch?.hasMore ? (
        <BranchActions sx={{ px: 2 }}>
          <Button
            size="small"
            onClick={() => void thread.loadMore(rootId)}
            disabled={rootBranch.loadingMore}
            data-testid={`load-more-${rootId}`}
          >
            {rootBranch.loadingMore ? 'Loading…' : 'Load more'}
          </Button>
        </BranchActions>
      ) : null}
    </ThreadRoot>
  );
}
