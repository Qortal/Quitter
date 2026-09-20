import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { stopPostCardNavigation } from '../utils/textSelection';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import {
  Avatar,
  Box,
  CircularProgress,
  Drawer,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { styled } from '@mui/system';
import AddCommentOutlinedIcon from '@mui/icons-material/AddCommentOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import FavoriteIcon from '@mui/icons-material/Favorite';
import RepeatIcon from '@mui/icons-material/Repeat';
import ReplyOutlinedIcon from '@mui/icons-material/ReplyOutlined';
import type { ReactionUser } from '../hooks/reactionUsers';
import type { ReplyPreview } from '../hooks/useReplyThread';
import type { Liker } from '../hooks/useLikes';

export type ReactionKind = 'like' | 'repost' | 'reply';

const REPLY_ACCENT = 'var(--torq-accent, #1d9bf0)';
const COMMENT_PREVIEW_LIMIT = 160;

const REACTION_COPY: Record<
  ReactionKind,
  {
    accent: string;
    empty: string;
    title: (count: number) => string;
  }
> = {
  like: {
    accent: 'var(--torq-like, #f91880)',
    empty: 'No likes yet',
    title: (count) =>
      count === 1 ? 'Liked by 1 person' : `Liked by ${count} people`,
  },
  repost: {
    accent: 'var(--torq-repost, #00ba7c)',
    empty: 'No reposts yet',
    title: (count) =>
      count === 1 ? 'Reposted by 1 person' : `Reposted by ${count} people`,
  },
  reply: {
    accent: REPLY_ACCENT,
    empty: 'Write a quick reply',
    title: (count) =>
      count === 0 ? 'Comments' : count === 1 ? '1 comment' : `${count} comments`,
  },
};

const CountText = styled(Typography, {
  shouldForwardProp: (prop) => prop !== '$interactive' && prop !== '$accentColor',
})<{ $interactive?: boolean; $accentColor?: string }>(({
  theme,
  $interactive,
  $accentColor,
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
          textDecoration: 'underline',
          textUnderlineOffset: '3px',
          backgroundColor: $accentColor
            ? `${$accentColor}1f`
            : theme.palette.mode === 'dark'
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(0, 0, 0, 0.06)',
        },
      }
    : {}),
}));

const HoverRoot = styled(Box)({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
});

const HoverPanel = styled(Box, {
  shouldForwardProp: (prop) => prop !== '$wide',
})<{ $wide?: boolean }>(({ theme, $wide }) => ({
  position: 'absolute',
  left: '50%',
  bottom: '100%',
  transform: 'translateX(-50%)',
  width: $wide ? 340 : 280,
  maxWidth: $wide ? 'min(340px, 82vw)' : 'min(280px, 70vw)',
  paddingBottom: 10,
  zIndex: 20,
  filter:
    theme.palette.mode === 'dark'
      ? 'drop-shadow(0 8px 24px rgba(0, 0, 0, 0.45))'
      : 'drop-shadow(0 8px 24px rgba(0, 0, 0, 0.18))',
}));

const Panel = styled(Box)(({ theme }) => ({
  width: '100%',
  backgroundColor: theme.palette.background.paper,
  borderRadius: 6,
  overflow: 'hidden',
  border: `1px solid ${theme.palette.divider}`,
}));

const PanelHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 1.25, 1.25, 2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  touchAction: 'none',
}));

const AccountRow = styled('button')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.25),
  width: '100%',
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
  alignItems: 'center',
  gap: theme.spacing(1.25),
  minWidth: 0,
  flex: 1,
  border: 0,
  background: 'transparent',
  textAlign: 'left',
  padding: 0,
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
  boxShadow: theme.shadows[16],
  display: 'flex',
  flexDirection: 'column',
  maxHeight: '75vh',
  overflow: 'hidden',
  paddingBottom: 'env(safe-area-inset-bottom)',
}));

