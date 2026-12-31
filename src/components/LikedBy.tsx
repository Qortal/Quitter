import { appLinksAsNames } from '../utils/appMentions';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ElementType,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  stopPostCardNavigation,
  suppressPostNavigation,
} from '../utils/textSelection';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import { useRemovalPhase } from '../hooks/useRemovedSnapshot';
import { useVanishingItems, Vanishing } from './Vanish';
import { PollChoiceMark } from './PollChoiceMark';
import { HiddenReplyRow } from './HiddenReplyRow';
import { hiddenUsersAtom } from '../state/global/settings';
import { isHiddenUser, isOwnName } from '../utils/contentFilters';
import { pollChoiceFor } from '../utils/pollChoice';
import {
  placeHoverPanel,
  topBarsEdge,
  type HoverPanelPlacement,
} from '../utils/hoverPanelPlacement';
import {
  Box,
  Button,
  CircularProgress,
  Drawer,
  IconButton,
  Popper,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useAtomValue } from 'jotai';
import { styled } from '@mui/system';
import { alpha, type Theme } from '@mui/material/styles';
import AddCommentOutlinedIcon from '@mui/icons-material/AddCommentOutlined';
import AttachFileOutlinedIcon from '@mui/icons-material/AttachFileOutlined';
import AudiotrackOutlinedIcon from '@mui/icons-material/AudiotrackOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import FavoriteIcon from '@mui/icons-material/Favorite';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import RepeatIcon from '@mui/icons-material/Repeat';
import ReplyOutlinedIcon from '@mui/icons-material/ReplyOutlined';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import {
  COMMENT_MEDIA_LABEL,
  commentPreviewMedia,
  kindsFromMediaLabel,
  orderCommentMedia,
  type CommentMediaKind,
} from '../utils/commentPreviewMedia';
import {
  reactionSetHas,
  reactionUserNameSet,
  type ReactionUser,
} from '../hooks/reactionUsers';
import type { ReplyPreview } from '../hooks/useReplyThread';
import type { Liker } from '../hooks/useLikes';
import { WithRevRing } from './WithRevRing';
import { QortalAvatar } from './QortalAvatar';
import {
  formatSuperLikeQort,
  superLikeMarkFor,
  type SuperLikeMark,
} from '../utils/superLikes';
import { SUPER_GOLD, superGoldText } from './superlikes/superLikeStyle';
import { withQuietBoundary } from './RenderBoundary';

export type ReactionKind = 'like' | 'repost' | 'reply';

const REPLY_ACCENT = 'var(--torq-accent, #1d9bf0)';
const COMMENT_PREVIEW_LIMIT = 160;

const REACTION_COPY: Record<
  ReactionKind,
  {
    accent: string;
    empty: string;
    loading: string;
    title: (count: number) => string;
  }
> = {
  like: {
    accent: 'var(--torq-like, #f91880)',
    empty: 'No likes yet',
    loading: 'Loading likes',
    title: (count) =>
      count === 1 ? 'Liked by 1 person' : `Liked by ${count} people`,
  },
  repost: {
    accent: 'var(--torq-repost, #00ba7c)',
    empty: 'No reposts yet',
    loading: 'Loading reposts',
    title: (count) =>
      count === 1 ? 'Reposted by 1 person' : `Reposted by ${count} people`,
  },
  reply: {
    accent: REPLY_ACCENT,
    empty: 'Write a quick reply',
    loading: 'Loading comments',
    title: (count) =>
      count === 0
        ? 'Comments'
        : count === 1
          ? '1 comment'
          : `${count} comments`,
  },
};

const CountText = styled(Typography, {
  shouldForwardProp: (prop) =>
    prop !== '$interactive' &&
    prop !== '$accentColor' &&
    prop !== '$underline' &&
    prop !== '$joined',
})<{
  /** Passed on to Typography, which renders as this element. */
  component?: ElementType;
  /** For when it renders as a button. */
  type?: 'button';
  $interactive?: boolean;
  $accentColor?: string;
  $underline?: boolean;
  $joined?: boolean;
}>(
  ({
    theme,
    $interactive,
    $accentColor,
    $underline = true,
    $joined = false,
  }) => ({
    appearance: 'none',
    border: 0,
    background: 'transparent',
    color: $accentColor || theme.palette.text.secondary,
    cursor: $interactive ? 'pointer' : 'default',
    font: 'inherit',
    lineHeight: 'inherit',
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    touchAction: 'manipulation',
    borderRadius: 6,
    padding: '2px 4px',
    marginLeft: -4,
    transition: 'background-color 0.15s ease, text-decoration-color 0.15s ease',
    '@media (pointer: coarse)': {
      minWidth: 32,
      minHeight: 32,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '6px 8px',
    },
    ...($interactive
      ? {
          '&:hover': {
            textDecoration: $underline ? 'underline' : 'none',
            ...($underline ? { textUnderlineOffset: '3px' } : {}),
            ...($joined
              ? {}
              : {
                  backgroundColor: $accentColor
                    ? `${$accentColor}1f`
                    : theme.palette.mode === 'dark'
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.06)',
                }),
          },
        }
      : {}),
  })
);

