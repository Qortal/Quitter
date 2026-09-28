import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { NewPostInput, PostContent, MediaAttachment } from './NewPostInput';
import { QortalAvatar } from './QortalAvatar';
import type { PostPoll } from '../utils/polls';

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    maxWidth: '600px',
    width: '100%',
    maxHeight: 'calc(100% - 32px)',
    borderRadius: theme.spacing(3),
    margin: theme.spacing(2),
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 24px 48px rgba(0, 0, 0, 0.5)'
        : '0 24px 48px rgba(0, 0, 0, 0.15)',
    border: `1px solid ${theme.palette.divider}`,
    background: theme.palette.background.paper,
    // Mobile optimizations - full screen
    '@media (max-width: 1000px)': {
      maxWidth: '100%',
      width: '100%',
      height: '100%',
      maxHeight: '100%',
      margin: 0,
      borderRadius: 0,
      border: 'none',
    },
  },
  '& .MuiBackdrop-root': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(0, 0, 0, 0.7)'
        : 'rgba(0, 0, 0, 0.5)',
    backdropFilter: 'blur(8px)',
    '@media (max-width: 1000px)': {
      backgroundColor: 'transparent',
      backdropFilter: 'none',
    },
  },
}));

const StyledDialogTitle = styled(DialogTitle)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  minWidth: 0,
  padding: theme.spacing(2.5, 3),
  borderBottom: `1px solid ${theme.palette.divider}`,
  fontWeight: 700,
  fontSize: '20px',
  flexShrink: 0,
  overflow: 'hidden',
  background:
    theme.palette.mode === 'dark'
      ? 'linear-gradient(135deg, rgba(29, 155, 240, 0.1), rgba(120, 86, 255, 0.1))'
      : 'linear-gradient(135deg, rgba(29, 155, 240, 0.05), rgba(120, 86, 255, 0.05))',
  '& button': {
    transition: 'all 0.2s ease',
    '&:hover': {
      transform: 'rotate(90deg) scale(1.1)',
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(239, 68, 68, 0.2)'
          : 'rgba(239, 68, 68, 0.1)',
    },
  },
  // Mobile optimizations
  '@media (max-width: 1000px)': {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    padding: theme.spacing(2),
    fontSize: '18px',
    background: theme.palette.background.paper,
  },
}));

const TitleLead = styled('span')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  minWidth: 0,
  overflow: 'hidden',
}));

const MentionName = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 700,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}));

const StyledDialogContent = styled(DialogContent)({
  padding: 0,
  flex: '1 1 auto',
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'auto',
  WebkitOverflowScrolling: 'touch',
  overscrollBehavior: 'contain',
  '@media (max-width: 1000px)': {
    display: 'flex',
    flexDirection: 'column',
    paddingBottom: 'var(--torq-safe-bottom)',
  },
});

interface NewPostModalProps {
  open: boolean;
  onClose: () => void;
  onPost: (content: PostContent) => void | Promise<void>;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
  initialText?: string;
  initialRichText?: string;
  initialRichTextAfter?: string;
  initialMedia?: MediaAttachment[];
  initialPoll?: PostPoll;
  initialPlainLinks?: string[];
  isEditing?: boolean;
  isReplying?: boolean;
  replyToUsername?: string;
  editingPostGroupId?: number;
  replyingToGroupId?: number;
}

export function NewPostModal({
  open,
  onClose,
  onPost,
  userAvatar,
  userName,
  isPublishing = false,
  initialText = '',
  initialRichText,
  initialRichTextAfter,
  initialMedia = [],
  initialPoll,
  initialPlainLinks,
  isEditing = false,
  isReplying = false,
  replyToUsername,
  editingPostGroupId,
  replyingToGroupId,
}: NewPostModalProps) {
  const handlePost = async (content: PostContent) => {
    await onPost(content);
    // Don't close immediately - let the parent handle closing on success
  };

  const title = isEditing
    ? 'Edit Post'
    : isReplying && replyToUsername
      ? null
      : 'Create Post';

  return (
    <StyledDialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      scroll="paper"
      disableAutoFocus
    >
      <StyledDialogTitle>
        {isReplying && replyToUsername ? (
          <TitleLead>
            Reply to
            <QortalAvatar
              name={replyToUsername}
              alt=""
              sx={{ width: 28, height: 28, fontSize: 14 }}
            />
            <MentionName>@{replyToUsername}</MentionName>
          </TitleLead>
        ) : (
          <span
            style={{
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </span>
        )}
        <IconButton
          edge="end"
          color="inherit"
          onClick={onClose}
          aria-label="close"
        >
          <CloseIcon />
        </IconButton>
      </StyledDialogTitle>
      <StyledDialogContent>
        <NewPostInput
          onPost={handlePost}
          userAvatar={userAvatar}
          userName={userName}
          isPublishing={isPublishing}
          initialText={initialText}
          initialRichText={initialRichText}
          initialRichTextAfter={initialRichTextAfter}
          initialMedia={initialMedia}
          initialPoll={initialPoll}
          initialPlainLinks={initialPlainLinks}
          isEditing={isEditing}
          placeholder={isReplying ? 'Post your reply...' : undefined}
          editingPostGroupId={editingPostGroupId}
          replyingToGroupId={replyingToGroupId}
          isReplying={isReplying}
          expanded
        />
      </StyledDialogContent>
    </StyledDialog>
  );
}
