import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { NewPostInput, PostContent, MediaAttachment } from './NewPostInput';
import type { PostPoll } from '../utils/polls';

const StyledDialog = styled(Dialog)(({ theme }) => ({
  '& .MuiDialog-paper': {
    maxWidth: '600px',
    width: '100%',
    borderRadius: theme.spacing(3),
    margin: theme.spacing(2),
    overflow: 'visible',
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
      overflow: 'hidden',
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

const StyledDialogContent = styled(DialogContent)(({ theme }) => ({
  padding: 0,
  overflow: 'visible',
  // Mobile optimizations
  '@media (max-width: 1000px)': {
    height: '100%',
    overflow: 'auto',
    WebkitOverflowScrolling: 'touch',
    display: 'flex',
    flexDirection: 'column',
    paddingBottom: 'var(--torq-safe-bottom)',
  },
}));

interface NewPostModalProps {
  open: boolean;
  onClose: () => void;
  onPost: (content: PostContent) => void | Promise<void>;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
  initialText?: string;
  initialMedia?: MediaAttachment[];
  initialPoll?: PostPoll;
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
  initialMedia = [],
  initialPoll,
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

  const getModalTitle = () => {
    if (isEditing) return 'Edit Post';
    if (isReplying && replyToUsername) return `Reply to @${replyToUsername}`;
    return 'Create Post';
  };

  return (
    <StyledDialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <StyledDialogTitle>
        <span
          style={{
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {getModalTitle()}
        </span>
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
          initialMedia={initialMedia}
          initialPoll={initialPoll}
          isEditing={isEditing}
          placeholder={isReplying ? 'Post your reply...' : undefined}
          editingPostGroupId={editingPostGroupId}
          replyingToGroupId={replyingToGroupId}
          isReplying={isReplying}
        />
      </StyledDialogContent>
    </StyledDialog>
  );
}