const HoverRoot = styled(Box, {
  shouldForwardProp: (prop) => prop !== '$accent' && prop !== '$interactive',
})<{
  /** Passed on to Box, which renders as this element. */
  component?: ElementType;
  $accent: string;
  $interactive?: boolean;
}>(({ $accent, $interactive }) => ({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 0,
  borderRadius: 999,
  paddingRight: 8,
  transition: 'background-color 0.15s ease',
  ...($interactive
    ? {
        '&:hover': {
          backgroundColor: `color-mix(in srgb, ${$accent} 16%, transparent)`,
        },
      }
    : {}),
}));

/** Hover bridge between the count and its panel. */
const HOVER_PANEL_GAP = 10;

const HoverPanel = styled(Box, {
  shouldForwardProp: (prop) => prop !== '$below',
})<{ $below?: boolean }>(({ $below }) => ({
  position: 'absolute',
  left: '50%',
  ...($below
    ? { top: '100%', paddingTop: HOVER_PANEL_GAP }
    : { bottom: '100%', paddingBottom: HOVER_PANEL_GAP }),
  transform: 'translateX(-50%)',
  width: 'max-content',
  maxWidth: 'min(420px, calc(100vw - 32px))',
  zIndex: 1,
}));

const Panel = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  width: 'max-content',
  maxWidth: '100%',
  backgroundColor: theme.palette.background.paper,
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 3px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.3)'
      : '0 1px 3px rgba(0, 0, 0, 0.06), 0 4px 12px rgba(0, 0, 0, 0.1)',
}));

const PanelHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 1.25, 1.25, 2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  touchAction: 'none',
}));

const AccountRow = styled('button', {
  shouldForwardProp: (prop) => prop !== '$fill',
})<{ $fill?: boolean }>(({ theme, $fill }) => ({
  display: 'flex',
  alignItems: 'center',
  alignSelf: 'stretch',
  gap: theme.spacing(1.25),
  width: $fill ? '100%' : 'auto',
  maxWidth: '100%',
  minWidth: 0,
  border: 0,
  background: 'transparent',
  textAlign: 'left',
  padding: theme.spacing(1, 2),
  cursor: 'pointer',
  color: theme.palette.text.primary,
  transition: 'background-color 0.15s ease',
  '&:hover, &:focus-visible': {
    outline: 'none',
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(0, 0, 0, 0.04)',
  },
}));

const CommentAccountButton = styled('button')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  minWidth: 0,
  maxWidth: '100%',
  flex: '0 1 auto',
  border: 0,
  borderRadius: theme.spacing(0.75),
  background: 'transparent',
  textAlign: 'left',
  padding: theme.spacing(0.25, 0.5),
  margin: theme.spacing(-0.25, -0.5),
  cursor: 'pointer',
  color: theme.palette.text.primary,
  '&:hover .comment-name, &:focus-visible .comment-name': {
    textDecoration: 'underline',
  },
  '&:focus-visible': {
    outline: 'none',
  },
}));

const DrawerHandle = styled(Box)(({ theme }) => ({
  alignItems: 'center',
  display: 'flex',
  flexShrink: 0,
  justifyContent: 'center',
  padding: '12px 0 8px',
  touchAction: 'none',
  width: '100%',
  '&::after': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(0, 0, 0, 0.18)',
    borderRadius: 999,
    content: '""',
    height: 4,
    width: 36,
  },
}));

const SheetFrame = styled(Box)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  borderTopLeftRadius: 20,
  borderTopRightRadius: 20,
  boxShadow: (theme as Theme).shadows[16],
  display: 'flex',
  flexDirection: 'column',
  maxHeight: 'calc(var(--torq-app-height) * 0.75)',
  overflow: 'hidden',
  paddingBottom: 'env(safe-area-inset-bottom)',
}));

function ReactionBadges({
  liked,
  reposted,
  commented,
}: {
  liked?: boolean;
  reposted?: boolean;
  commented?: boolean;
}) {
  if (!liked && !reposted && !commented) return null;
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        ml: 'auto',
        flexShrink: 0,
      }}
      aria-label="Also reacted"
    >
      {liked ? (
        <Tooltip title="Liked">
          <FavoriteIcon
            data-testid="also-liked"
            sx={{ fontSize: 14, color: 'var(--torq-like, #f91880)' }}
          />
        </Tooltip>
      ) : null}
      {reposted ? (
        <Tooltip title="Reposted">
          <RepeatIcon
            data-testid="also-reposted"
            sx={{ fontSize: 14, color: 'var(--torq-repost, #00ba7c)' }}
          />
        </Tooltip>
      ) : null}
      {commented ? (
        <Tooltip title="Commented">
          <ChatBubbleOutlineIcon
            data-testid="also-commented"
            sx={{ fontSize: 14, color: REPLY_ACCENT }}
          />
        </Tooltip>
      ) : null}
    </Box>
  );
}

function truncateComment(text: string) {
  if (text.length <= COMMENT_PREVIEW_LIMIT) return text;
  return `${text.slice(0, COMMENT_PREVIEW_LIMIT).trimEnd()}…`;
}