function truncateComment(text: string) {
  if (text.length <= COMMENT_PREVIEW_LIMIT) return text;
  return `${text.slice(0, COMMENT_PREVIEW_LIMIT).trimEnd()}…`;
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
          backgroundColor: 'color-mix(in srgb, var(--torq-accent) 6%, transparent)',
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
          backgroundColor: 'color-mix(in srgb, var(--torq-accent) 8%, transparent)',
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
              backgroundColor: 'color-mix(in srgb, var(--torq-accent) 10%, transparent)',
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
            backgroundColor: 'color-mix(in srgb, var(--torq-accent) 8%, transparent)',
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

function CommentNode({
  comment,
  compact,
  replyDisabled,
  onSelect,
  onReply,
}: {
  comment: ReplyPreview;
  compact?: boolean;
  replyDisabled?: boolean;
  onSelect?: (userName: string) => void;
  onReply?: (comment: ReplyPreview) => void;
}) {
  const preview =
    comment.isEncrypted
      ? 'Encrypted comment'
      : comment.text
        ? truncateComment(comment.text)
        : comment.mediaLabel || 'Commented';
  const canReply =
    Boolean(onReply) && !comment.identifier.startsWith('optimistic-');

  return (
    <Box data-testid={`reply-comment-${comment.identifier}`}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}>
        <CommentAccountButton
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onSelect?.(comment.userName);
          }}
        >
          <Avatar
            src={`/arbitrary/THUMBNAIL/${comment.userName}/qortal_avatar?async=true`}
            alt={`${comment.userName} avatar`}
            sx={{
              width: compact ? 28 : 34,
              height: compact ? 28 : 34,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            {comment.userName[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography
              className="comment-name"
              variant="body2"
              fontWeight={700}
              noWrap
              sx={{ lineHeight: 1.25 }}
            >
              {comment.userName}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              @{comment.userName}
            </Typography>
          </Box>
        </CommentAccountButton>
        {canReply ? (
          <Tooltip title={`Reply to @${comment.userName}`} placement="top">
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
                    backgroundColor: 'color-mix(in srgb, var(--torq-accent) 10%, transparent)',
                  },
                }}
              >
                <ReplyOutlinedIcon sx={{ fontSize: compact ? 16 : 18 }} />
              </IconButton>
            </span>
          </Tooltip>
        ) : null}
      </Box>
      <Typography
        variant="body2"
        color={comment.isEncrypted || !comment.text ? 'text.secondary' : 'text.primary'}
        sx={{
          mt: 0.5,
          ml: compact ? '40px' : '46px',
          lineHeight: 1.4,
          fontStyle: comment.isEncrypted || !comment.text ? 'italic' : 'normal',
          display: '-webkit-box',
          WebkitLineClamp: 4,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
        }}
      >
        {preview}
      </Typography>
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
              compact={compact}
              replyDisabled={replyDisabled}
              onSelect={onSelect}
              onReply={onReply}
            />
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function CommentThread({
  comments,
  compact,
  replyDisabled,
  onSelect,
  onReply,
}: {
  comments: ReplyPreview[];
  compact?: boolean;
  replyDisabled?: boolean;
  onSelect?: (userName: string) => void;
  onReply?: (comment: ReplyPreview) => void;
}) {
  return (
    <Box
      data-testid="reply-comments-thread"
      data-sheet-scroll
      sx={{
        maxHeight: compact ? 380 : 'min(70vh, 520px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        px: 2,
        py: 1.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.75,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {comments.map((comment) => (
        <CommentNode
          key={comment.identifier}
          comment={comment}
          compact={compact}
          replyDisabled={replyDisabled}
          onSelect={onSelect}
          onReply={onReply}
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
  onQuickReply?: () => void;
  onCommentReply?: (comment: ReplyPreview) => void;
  quickReplyDisabled?: boolean;
  onUserClick?: (userName: string) => void;
  children?: ReactNode;
}

function AccountList({
  users,
  isLoading,
  emptyLabel,
  compact,
  onSelect,
}: {
  users: ReactionUser[];
  isLoading?: boolean;
  emptyLabel: string;
  compact?: boolean;
  onSelect?: (userName: string) => void;
}) {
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

  if (users.length === 0) {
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
        maxHeight: compact ? 280 : 'min(60vh, 420px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        py: 0.5,
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {users.map((user) => (
        <AccountRow
          key={user.userName}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onSelect?.(user.userName);
          }}
        >
          <Avatar
            src={`/arbitrary/THUMBNAIL/${user.userName}/qortal_avatar?async=true`}
            alt={`${user.userName} avatar`}
            sx={{
              width: compact ? 32 : 40,
              height: compact ? 32 : 40,
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            {user.userName[0]?.toUpperCase()}
          </Avatar>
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
        </AccountRow>
      ))}
    </Box>
  );
}

function ReactionIcon({
  kind,
  color,
}: {
  kind: ReactionKind;
  color: string;
}) {
  const sx = { fontSize: 16, color };
  if (kind === 'repost') return <RepeatIcon sx={sx} />;
  if (kind === 'reply') return <ChatBubbleOutlineIcon sx={sx} />;
  return <FavoriteIcon sx={sx} />;
}

export function ReactionUsers({
  kind,
  count,
  users,
  isLoading = false,
  comments = null,
  commentsLoading = false,
  accent = false,
  onOpenChange,
  onQuickReply,
  onCommentReply,
  quickReplyDisabled = false,
  onUserClick,
  children,
}: ReactionUsersProps) {
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [open, setOpen] = useState(false);
  const closePanel = () => {
    setOpen(false);
    onOpenChange?.(false);
  };
  const sheetDrag = useBottomSheetDrag(closePanel);
  const copy = REACTION_COPY[kind];
  const interactive = kind === 'reply' || count > 0 || isLoading || commentsLoading;
  const title = copy.title(count);
  const knownEmptyComments = kind === 'reply' && count === 0 && !isLoading;
  const showCommentLoader =
    kind === 'reply' &&
    !knownEmptyComments &&
    ((count === 0 && isLoading) ||
      (count > 0 && (commentsLoading || comments == null)));
  const showCommentThread =
    kind === 'reply' && !showCommentLoader && (comments?.length || 0) > 0;
  const showQuickReplyIcon = kind === 'reply' && !knownEmptyComments && count > 0;

  const openPanel = () => {
    if (!interactive) return;
    setOpen(true);
    onOpenChange?.(true);
  };

  const handleHoverEnter = () => {
    if (!canHover) return;
    openPanel();
  };

  const handleHoverLeave = () => {
    if (!canHover) return;
    closePanel();
  };

  const handleCountClick = (event: MouseEvent) => {
    stopPostCardNavigation(event);
    if (canHover || !interactive) return;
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

  const header = (
    <PanelHeader>
      <ReactionIcon kind={kind} color={copy.accent} />
      <Typography variant="subtitle2" fontWeight={700} sx={{ flex: 1, minWidth: 0 }}>
        {title}
      </Typography>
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
      compact={canHover}
      replyDisabled={quickReplyDisabled}
      onSelect={handleSelect}
      onReply={onCommentReply ? handleCommentReply : undefined}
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
    />
  );

  return (
    <>
      <HoverRoot
        component="span"
        data-testid={`${kind}-accounts-hover`}
        data-reaction-users=""
        onMouseEnter={handleHoverEnter}
        onMouseLeave={handleHoverLeave}
        onClick={stopCardNavigation}
        onPointerDown={stopCardNavigation}
        onMouseDown={stopCardNavigation}
        onTouchStart={stopCardNavigation}
        sx={{ zIndex: open ? 6 : 1 }}
      >
        {children ? (
          <Box
            component="span"
            data-testid={`${kind}-accounts-icon`}
            sx={{ display: 'inline-flex' }}
          >
            {children}
          </Box>
        ) : null}
        <CountText
          variant="body2"
          component={interactive ? 'button' : 'span'}
          type={interactive ? 'button' : undefined}
          $interactive={interactive}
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
          {count}
        </CountText>

        {canHover && open && interactive ? (
          <HoverPanel
            data-testid={`${kind}-accounts-panel`}
            $wide={kind === 'reply'}
            onClick={(event) => event.stopPropagation()}
          >
            <Panel>
              {header}
              {body}
            </Panel>
          </HoverPanel>
        ) : null}
      </HoverRoot>

      {canHover ? null : (
        <Drawer
          anchor="bottom"
          open={open && interactive}
          onClose={closePanel}
          disableScrollLock
          slotProps={{
            paper: {
              onClick: (event) => event.stopPropagation(),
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
  children?: ReactNode;
}

export function LikedBy({ likers, ...props }: LikedByProps) {
  return <ReactionUsers kind="like" users={likers} {...props} />;
}
