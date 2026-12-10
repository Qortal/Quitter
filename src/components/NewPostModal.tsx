import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Slide,
} from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { NewPostInput, PostContent } from './NewPostInput';
import type { TorqPostLink } from '../utils/quitterCompat';
import type { RevPostItem } from '../utils/revPost';
import { QortalAvatar } from './QortalAvatar';
import { ReplyTargetPreview } from './ReplyTargetPreview';
import type { PostPoll } from '../utils/polls';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import {
  NEW_POST_DRAFT_KEY,
  discardComposerDraft,
  offerDraftUndo,
  replyDraftKey,
} from '../utils/composerDrafts';
import type { MediaAttachment } from '../utils/postQdn';

/** On a phone the full-screen composer rises from the bottom like a sheet. */
const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const PHONE_MOTION = {
  duration: { enter: 300, exit: 220 },
  easing: {
    enter: 'cubic-bezier(0.22, 1, 0.36, 1)',
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
  },
};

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
  // Room for the avatar's gold Rev ring, which draws 4px outside it and
  // would otherwise be clipped at the top and bottom.
  padding: '4px 0',
  margin: '-4px 0',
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
  /**
   * Out of sight but still mounted, so the draft survives a publish the
   * user declines and comes back to be edited.
   */
  hidden?: boolean;
  onClose: () => void;
  /** Opens this composer again, for Undo after its ✕ threw the draft away. */
  onReopen?: () => void;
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
  /** The saved order of a post opened to edit. */
  initialLayout?: string[];
  /** Cards a new post starts with, such as a shared Rev. */
  initialCards?: string[];
  /** A post a new post starts by quoting, from Repost's Quote. */
  initialQuotedPost?: TorqPostLink | null;
  /** Your Revs a new post shares, or an edited Rev post's. */
  initialRevs?: RevPostItem[];
  isEditing?: boolean;
  isReplying?: boolean;
  replyToUsername?: string;
  /** The post being answered, shown above the composer. */
  replyToIdentifier?: string;
  editingPostGroupId?: number;
  replyingToGroupId?: number;
  /** A new post starts encrypted to this private group. */
  initialGroupId?: number;
}

export function NewPostModal({
  open,
  hidden = false,
  onClose,
  onReopen,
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
  initialLayout,
  initialCards,
  initialQuotedPost,
  initialRevs,
  isEditing = false,
  isReplying = false,
  replyToUsername,
  replyToIdentifier,
  editingPostGroupId,
  replyingToGroupId,
  initialGroupId,
}: NewPostModalProps) {
  const livePhone = usePhoneLayout();
  // Pick the motion once, when the composer opens. Swapping MUI's transition
  // slot (Fade and SlideUp) remounts the composer and throws the draft away
  // when the window is resized or a tablet turned across the breakpoint. The
  // layout itself still follows the width through the CSS media queries.
  const [phone] = useState(livePhone);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Hidden while Qortal asks to publish and uploads, a video or song
  // playing in the draft would carry on behind it.
  useEffect(() => {
    if (!hidden) return;
    dialogRef.current
      ?.querySelectorAll<HTMLMediaElement>('video, audio')
      .forEach((media) => media.pause());
  }, [hidden]);
  const handlePost = async (content: PostContent) => {
    await onPost(content);
    // Don't close immediately - let the parent handle closing on success
  };

  // A post or reply closed by mistake keeps its draft for the next time.
  const draftKey = isEditing
    ? undefined
    : isReplying
      ? replyToIdentifier
        ? replyDraftKey(replyToIdentifier)
        : undefined
      : NEW_POST_DRAFT_KEY;
  // The ✕ throws the draft away, with a moment to undo it. Closing any other
  // way (outside the dialog, Escape, Back) keeps it, and its button shows a
  // Draft tab.
  const discardAndClose = () => {
    const discarded = draftKey ? discardComposerDraft(draftKey) : null;
    onClose();
    if (draftKey && discarded) {
      offerDraftUndo({ key: draftKey, draft: discarded, reopen: onReopen });
    }
  };

  const title = isEditing
    ? 'Edit Post'
    : isReplying && replyToUsername
      ? null
      : 'Create Post';

  return (
    <StyledDialog
      ref={dialogRef}
      open={open && !hidden}
      keepMounted
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      scroll="paper"
      disableAutoFocus
      slots={phone ? { transition: SlideUp } : undefined}
      slotProps={
        phone ? { transition: { easing: PHONE_MOTION.easing } } : undefined
      }
      transitionDuration={phone ? PHONE_MOTION.duration : undefined}
    >
      <StyledDialogTitle>
        {isReplying && replyToUsername ? (
          <TitleLead>
            Reply to
            <QortalAvatar
              name={replyToUsername}
              alt=""
              revRingTap
              sx={{ width: 28, height: 28, fontSize: 14, flexShrink: 0 }}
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
          onClick={discardAndClose}
          aria-label="close"
          data-close-x="plain"
        >
          <CloseIcon />
        </IconButton>
      </StyledDialogTitle>
      <StyledDialogContent>
        {isReplying && replyToUsername && replyToIdentifier ? (
          <ReplyTargetPreview
            name={replyToUsername}
            identifier={replyToIdentifier}
          />
        ) : null}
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
          initialLayout={initialLayout}
          initialCards={initialCards}
          initialQuotedPost={initialQuotedPost}
          initialRevs={initialRevs}
          isEditing={isEditing}
          placeholder={isReplying ? 'Post your reply...' : undefined}
          editingPostGroupId={editingPostGroupId}
          replyingToGroupId={replyingToGroupId}
          initialGroupId={initialGroupId}
          isReplying={isReplying}
          replyTo={
            replyToUsername && replyToIdentifier
              ? { name: replyToUsername, identifier: replyToIdentifier }
              : undefined
          }
          draftKey={draftKey}
          expanded
        />
      </StyledDialogContent>
    </StyledDialog>
  );
}