const COMMENT_MEDIA_ICON: Record<CommentMediaKind, typeof ImageOutlinedIcon> = {
  image: ImageOutlinedIcon,
  video: VideocamOutlinedIcon,
  gif: GifBoxOutlinedIcon,
  poll: PollOutlinedIcon,
  audio: AudiotrackOutlinedIcon,
  file: AttachFileOutlinedIcon,
};

function commentMediaKinds(comment: ReplyPreview): CommentMediaKind[] {
  if (comment.isEncrypted) return [];
  const parsed = commentPreviewMedia(comment.text, {
    name: comment.userName,
    identifier: comment.identifier,
  });
  return orderCommentMedia([
    ...(comment.mediaKinds || []),
    ...parsed.kinds,
    ...kindsFromMediaLabel(comment.mediaLabel),
  ]);
}

/** The comment as written, with each paragraph on its own line. */
function writtenCommentText(comment: ReplyPreview): string {
  if (!comment.body) return comment.text;
  return appLinksAsNames(comment.body)
    .replace(/@\{([^}]+)\}/g, '@$1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function commentPreviewText(comment: ReplyPreview): string {
  if (comment.isEncrypted) return 'Encrypted comment';
  const parsed = commentPreviewMedia(writtenCommentText(comment), {
    name: comment.userName,
    identifier: comment.identifier,
  });
  if (parsed.text) return truncateComment(parsed.text);
  if (
    (comment.mediaKinds && comment.mediaKinds.length > 0) ||
    parsed.kinds.length > 0 ||
    kindsFromMediaLabel(comment.mediaLabel).length > 0
  ) {
    return '';
  }
  if (comment.bodyState === 'loading') return 'Loading comment…';
  if (comment.bodyState === 'unavailable') {
    return 'Couldn’t load this comment yet';
  }
  return comment.mediaLabel || 'Commented';
}

function CommentMediaMarks({ kinds }: { kinds: CommentMediaKind[] }) {
  if (kinds.length === 0) return null;
  return (
    <Box
      data-testid="comment-media"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}
    >
      {kinds.map((kind) => {
        const Icon = COMMENT_MEDIA_ICON[kind];
        const label = COMMENT_MEDIA_LABEL[kind];
        return (
          <Box
            key={kind}
            component="span"
            data-testid={`comment-media-${kind}`}
            aria-label={label}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.4,
              px: 0.75,
              height: 22,
              borderRadius: '999px',
              border: '1px solid',
              borderColor: 'divider',
              color: 'text.secondary',
              fontSize: 11,
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            <Icon sx={{ fontSize: 14 }} />
            {label}
          </Box>
        );
      })}
    </Box>
  );
}

function QuickReplyPrompt({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      data-testid="reply-quick-compose"
      disabled={disabled}
      onClick={onClick}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1.25,
        width: '100%',
        alignSelf: 'stretch',
        boxSizing: 'border-box',
        border: 0,
        background: 'transparent',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        px: 2,
        py: 3.25,
        color: 'inherit',
        transition: 'background-color 0.15s ease',
        '&:hover:not(:disabled), &:focus-visible:not(:disabled)': {
          outline: 'none',
          backgroundColor:
            'color-mix(in srgb, var(--torq-accent) 18%, transparent)',
        },
      }}
    >
      <Box
        sx={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor:
            'color-mix(in srgb, var(--torq-accent) 8%, transparent)',
          color: REPLY_ACCENT,
        }}
      >
        <AddCommentOutlinedIcon sx={{ fontSize: 22 }} />
      </Box>
      <Typography variant="subtitle2" fontWeight={700}>
        Write a quick reply
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Be the first to comment
      </Typography>
    </Box>
  );
}

function QuickReplyIconButton({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick?: (event: MouseEvent) => void;
}) {
  return (
    <Tooltip title="Write a quick reply" placement="top">
      <span>
        <IconButton
          size="small"
          data-testid="reply-quick-compose-icon"
          aria-label="Write a quick reply"
          disabled={disabled}
          onClick={onClick}
          sx={{
            color: REPLY_ACCENT,
            '&:hover': {
              backgroundColor:
                'color-mix(in srgb, var(--torq-accent) 10%, transparent)',
            },
          }}
        >
          <AddCommentOutlinedIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </span>
    </Tooltip>
  );
}

function CommentsLoader() {
  return (
    <Box
      data-testid="reply-comments-loader"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1.5,
        px: 2,
        py: 3.5,
      }}
    >
      <Box
        sx={{
          position: 'relative',
          width: 48,
          height: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <CircularProgress
          size={48}
          thickness={2.6}
          sx={{ color: REPLY_ACCENT, position: 'absolute' }}
        />
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              'color-mix(in srgb, var(--torq-accent) 8%, transparent)',
          }}
        >
          <ChatBubbleOutlineIcon sx={{ fontSize: 18, color: REPLY_ACCENT }} />
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" fontWeight={600}>
        Loading comments…
      </Typography>
    </Box>
  );
}

const NO_NAMES: string[] = [];

/** Whether a reply's author is someone the viewer hid, given who it answers. */
type HiddenAuthorCheck = (userName: string, parentAuthor?: string) => boolean;

function CommentNode({
  comment,
  parentAuthor,
  isHiddenAuthor,
  compact,
  replyDisabled,
  onSelect,
  onReply,
  onOpen,
  likedNames,
  repostedNames,
  pollChoices,
  superLikes,
}: {
  comment: ReplyPreview;
  parentAuthor?: string;
  isHiddenAuthor?: HiddenAuthorCheck;
  compact?: boolean;
  replyDisabled?: boolean;
  onSelect?: (userName: string) => void;
  onReply?: (comment: ReplyPreview) => void;
  onOpen?: (comment: ReplyPreview) => void;
  likedNames?: Set<string>;
  repostedNames?: Set<string>;
  pollChoices?: Record<string, string>;
  superLikes?: Record<string, SuperLikeMark>;
}) {
  const preview = commentPreviewText(comment);
  // A reply that carries a SuperLike the post's checked payments include.
  const superLike = superLikeMarkFor(
    superLikes,
    comment.superLikeSignature,
    comment.userName
  );
  const mediaKinds = commentMediaKinds(comment);
  const pollChoice = pollChoiceFor(pollChoices, comment.userName);
  const canReply =
    Boolean(onReply) && !comment.identifier.startsWith('optimistic-');
  const canOpen =
    Boolean(onOpen) && !comment.identifier.startsWith('optimistic-');
  const removal = useRemovalPhase(comment.userName, comment.identifier);
  const [showHidden, setShowHidden] = useState(false);
  // A checked SuperLike's message shows even from someone the viewer hid.
  const hidden =
    !showHidden &&
    !superLike &&
    Boolean(isHiddenAuthor?.(comment.userName, parentAuthor));

  const openReply = (event: { stopPropagation(): void }) => {
    event.stopPropagation();
    if (!canOpen) return;
    onOpen?.(comment);
  };

  return (
    <Box data-testid={`reply-comment-${comment.identifier}`}>
      {hidden ? (
        <HiddenReplyRow compact onShow={() => setShowHidden(true)} />
      ) : (
        <Vanishing active={removal === 'vanishing'}>
          <Box
            data-testid={
              canOpen ? `open-reply-${comment.identifier}` : undefined
            }
            role={canOpen ? 'button' : undefined}
            tabIndex={canOpen ? 0 : undefined}
            aria-label={
              canOpen ? `Open reply by ${comment.userName}` : undefined
            }
            onClick={canOpen ? openReply : undefined}
            onKeyDown={
              canOpen
                ? (event: KeyboardEvent) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    openReply(event);
                  }
                : undefined
            }
            data-superlike-reply={superLike ? '' : undefined}
            sx={{
              borderRadius: 1.5,
              border: '1px solid',
              borderColor: superLike ? alpha(SUPER_GOLD, 0.55) : 'divider',
              backgroundColor: (theme) =>
                superLike
                  ? alpha(
                      SUPER_GOLD,
                      theme.palette.mode === 'dark' ? 0.1 : 0.08
                    )
                  : theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.04)'
                    : 'rgba(0, 0, 0, 0.03)',
              px: 1,
              py: 0.75,
              cursor: canOpen ? 'pointer' : 'default',
              '&:hover, &:focus-visible': canOpen
                ? {
                    backgroundColor: (theme) =>
                      theme.palette.mode === 'dark'
                        ? 'rgba(255, 255, 255, 0.07)'
                        : 'rgba(0, 0, 0, 0.05)',
                    outline: 'none',
                  }
                : undefined,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
              <WithRevRing name={comment.userName}>
                <QortalAvatar
                  name={comment.userName}
                  revRing={false}
                  lazy
                  alt=""
                  sx={{
                    width: compact ? 28 : 34,
                    height: compact ? 28 : 34,
                    border: '1px solid',
                    borderColor: 'divider',
                    flexShrink: 0,
                  }}
                >
                  {comment.userName[0]?.toUpperCase()}
                </QortalAvatar>
              </WithRevRing>
              <CommentAccountButton
                type="button"
                aria-label={`Open @${comment.userName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect?.(comment.userName);
                }}
              >
                <Typography
                  className="comment-name"
                  variant="body2"
                  fontWeight={700}
                  noWrap
                  sx={{ lineHeight: 1.25, maxWidth: '100%' }}
                >
                  {comment.userName}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  sx={{ maxWidth: '100%' }}
                >
                  @{comment.userName}
                </Typography>
              </CommentAccountButton>
              {pollChoice ? <PollChoiceMark text={pollChoice} /> : null}
              {superLike ? (
                <Box
                  component="span"
                  data-testid="comment-superlike-mark"
                  aria-label={`SuperLike ${superLike.emoji}${
                    superLike.amount != null
                      ? `, ${formatSuperLikeQort(superLike.amount)} QORT`
                      : ''
                  }`}
                  sx={{
                    alignItems: 'center',
                    alignSelf: 'center',
                    bgcolor: (theme) =>
                      alpha(
                        SUPER_GOLD,
                        theme.palette.mode === 'dark' ? 0.18 : 0.14
                      ),
                    borderRadius: 999,
                    color: superGoldText,
                    display: 'inline-flex',
                    flexShrink: 0,
                    fontSize: 12,
                    fontWeight: 750,
                    gap: 0.375,
                    px: 0.75,
                    py: 0.125,
                  }}
                >
                  <span aria-hidden>{superLike.emoji}</span>
                  {superLike.amount != null
                    ? formatSuperLikeQort(superLike.amount)
                    : null}
                </Box>
              ) : null}
              <Box sx={{ flex: 1 }} />
              <ReactionBadges
                liked={
                  likedNames
                    ? reactionSetHas(likedNames, comment.userName)
                    : false
                }
                reposted={
                  repostedNames
                    ? reactionSetHas(repostedNames, comment.userName)
                    : false
                }
              />
              {canReply ? (
                <Tooltip
                  title={`Reply to @${comment.userName}`}
                  placement="top"
                >
                  <span>
                    <IconButton
                      size="small"
                      data-testid={`reply-to-${comment.identifier}`}
                      aria-label={`Reply to @${comment.userName}`}
                      disabled={replyDisabled}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (replyDisabled) return;
                        onReply?.(comment);
                      }}
                      sx={{
                        mt: compact ? '-2px' : 0,
                        color: REPLY_ACCENT,
                        '&:hover': {
                          backgroundColor:
                            'color-mix(in srgb, var(--torq-accent) 10%, transparent)',
                        },
                      }}
                    >
                      <ReplyOutlinedIcon sx={{ fontSize: compact ? 16 : 18 }} />
                    </IconButton>
                  </span>
                </Tooltip>
              ) : null}
            </Box>
            {preview ? (
              <Typography
                variant="body2"
                color={
                  comment.isEncrypted || !comment.text
                    ? 'text.secondary'
                    : 'text.primary'
                }
                sx={{
                  mt: 0.5,
                  lineHeight: 1.4,
                  fontStyle:
                    comment.isEncrypted || !comment.text ? 'italic' : 'normal',
                  display: '-webkit-box',
                  WebkitLineClamp: 4,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  overflowWrap: 'anywhere',
                  whiteSpace: 'pre-line',
                  minWidth: 0,
                }}
              >
                {preview}
              </Typography>
            ) : null}
            {mediaKinds.length > 0 ? (
              <Box sx={{ mt: preview ? 0.5 : 0 }}>
                <CommentMediaMarks kinds={mediaKinds} />
              </Box>
            ) : null}
          </Box>
        </Vanishing>
      )}
      {comment.replies.length > 0 ? (
        <Box
          sx={{
            mt: 1.25,
            ml: compact ? 1.5 : 2,
            pl: 1.25,
            borderLeft: '2px solid',
            borderColor: 'divider',
            display: 'flex',
            flexDirection: 'column',
            gap: 1.25,
          }}
        >
          {comment.replies.map((reply) => (
            <CommentNode
              key={reply.identifier}
              comment={reply}
              parentAuthor={comment.userName}
              isHiddenAuthor={isHiddenAuthor}
              compact={compact}
              replyDisabled={replyDisabled}
              onSelect={onSelect}
              onReply={onReply}
              onOpen={onOpen}
              likedNames={likedNames}
              repostedNames={repostedNames}
              pollChoices={pollChoices}
              superLikes={superLikes}
            />
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function CommentThread({
  comments,
  postAuthor,
  ownNames = NO_NAMES,
  compact,
  replyDisabled,
  onSelect,
  onReply,
  onOpen,
  likedNames,
  repostedNames,
  pollChoices,
  superLikes,
}: {
  comments: ReplyPreview[];
  postAuthor?: string;
  ownNames?: string[];
  compact?: boolean;
  replyDisabled?: boolean;
  onSelect?: (userName: string) => void;
  onReply?: (comment: ReplyPreview) => void;
  onOpen?: (comment: ReplyPreview) => void;
  likedNames?: Set<string>;
  repostedNames?: Set<string>;
  pollChoices?: Record<string, string>;
  superLikes?: Record<string, SuperLikeMark>;
}) {
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  // As in the open thread: replies on the viewer's own posts, or to their
  // own replies, show whoever wrote them.
  const isHiddenAuthor: HiddenAuthorCheck = (userName, parentAuthor) =>
    !isOwnName(postAuthor, ownNames) &&
    !isOwnName(parentAuthor, ownNames) &&
    isHiddenUser(userName, hiddenUsers);
  return (
    <Box
      data-testid="reply-comments-thread"
      data-sheet-scroll
      sx={{
        maxHeight: compact
          ? 380
          : 'min(calc(var(--torq-app-height) * 0.7), 520px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        px: 2,
        py: 1.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.75,
        minWidth: 0,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {comments.map((comment) => (
        <CommentNode
          key={comment.identifier}
          comment={comment}
          parentAuthor={postAuthor}
          isHiddenAuthor={isHiddenAuthor}
          compact={compact}
          replyDisabled={replyDisabled}
          onSelect={onSelect}
          onReply={onReply}
          onOpen={onOpen}
          likedNames={likedNames}
          repostedNames={repostedNames}
          pollChoices={pollChoices}
          superLikes={superLikes}
        />
      ))}
    </Box>
  );
}

interface ReactionUsersProps {
  kind: ReactionKind;
  count: number;
  users: ReactionUser[];
  isLoading?: boolean;
  comments?: ReplyPreview[] | null;
  commentsLoading?: boolean;
  accent?: boolean;
  onOpenChange?: (open: boolean) => void;
  onOpenThread?: () => void;
  onOpenComment?: (comment: ReplyPreview) => void;
  onQuickReply?: () => void;
  onCommentReply?: (comment: ReplyPreview) => void;
  quickReplyDisabled?: boolean;
  onUserClick?: (userName: string) => void;
  alsoLiked?: ReactionUser[];
  alsoReposted?: ReactionUser[];
  alsoCommented?: ReactionUser[];
  pollChoices?: Record<string, string>;
  /** Who wrote the post, so replies to the viewer's own posts are never hidden. */
  postAuthor?: string;
  /** Every name the viewer posts as. */
  ownNames?: string[];
  /** The post's checked SuperLikes by payment: replies carrying one show gold. */
  superLikes?: Record<string, SuperLikeMark>;
  /** The conversation is already on the page, so hover should not repeat it. */
  showPreview?: boolean;
  /** Own-post preview: the icon and the count both open who reacted. */
  openOnPress?: boolean;
  /** Render the desktop list in a layer above a dialog so the dialog cannot clip it. */
  inModal?: boolean;
  children?: ReactNode;
}

function AccountList({
  users,
  isLoading,
  emptyLabel,
  compact,
  onSelect,
  likedNames,
  repostedNames,
  commentedNames,
  omit,
}: {
  users: ReactionUser[];
  isLoading?: boolean;
  emptyLabel: string;
  compact?: boolean;
  onSelect?: (userName: string) => void;
  likedNames?: Set<string>;
  repostedNames?: Set<string>;
  commentedNames?: Set<string>;
  omit?: ReactionKind;
}) {
  const rows = useVanishingItems(users, (user) => user.userName);

  if (isLoading && users.length === 0) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          py: 4,
        }}
      >
        <CircularProgress size={22} />
      </Box>
    );
  }

  if (rows.length === 0) {
    return (
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ px: 2, py: 3, textAlign: 'center' }}
      >
        {emptyLabel}
      </Typography>
    );
  }

  return (
    <Box
      data-sheet-scroll
      sx={{
        width: compact ? 'auto' : '100%',
        maxWidth: '100%',
        maxHeight: compact
          ? 280
          : 'min(calc(var(--torq-app-height) * 0.6), 420px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        py: 0.5,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {rows.map(({ item: user, vanishing }) => (
        <Vanishing key={user.userName} active={vanishing}>
          <AccountRow
            type="button"
            $fill={!compact}
            onClick={(event) => {
              event.stopPropagation();
              onSelect?.(user.userName);
            }}
          >
            <WithRevRing name={user.userName}>
              <QortalAvatar
                name={user.userName}
                revRing={false}
                lazy
                alt={`${user.userName} avatar`}
                sx={{
                  width: compact ? 32 : 40,
                  height: compact ? 32 : 40,
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              >
                {user.userName[0]?.toUpperCase()}
              </QortalAvatar>
            </WithRevRing>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="body2"
                fontWeight={700}
                noWrap
                sx={{ lineHeight: 1.25 }}
              >
                {user.userName}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                @{user.userName}
              </Typography>
            </Box>
            <ReactionBadges
              liked={
                omit !== 'like' && likedNames
                  ? reactionSetHas(likedNames, user.userName)
                  : false
              }
              reposted={
                omit !== 'repost' && repostedNames
                  ? reactionSetHas(repostedNames, user.userName)
                  : false
              }
              commented={
                omit !== 'reply' && commentedNames
                  ? reactionSetHas(commentedNames, user.userName)
                  : false
              }
            />
          </AccountRow>
        </Vanishing>
      ))}
    </Box>
  );
}

function ReactionIcon({ kind, color }: { kind: ReactionKind; color: string }) {
  const sx = { fontSize: 16, color };
  if (kind === 'repost') return <RepeatIcon sx={sx} />;
  if (kind === 'reply') return <ChatBubbleOutlineIcon sx={sx} />;
  return <FavoriteIcon sx={sx} />;
}

function ReactionUsersContent({
  kind,
  count,
  users,
  isLoading = false,
  comments = null,
  commentsLoading = false,
  accent = false,
  onOpenChange,
  onOpenThread,
  onOpenComment,
  onQuickReply,
  onCommentReply,
  quickReplyDisabled = false,
  onUserClick,
  alsoLiked,
  alsoReposted,
  alsoCommented,
  pollChoices,
  postAuthor,
  ownNames,
  superLikes,
  showPreview = true,
  openOnPress = false,
  inModal = false,
  children,
}: ReactionUsersProps) {
  const likedNames = reactionUserNameSet(alsoLiked);
  const repostedNames = reactionUserNameSet(alsoReposted);
  const commentedNames = reactionUserNameSet(alsoCommented);
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<HoverPanelPlacement>({
    below: false,
  });
  const closeTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    },
    []
  );
  const closePanel = () => {
    if (closeTimer.current != null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(false);
    onOpenChange?.(false);
  };
  const cancelClose = () => {
    if (closeTimer.current != null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const scheduleClose = () => {
    if (!inModal) {
      closePanel();
      return;
    }
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
      onOpenChange?.(false);
    }, 160);
  };
  const sheetDrag = useBottomSheetDrag(closePanel);
  const copy = REACTION_COPY[kind];
  const interactive =
    kind === 'reply' || count > 0 || isLoading || commentsLoading;
  const title = isLoading ? copy.loading : copy.title(count);
  const knownEmptyComments = kind === 'reply' && count === 0 && !isLoading;
  const showCommentLoader =
    kind === 'reply' &&
    !knownEmptyComments &&
    ((count === 0 && isLoading) ||
      (count > 0 && (commentsLoading || comments == null)));
  const showCommentThread =
    kind === 'reply' && !showCommentLoader && (comments?.length || 0) > 0;
  const showQuickReplyIcon =
    kind === 'reply' && !knownEmptyComments && count > 0;
  const showHoverPanel = canHover && open && interactive && !inModal;
  const panelContent = `${count}:${isLoading}:${commentsLoading}:${comments?.length ?? -1}:${users.length}`;

  // Near the top bars the panel drops below the count instead of being cut.
  useLayoutEffect(() => {
    if (!showHoverPanel) return;
    const root = anchorRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;
    // Measure the whole panel, not the cap from its last placement.
    const cap = panel.style.maxHeight;
    panel.style.maxHeight = '';
    const height = panel.offsetHeight;
    panel.style.maxHeight = cap;
    const rect = root.getBoundingClientRect();
    const next = placeHoverPanel(
      rect,
      height,
      {
        top: topBarsEdge(rect.left + rect.width / 2, root),
        bottom: window.innerHeight,
      },
      HOVER_PANEL_GAP
    );
    setPlacement((current) =>
      current.below === next.below && current.maxHeight === next.maxHeight
        ? current
        : next
    );
  }, [showHoverPanel, panelContent]);

  const openPanel = () => {
    if (!interactive || !showPreview) return;
    setOpen(true);
    onOpenChange?.(true);
  };

  const handleHoverEnter = () => {
    if (!canHover || !showPreview) return;
    cancelClose();
    openPanel();
  };

  const handleHoverLeave = () => {
    if (!canHover) return;
    scheduleClose();
  };

  const handleCountClick = (event: MouseEvent) => {
    stopPostCardNavigation(event);
    if (!interactive) return;
    if (canHover && !openOnPress) return;
    openPanel();
  };

  const handleIconPress = (event: MouseEvent) => {
    if (!openOnPress) return;
    stopPostCardNavigation(event);
    openPanel();
  };

  const stopCardNavigation = (event: { stopPropagation(): void }) => {
    event.stopPropagation();
  };

  const handleSelect = (userName: string) => {
    closePanel();
    onUserClick?.(userName);
  };

  const handleQuickReply = (event: MouseEvent) => {
    event.stopPropagation();
    if (quickReplyDisabled) return;
    closePanel();
    onQuickReply?.();
  };

  const handleCommentReply = (comment: ReplyPreview) => {
    if (quickReplyDisabled) return;
    closePanel();
    onCommentReply?.(comment);
  };

  const handleOpenThread = (event: MouseEvent) => {
    event.stopPropagation();
    closePanel();
    onOpenThread?.();
  };

  const handleOpenComment = (comment: ReplyPreview) => {
    closePanel();
    onOpenComment?.(comment);
  };

  const header = (
    <PanelHeader>
      <ReactionIcon kind={kind} color={copy.accent} />
      <Typography
        variant="subtitle2"
        fontWeight={700}
        noWrap
        sx={{ flex: '0 1 auto', minWidth: 0 }}
      >
        {title}
      </Typography>
      {kind === 'reply' && onOpenThread ? (
        <Button
          size="small"
          onClick={handleOpenThread}
          data-testid="view-full-thread"
        >
          View full thread
        </Button>
      ) : null}
      {showQuickReplyIcon ? (
        <QuickReplyIconButton
          disabled={quickReplyDisabled}
          onClick={handleQuickReply}
        />
      ) : null}
    </PanelHeader>
  );

  const body = showCommentLoader ? (
    <CommentsLoader />
  ) : showCommentThread && comments ? (
    <CommentThread
      comments={comments}
      postAuthor={postAuthor}
      ownNames={ownNames}
      compact={canHover}
      replyDisabled={quickReplyDisabled}
      onSelect={handleSelect}
      onReply={onCommentReply ? handleCommentReply : undefined}
      onOpen={onOpenComment ? handleOpenComment : undefined}
      likedNames={likedNames}
      repostedNames={repostedNames}
      pollChoices={pollChoices}
      superLikes={superLikes}
    />
  ) : kind === 'reply' ? (
    <QuickReplyPrompt
      disabled={quickReplyDisabled}
      onClick={handleQuickReply}
    />
  ) : (
    <AccountList
      users={users}
      isLoading={isLoading}
      emptyLabel={copy.empty}
      compact={canHover}
      onSelect={handleSelect}
      likedNames={likedNames}
      repostedNames={repostedNames}
      commentedNames={commentedNames}
      omit={kind}
    />
  );

  return (
    <>
      <HoverRoot
        ref={anchorRef}
        component="span"
        $accent={copy.accent}
        $interactive={interactive}
        data-testid={`${kind}-accounts-hover`}
        data-reaction-users=""
        onMouseEnter={handleHoverEnter}
        onMouseLeave={handleHoverLeave}
        onClick={stopCardNavigation}
        onPointerDown={stopCardNavigation}
        onMouseDown={stopCardNavigation}
        onTouchStart={stopCardNavigation}
        sx={{ zIndex: open ? 30 : 1 }}
      >
        {children ? (
          <Box
            component="span"
            data-testid={`${kind}-accounts-icon`}
            aria-busy={isLoading || undefined}
            sx={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: accent ? copy.accent : 'text.secondary',
            }}
          >
            <Box
              component="span"
              onClickCapture={handleIconPress}
              sx={{
                display: 'inline-flex',
                opacity: isLoading ? 0.4 : 1,
              }}
            >
              {children}
            </Box>
            {isLoading ? (
              <CircularProgress
                size={14}
                thickness={6}
                aria-label={copy.loading}
                sx={{
                  position: 'absolute',
                  color: 'inherit',
                  pointerEvents: 'none',
                }}
              />
            ) : null}
          </Box>
        ) : null}
        <CountText
          variant="body2"
          component={interactive ? 'button' : 'span'}
          type={interactive ? 'button' : undefined}
          $interactive={interactive}
          $underline={false}
          $joined
          $accentColor={accent ? copy.accent : undefined}
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          aria-label={interactive ? title : undefined}
          aria-haspopup={interactive ? 'dialog' : undefined}
          aria-expanded={interactive ? open : undefined}
          onClick={handleCountClick}
          onPointerDown={stopCardNavigation}
          onMouseDown={stopCardNavigation}
          onTouchStart={stopCardNavigation}
          onKeyDown={(event: KeyboardEvent) => {
            if (!interactive) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              openPanel();
            }
          }}
        >
          {isLoading ? null : count}
        </CountText>

        {showHoverPanel ? (
          <HoverPanel
            data-testid={`${kind}-accounts-panel`}
            data-placement={placement.below ? 'below' : 'above'}
            $below={placement.below}
            onClick={(event) => event.stopPropagation()}
          >
            <Panel ref={panelRef} style={{ maxHeight: placement.maxHeight }}>
              {header}
              {body}
            </Panel>
          </HoverPanel>
        ) : null}
      </HoverRoot>

      {canHover && inModal ? (
        <Popper
          open={open && interactive}
          anchorEl={anchorRef.current}
          placement="bottom-start"
          modifiers={[{ name: 'offset', options: { offset: [0, 8] } }]}
          sx={{ zIndex: (theme) => theme.zIndex.modal + 1 }}
        >
          <Box
            data-testid={`${kind}-accounts-panel`}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            onClick={(event) => event.stopPropagation()}
          >
            <Panel>
              {header}
              {body}
            </Panel>
          </Box>
        </Popper>
      ) : null}

      {canHover ? null : (
        <Drawer
          anchor="bottom"
          open={open && interactive}
          onClose={closePanel}
          disableScrollLock
          sx={
            inModal ? { zIndex: (theme) => theme.zIndex.modal + 1 } : undefined
          }
          slotProps={{
            backdrop: {
              onPointerDown: (event) => {
                event.preventDefault();
                event.stopPropagation();
                suppressPostNavigation();
              },
            },
            paper: {
              onClick: (event: MouseEvent) => event.stopPropagation(),
              sx: {
                backgroundColor: 'transparent',
                boxShadow: 'none',
                overflow: 'visible',
              },
            },
          }}
        >
          <SheetFrame
            ref={sheetDrag.paperRef}
            data-testid={`${kind}-accounts-sheet`}
            onClick={(event) => event.stopPropagation()}
          >
            <DrawerHandle data-testid={`${kind}-sheet-handle`} />
            {header}
            {body}
          </SheetFrame>
        </Drawer>
      )}
    </>
  );
}

interface LikedByProps {
  count: number;
  likers: Liker[];
  isLoading?: boolean;
  accent?: boolean;
  onUserClick?: (userName: string) => void;
  alsoReposted?: ReactionUser[];
  alsoCommented?: ReactionUser[];
  inModal?: boolean;
  /** Own-post preview: the icon and the count both open who liked it. */
  openOnPress?: boolean;
  children?: ReactNode;
}

export function LikedBy({ likers, ...props }: LikedByProps) {
  return <ReactionUsers kind="like" users={likers} {...props} />;
}

// One that breaks hides itself, not the post around it.
export const ReactionUsers = withQuietBoundary(
  ReactionUsersContent,
  'ReactionUsers'
);
