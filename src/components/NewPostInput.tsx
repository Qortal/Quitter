import {
  IconButton,
  Box,
  useTheme,
  CircularProgress,
  Select,
  MenuItem,
  FormControl,
} from '@mui/material';
import { styled } from '@mui/system';
import { accentWash } from '../styles/theme/theme';
import ImageIcon from '@mui/icons-material/Image';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import EmojiEmotionsIcon from '@mui/icons-material/EmojiEmotions';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PublicIcon from '@mui/icons-material/Public';
import LockIcon from '@mui/icons-material/Lock';
import { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import EmojiPicker, { EmojiClickData, EmojiStyle, Theme } from 'emoji-picker-react';
import {
  VideoMetadataDialog,
  VideoMetadata as VideoMetadataType,
} from './VideoMetadataDialog';
import { useVideoMetadata } from '../hooks/useVideoMetadata';
import { fetchPost, MediaAttachment } from '../utils/postQdn';
import { useMediaInfo } from '../hooks/useMediaInfo';
import { showError, showSuccess } from 'qapp-core';
import { useAtomValue } from 'jotai';
import { attachedGroupsAtom, ownedGroupsAtom } from '../state/global/profile';
import { AttachedGroup } from '../utils/profileQdn';
import { DISABLE_SUBSCRIPTIONS } from '../constants/qdn';
import { MAX_POST_GIFS, MAX_POST_IMAGES } from '../constants/media';
import { GifImage } from './GifImage';
import { GifPicker } from './GifPicker';
import {
  createLibraryGifAttachment,
  findLibraryGifEmbeds,
  libraryGifKey,
  type LibraryGif,
} from '../utils/libraryGifs';
import { moveItem } from '../utils/mediaOrder';
import {
  fetchPastedVideoMetadata,
  findPastedVideoLink,
  pastedVideoLabel,
} from '../utils/embeddableVideoLinks';
import { qTubeAttachmentKey, removeUrlFromText } from '../utils/qtubeLinks';
import { followedUsersAtom } from '../state/global/follows';
import { extractMentionQuery } from '../utils/mentionSearch';
import {
  elementToPlainText,
  getPlainTextOffset,
  htmlToPlainText,
  insertPlainTextAtCursor,
} from '../utils/contentEditableText';
import { useMentionSearch } from '../hooks/useMentionSearch';
import { MentionAutocomplete } from './MentionAutocomplete';
import { QortalAvatar } from './QortalAvatar';
import { GroupInviteEmbeds } from './GroupInviteEmbed';
import { SubwireArticleEmbeds } from './SubwireArticleEmbed';
import { PollComposer } from './PollComposer';
import PollIcon from '@mui/icons-material/Poll';
import {
  createEmptyPollDraft,
  draftFromPoll,
  isValidPoll,
  normalizePoll,
  type PollDraftOption,
  type PostPoll,
} from '../utils/polls';
import {
  appendLinkIfMissing,
  extraTextWithoutPostLinks,
  findTorqPostLinks,
  shouldPublishAsRepost,
  type TorqPostLink,
} from '../utils/quitterCompat';
import {
  previewFromQuotedPost,
  QuotedPostCard,
  type QuotedPostPreview,
} from './QuotedPostEmbed';

const StyledAvatar = styled(QortalAvatar)(({ theme }) => ({
  transition: 'transform 0.2s ease',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 2px 8px rgba(0, 0, 0, 0.1)',
  '&:hover': {
    transform: 'scale(1.05) rotate(5deg)',
  },
  // Smaller on mobile
  '@media (max-width: 1000px)': {
    width: '36px',
    height: '36px',
  },
}));

const DesktopAvatar = styled('div')(({ theme }) => ({
  display: 'block',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const MobileHeader = styled('div')(({ theme }) => ({
  display: 'none',
  '@media (max-width: 1000px)': {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(0.5),
  },
}));

export interface PostContent {
  text: string;
  media: MediaAttachment[];
  groupId?: number; // Optional group ID for private posts
  poll?: PostPoll | null;
  quotedPost?: TorqPostLink | null;
}

const NewPostContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  padding: theme.spacing(2.5),
  margin: theme.spacing(2, 1.5, 1.5, 1.5),
  borderRadius: theme.spacing(2),
  backgroundColor: theme.palette.background.paper,
  border: `1px solid ${theme.palette.divider}`,
  gap: theme.spacing(1.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 2px 8px rgba(0, 0, 0, 0.06)',
  transition: 'all 0.3s ease',
  '&:focus-within': {
    borderColor: theme.palette.primary.main,
    boxShadow:
      theme.palette.mode === 'dark'
        ? `0 0 0 3px ${accentWash(theme, 0.2)}, 0 4px 12px rgba(0, 0, 0, 0.4)`
        : `0 0 0 3px ${accentWash(theme, 0.15)}, 0 4px 12px rgba(0, 0, 0, 0.1)`,
    transform: 'translateY(-2px)',
  },
  // Mobile adjustments - change to column layout
  '@media (max-width: 1000px)': {
    flexDirection: 'column',
    padding: theme.spacing(1.5),
    margin: 0,
    borderRadius: 0,
    gap: theme.spacing(1),
    // Simpler focus state on mobile
    '&:focus-within': {
      transform: 'none',
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 2px 8px rgba(0, 0, 0, 0.3)'
          : '0 2px 8px rgba(0, 0, 0, 0.06)',
    },
  },
}));

const InputSection = styled('div')({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
});

const ActionsBar = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingTop: theme.spacing(1.5),
  borderTop: `1px solid ${theme.palette.divider}`,
  marginTop: theme.spacing(1),
  gap: theme.spacing(1),
  flexWrap: 'wrap',
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    paddingTop: theme.spacing(1),
    marginTop: theme.spacing(0.5),
  },
}));

const MediaActions = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: '8px',
  '& button': {
    transition: 'all 0.2s ease',
    '&:hover': {
      transform: 'scale(1.1) rotate(5deg)',
    },
  },
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    gap: '4px',
    '& button:hover': {
      transform: 'none',
    },
  },
}));

const VisibilitySelector = styled(FormControl)(({ theme }) => ({
  minWidth: '120px',
  '& .MuiOutlinedInput-root': {
    borderRadius: '20px',
    fontSize: '14px',
    fontWeight: 500,
    height: '36px',
    '& fieldset': {
      borderColor: theme.palette.divider,
    },
    '&:hover fieldset': {
      borderColor: theme.palette.primary.main,
    },
    '&.Mui-focused fieldset': {
      borderColor: theme.palette.primary.main,
    },
  },
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    minWidth: '100px',
    '& .MuiOutlinedInput-root': {
      fontSize: '13px',
      height: '34px',
    },
  },
}));

const PostButton = styled('button')<{ disabled?: boolean }>(
  ({ theme, disabled }) => ({
    background: disabled
      ? theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.3)'
        : 'rgba(29, 155, 240, 0.5)'
      : `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.primary.dark})`,
    color: '#fff',
    border: 'none',
    borderRadius: '24px',
    padding: '10px 24px',
    fontWeight: 700,
    fontSize: '15px',
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxShadow: disabled
      ? 'none'
      : theme.palette.mode === 'dark'
        ? '0 4px 12px rgba(29, 155, 240, 0.3)'
        : '0 4px 12px rgba(29, 155, 240, 0.25)',
    position: 'relative',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    flexShrink: 0,
    minWidth: 'fit-content',
    '&::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      left: '-100%',
      width: '100%',
      height: '100%',
      background:
        'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent)',
      transition: 'left 0.5s',
    },
    '&:hover': {
      transform: disabled ? 'none' : 'translateY(-2px) scale(1.02)',
      boxShadow: disabled
        ? 'none'
        : theme.palette.mode === 'dark'
          ? '0 6px 20px rgba(29, 155, 240, 0.4)'
          : '0 6px 20px rgba(29, 155, 240, 0.35)',
      '&::before': {
        left: disabled ? '-100%' : '100%',
      },
    },
    '&:active': {
      transform: disabled ? 'none' : 'translateY(0) scale(0.98)',
    },
    '@media (max-width: 1000px)': {
      padding: '8px 18px',
      fontSize: '14px',
    },
  })
);

const MediaPreviewContainer = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
  gap: theme.spacing(1),
  marginTop: theme.spacing(1),
  minWidth: 0,
  width: '100%',
  '@media (max-width: 1000px)': {
    gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
  },
}));

const MediaPreviewItem = styled('div', {
  shouldForwardProp: (prop) => prop !== '$dragging',
})<{ $dragging?: boolean }>(({ theme, $dragging }) => ({
  position: 'relative',
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  aspectRatio: '1',
  width: '100%',
  maxWidth: '160px',
  minWidth: 0,
  '@media (max-width: 1000px)': {
    maxWidth: 'none',
  },
  border: `2px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 4px 12px rgba(0, 0, 0, 0.3)'
      : '0 4px 12px rgba(0, 0, 0, 0.08)',
  transition: 'transform 0.2s ease, opacity 0.2s ease',
  cursor: 'grab',
  opacity: $dragging ? 0.45 : 1,
  '&:hover': {
    transform: $dragging ? 'none' : 'scale(1.02)',
    borderColor: theme.palette.primary.main,
  },
}));

const VideoMetadataOverlay = styled('div')(({ theme }) => ({
  position: 'absolute',
  bottom: 0,
  left: 0,
  right: 0,
  background: 'linear-gradient(to top, rgba(0, 0, 0, 0.9), transparent)',
  padding: theme.spacing(1.5, 1),
  color: '#fff',
  fontSize: '12px',
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
}));

const MediaPreview = styled('img')({
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const VideoPreview = styled('video')({
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const RemoveMediaButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: theme.spacing(0.5),
  right: theme.spacing(0.5),
  backgroundColor: 'rgba(0, 0, 0, 0.75)',
  color: '#fff',
  padding: '6px',
  transition: 'all 0.2s ease',
  '&:hover': {
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    transform: 'scale(1.1) rotate(90deg)',
  },
}));

const ReorderBar = styled('div')(({ theme }) => ({
  position: 'absolute',
  left: theme.spacing(0.5),
  right: theme.spacing(0.5),
  bottom: theme.spacing(0.5),
  display: 'flex',
  justifyContent: 'space-between',
  pointerEvents: 'none',
}));

const ReorderButton = styled(IconButton)({
  pointerEvents: 'auto',
  backgroundColor: 'rgba(0, 0, 0, 0.75)',
  color: '#fff',
  padding: '4px',
  '&:hover': {
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
  },
  '&.Mui-disabled': {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    color: 'rgba(255, 255, 255, 0.4)',
  },
});

const EmojiPickerContainer = styled('div')(({ theme }) => ({
  position: 'fixed',
  zIndex: 9999,
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 32px rgba(0, 0, 0, 0.6)'
      : '0 8px 32px rgba(0, 0, 0, 0.15)',
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
}));

const TextFieldWrapper = styled('div')({
  position: 'relative',
  width: '100%',
});

const StyledContentEditable = styled('div')(({ theme }) => ({
  fontSize: '20px',
  lineHeight: '1.4375em',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  overflowWrap: 'break-word',
  minHeight: '48px', // Match TextField minRows={2}
  maxHeight: '300px', // Limit max height
  overflowY: 'auto', // Allow scrolling when content is too long
  padding: '16.5px 0',
  outline: 'none',
  color: theme.palette.text.primary,
  fontFamily: 'inherit',
  // Mobile optimizations
  '@media (max-width: 1000px)': {
    fontSize: '16px', // iOS requires 16px to prevent auto-zoom
    minHeight: '40px',
    maxHeight: '200px', // Smaller max height on mobile
    padding: '12px 0',
    // Smooth scrolling on mobile
    WebkitOverflowScrolling: 'touch',
  },
  '&:empty:before': {
    content: 'attr(data-placeholder)',
    color: theme.palette.text.secondary,
    opacity: 0.6,
    pointerEvents: 'none',
  },
  '&:focus:empty:before': {
    opacity: 0.4,
  },
  '& > div + div': {
    marginTop: '0.75em',
  },
  '& .hashtag': {
    color: theme.palette.primary.main,
    fontWeight: 700,
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.2)'
        : 'rgba(29, 155, 240, 0.15)',
    borderRadius: '4px',
    padding: '2px 4px',
  },
  '& .mention': {
    color: theme.palette.primary.main,
    fontWeight: 700,
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.2)'
        : 'rgba(29, 155, 240, 0.15)',
    borderRadius: '4px',
    padding: '2px 4px',
  },
}));

interface NewPostInputProps {
  onPost?: (content: PostContent) => void | Promise<void>;
  placeholder?: string;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
  initialText?: string;
  initialMedia?: MediaAttachment[];
  initialPoll?: PostPoll;
  isEditing?: boolean;
  editingPostGroupId?: number; // Group ID of the post being edited (for encrypted posts)
  replyingToGroupId?: number; // Group ID of the post being replied to (for encrypted replies)
  isReplying?: boolean; // Whether this is a reply to any post (public or encrypted)
  onFocusChange?: (isFocused: boolean) => void; // Callback when input focus changes
}

// Helper function to get file extension
const getFileExtension = (file: File): string => {
  const fileName = file.name;
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.substring(lastDot + 1).toLowerCase();
};

export function NewPostInput({
  onPost = () => {},
  placeholder = "What's happening?",
  userAvatar,
  userName = 'User',
  isPublishing = false,
  initialText = '',
  initialMedia = [],
  initialPoll,
  isEditing = false,
  editingPostGroupId,
  replyingToGroupId,
  isReplying = false,
  onFocusChange,
}: NewPostInputProps) {
  const theme = useTheme();
  const { isHEVC } = useMediaInfo();
  const attachedGroups = useAtomValue(attachedGroupsAtom);
  const ownedGroups = useAtomValue(ownedGroupsAtom);
  const followedUsers = useAtomValue(followedUsersAtom);
  const followedNames = useMemo(
    () => followedUsers.map((user) => user.userName).filter(Boolean),
    [followedUsers]
  );
  const {
    suggestions: mentionSuggestions,
    isSearching: isMentionSearching,
    search: searchMentionUsers,
    reset: resetMentionSearch,
  } = useMentionSearch(followedNames);
  const [text, setText] = useState(initialText);
  const [media, setMedia] = useState<MediaAttachment[]>(initialMedia);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isAttachingQTube, setIsAttachingQTube] = useState(false);
  const [quotedPost, setQuotedPost] = useState<TorqPostLink | null>(null);
  const [quotedPreview, setQuotedPreview] = useState<QuotedPostPreview | null>(
    null
  );
  const [isAttachingQuotedPost, setIsAttachingQuotedPost] = useState(false);
  const [pollOptions, setPollOptions] = useState<PollDraftOption[] | null>(
    initialPoll && isValidPoll(initialPoll) ? draftFromPoll(initialPoll) : null
  );
  const poll = pollOptions ? normalizePoll(pollOptions) : null;
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  // Set initial visibility based on replyingToGroupId (for encrypted replies) or editingPostGroupId (for editing)
  const [visibility, setVisibility] = useState<string>(
    DISABLE_SUBSCRIPTIONS
      ? 'public'
      : replyingToGroupId?.toString() ||
          editingPostGroupId?.toString() ||
          'public'
  );

  // Enrich attached groups with groupName from ownedGroups if missing
  const enrichedAttachedGroups = useMemo(() => {
    if (DISABLE_SUBSCRIPTIONS) return [];

    const groups = attachedGroups
      .filter((item) => !!ownedGroups.find((g) => g.groupId === item))
      .map((attachedGroup) => {
        // If groupName is missing, look it up from ownedGroups

        const ownedGroup = ownedGroups.find((g) => g.groupId === attachedGroup);

        return {
          groupId: attachedGroup,
          groupName: ownedGroup?.groupName || '',
        };
      });

    // When editing, ensure the editingPostGroupId is in the list
    if (isEditing && editingPostGroupId) {
      const hasEditingGroup = groups.some(
        (g) => g.groupId === editingPostGroupId
      );
      if (!hasEditingGroup) {
        const editingGroup = ownedGroups.find(
          (g) => g.groupId === editingPostGroupId
        );
        if (editingGroup) {
          groups.push({
            groupId: editingPostGroupId,
            groupName: editingGroup.groupName || `Group ${editingPostGroupId}`,
          });
        }
      }
    }

    return groups;
  }, [attachedGroups, ownedGroups, isEditing, editingPostGroupId]);

  const [hasInitialized, setHasInitialized] = useState(false);
  const [pendingVideo, setPendingVideo] = useState<{
    file: File;
    preview: string;
  } | null>(null);
  const [showVideoMetadataDialog, setShowVideoMetadataDialog] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const mentionPopoverRef = useRef<HTMLDivElement>(null);
  const mentionPopoverPositionSetRef = useRef(false);
  const isComposingRef = useRef(false);
  const skipDomSyncRef = useRef(false);
  const paragraphHandledRef = useRef(false);
  const attachingQTubeRef = useRef(false);
  const attachingQuotedRef = useRef(false);
  const attachingGifRef = useRef(false);
  const attachedQTubeKeysRef = useRef<Set<string>>(new Set());
  const mediaRef = useRef(media);
  mediaRef.current = media;

  // Mention autocomplete state
  const [showMentionPopover, setShowMentionPopover] = useState(false);
  const [mentionPopoverPosition, setMentionPopoverPosition] = useState({
    top: 0,
    left: 0,
  });
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  const [mentionSearchQuery, setMentionSearchQuery] = useState('');

  // Fetch metadata for existing videos
  const existingVideoRefs = media
    .filter((m) => m.type === 'video' && m.existingVideo)
    .map((m) => m.existingVideo!);
  const { videosWithMetadata } = useVideoMetadata(
    existingVideoRefs.length > 0 ? existingVideoRefs : undefined,
    editingPostGroupId
  );

  // Initialize text, media, and visibility once when entering edit mode
  useEffect(() => {
    if (isEditing && !hasInitialized) {
      skipDomSyncRef.current = true;
      setText(initialText);
      if (contentEditableRef.current) {
        contentEditableRef.current.innerHTML =
          formatTextWithHashtags(initialText);
      }
      setMedia(initialMedia);
      setPollOptions(
        initialPoll && isValidPoll(initialPoll)
          ? draftFromPoll(initialPoll)
          : null
      );
      // Set visibility based on editingPostGroupId
      if (DISABLE_SUBSCRIPTIONS) {
        setVisibility('public');
      } else if (editingPostGroupId) {
        setVisibility(editingPostGroupId.toString());
      } else {
        setVisibility('public');
      }
      setHasInitialized(true);
    }
    // Reset initialization flag when not editing
    if (!isEditing && hasInitialized) {
      setHasInitialized(false);
    }
  }, [
    isEditing,
    hasInitialized,
    initialText,
    initialMedia,
    initialPoll,
    editingPostGroupId,
  ]);

  // Close emoji picker when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        emojiPickerRef.current &&
        !emojiPickerRef.current.contains(event.target as Node)
      ) {
        setShowEmojiPicker(false);
      }
    };

    if (showEmojiPicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showEmojiPicker]);

  // Close mention popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        mentionPopoverRef.current &&
        !mentionPopoverRef.current.contains(event.target as Node) &&
        contentEditableRef.current &&
        !contentEditableRef.current.contains(event.target as Node)
      ) {
        setShowMentionPopover(false);
        setMentionSearchQuery('');
        mentionPopoverPositionSetRef.current = false;
        resetMentionSearch();
      }
    };

    if (showMentionPopover) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showMentionPopover, resetMentionSearch]);

  // Handle focus on mobile - scroll input into view when keyboard appears
  useEffect(() => {
    const handleFocus = () => {
      if (window.innerWidth <= 1000 && contentEditableRef.current) {
        // Small delay to let keyboard animation start
        setTimeout(() => {
          contentEditableRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }, 300);
      }
      // Notify parent of focus change
      onFocusChange?.(true);
    };

    const handleBlur = () => {
      // Notify parent of focus change
      onFocusChange?.(false);
    };

    const element = contentEditableRef.current;
    if (element) {
      element.addEventListener('focus', handleFocus);
      element.addEventListener('blur', handleBlur);
      return () => {
        element.removeEventListener('focus', handleFocus);
        element.removeEventListener('blur', handleBlur);
      };
    }
  }, [onFocusChange]);

  // Additional mechanism to detect when input loses focus on mobile
  // This handles cases where blur event doesn't fire reliably
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth > 1000) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (
        contentEditableRef.current &&
        !contentEditableRef.current.contains(event.target as Node)
      ) {
        // User clicked outside the input, manually blur it
        contentEditableRef.current.blur();
      }
    };

    const handleVisibilityChange = () => {
      // If the page becomes hidden (e.g., keyboard closed), treat as blur
      if (document.hidden && contentEditableRef.current) {
        contentEditableRef.current.blur();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside as any);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside as any);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handlePost = async () => {
    const publishText = quotedPost
      ? appendLinkIfMissing(text, quotedPost.url)
      : text;
    if (publishText.trim() || media.length > 0 || poll || quotedPost) {
      try {
        // Get groupId from visibility if it's not 'public'
        const selectedGroupId =
          !DISABLE_SUBSCRIPTIONS && visibility !== 'public'
            ? parseInt(visibility)
            : undefined;

        await onPost({
          text: publishText,
          media,
          groupId: selectedGroupId,
          poll: poll || (isEditing ? null : undefined),
          quotedPost: quotedPost || undefined,
        });
        // Clear the form only after successful post
        skipDomSyncRef.current = true;
        setText('');
        if (contentEditableRef.current) {
          contentEditableRef.current.innerHTML = '';
        }
        setMedia([]);
        setPollOptions(null);
        setQuotedPost(null);
        setQuotedPreview(null);
        setVisibility('public'); // Reset to public
      } catch (error) {
        // Don't clear fields if there's an error
        console.error('Error posting:', error);
      }
    }
  };

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    // Count current images
    const currentImageCount = media.filter((m) => m.type === 'image').length;
    const remainingSlots = MAX_POST_IMAGES - currentImageCount;

    if (remainingSlots <= 0) {
      alert(`Maximum ${MAX_POST_IMAGES} images allowed per post`);
      if (imageInputRef.current) {
        imageInputRef.current.value = '';
      }
      return;
    }

    const newMedia: MediaAttachment[] = [];
    let addedCount = 0;
    let rejectedGifs = 0;

    Array.from(files).forEach((file) => {
      // Reject GIF files
      if (file.type === 'image/gif') {
        rejectedGifs++;
        return;
      }

      if (file.type.startsWith('image/') && addedCount < remainingSlots) {
        const preview = URL.createObjectURL(file);
        newMedia.push({ type: 'image', file, preview });
        addedCount++;
      }
    });

    if (rejectedGifs > 0) {
      alert(
        'GIF images are not supported. Please use JPEG, PNG, or WebP format.'
      );
    } else if (addedCount < files.length) {
      alert(
        `Only ${remainingSlots} more image(s) can be added. Maximum is ${MAX_POST_IMAGES} images per post.`
      );
    }

    setMedia([...media, ...newMedia]);
    if (imageInputRef.current) {
      imageInputRef.current.value = '';
    }
  };

  const handleVideoSelect = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    // Check if there's already a video
    const hasVideo = media.some((m) => m.type === 'video');
    if (hasVideo) {
      alert('Only one video is allowed per post');
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
      return;
    }

    // Only take the first video file
    const file = Array.from(files).find((f) => f.type.startsWith('video/'));
    if (!file) {
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
      return;
    }

    // Validate video file for unsupported formats
    const notSupportedCodec = await isHEVC(file);
    const isMKV = getFileExtension(file) === 'mkv';
    const isUnsupportedFile = notSupportedCodec || isMKV;

    if (isUnsupportedFile) {
      if (notSupportedCodec) {
        showError(`${file.name} uses the unsupported encoding: HEVC`);
      }
      if (isMKV) {
        showError(`${file.name} uses the unsupported file container: MKV`);
      }

      // Reset the input
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
      return;
    }

    // Create preview and open metadata dialog
    const preview = URL.createObjectURL(file);
    setPendingVideo({ file, preview });
    setShowVideoMetadataDialog(true);

    // Reset the input
    if (videoInputRef.current) {
      videoInputRef.current.value = '';
    }
  };

  const handleVideoMetadataConfirm = (metadata: VideoMetadataType) => {
    if (pendingVideo) {
      const newVideoAttachment: MediaAttachment = {
        type: 'video',
        file: pendingVideo.file,
        preview: pendingVideo.preview,
        videoMetadata: metadata,
      };
      setMedia([...media, newVideoAttachment]);
    }
    setShowVideoMetadataDialog(false);
    setPendingVideo(null);
  };

  const handleVideoMetadataCancel = () => {
    // Clean up the preview URL
    if (pendingVideo) {
      URL.revokeObjectURL(pendingVideo.preview);
    }
    setShowVideoMetadataDialog(false);
    setPendingVideo(null);
  };

  const handleRemoveMedia = (index: number) => {
    const mediaItem = media[index];

    // If removing a video during editing, check if it's a public video
    // Only show Q-Tube warning for public videos (not encrypted group videos)
    if (mediaItem.type === 'video' && isEditing) {
      // If this is an encrypted post (has editingPostGroupId), videos can be safely removed
      // since they're stored with the encrypted content, not published to Q-Tube
      if (!editingPostGroupId) {
        // Public video - show Q-Tube warning
        const confirmed = window.confirm(
          'Remove this video from the post?\n\n' +
            'Note: This only removes the video reference from the post. ' +
            'To delete the actual video file, please use the Q-Tube app.'
        );

        if (!confirmed) {
          return;
        }
      }
      // For encrypted videos, no confirmation needed - they'll be properly handled
    }

    const newMedia = [...media];
    if (mediaItem.existingVideo) {
      attachedQTubeKeysRef.current.delete(
        qTubeAttachmentKey(mediaItem.existingVideo)
      );
    }
    if (mediaItem.preview.startsWith('blob:')) {
      URL.revokeObjectURL(newMedia[index].preview);
    }
    newMedia.splice(index, 1);
    setMedia(newMedia);
  };

  const gifCount = media.filter((item) => item.type === 'gif').length;

  const handleSelectGif = (gif: LibraryGif) => {
    const key = libraryGifKey(gif);
    if (
      media.some(
        (item) =>
          item.type === 'gif' &&
          item.libraryGif &&
          libraryGifKey(item.libraryGif) === key
      )
    ) {
      setShowGifPicker(false);
      return;
    }
    if (gifCount >= MAX_POST_GIFS) {
      alert(`Maximum ${MAX_POST_GIFS} GIFs allowed per post`);
      return;
    }
    setMedia((current) => [...current, createLibraryGifAttachment(gif)]);
    setShowGifPicker(false);
  };

  const handleMoveMedia = (from: number, to: number) => {
    setMedia((current) => moveItem(current, from, to));
  };

  const handleMediaDragStart = (
    event: React.DragEvent<HTMLDivElement>,
    index: number
  ) => {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  };

  const handleMediaDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const handleMediaDrop = (
    event: React.DragEvent<HTMLDivElement>,
    index: number
  ) => {
    event.preventDefault();
    const from =
      dragIndex ?? Number(event.dataTransfer.getData('text/plain'));
    if (Number.isFinite(from)) {
      handleMoveMedia(from, index);
    }
    setDragIndex(null);
  };

  const imageCount = media.filter((item) => item.type === 'image').length;

  // Format text with hashtag and mention styling
  const formatTextWithHashtags = (plainText: string): string => {
    // Escape HTML first
    const escaped = plainText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Apply formatting for hashtags and mentions
    // Only match @ and # when preceded by whitespace or at start of text
    // Matches: #hashtag (with word boundary), @username, @{username with spaces}
    return escaped.replace(
      /(^|[\s])(@\{[^}]+\}|@[a-zA-Z0-9_\u2800-]+|#\w+)/g,
      (match, prefix, tag) => {
        if (tag.startsWith('#')) {
          return `${prefix}<span class="hashtag">${tag}</span>`;
        } else if (tag.startsWith('@')) {
          return `${prefix}<span class="mention">${tag}</span>`;
        }
        return match;
      }
    );
  };

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://')) return;
    if (attachingQTubeRef.current) return;
    if (mediaRef.current.some((item) => item.type === 'video')) return;

    const found = findPastedVideoLink(text);
    if (!found) return;

    const pendingKey =
      found.source === 'qtube'
        ? qTubeAttachmentKey(found.ref)
        : `${found.ref.name}:${found.ref.identifier}`;
    if (attachedQTubeKeysRef.current.has(pendingKey)) return;

    const label = pastedVideoLabel(found.source);
    attachingQTubeRef.current = true;
    setIsAttachingQTube(true);

    void (async () => {
      try {
        const metadataRef = await fetchPastedVideoMetadata(found);
        if (!metadataRef) {
          showError(`Could not find that ${label}`);
          return;
        }

        if (mediaRef.current.some((item) => item.type === 'video')) {
          return;
        }

        attachedQTubeKeysRef.current.add(qTubeAttachmentKey(metadataRef));
        const placeholder = new File([''], 'embedded-video.mp4', {
          type: 'video/mp4',
        });
        setMedia((current) => {
          if (current.some((item) => item.type === 'video')) {
            return current;
          }
          return [
            ...current,
            {
              type: 'video',
              file: placeholder,
              preview: '',
              existingVideo: metadataRef,
              sourceUrl: found.url,
            },
          ];
        });

        const nextText = removeUrlFromText(text, found.url);
        skipDomSyncRef.current = true;
        setText(nextText);
        if (contentEditableRef.current) {
          contentEditableRef.current.innerHTML =
            formatTextWithHashtags(nextText);
          setCursorPosition(
            contentEditableRef.current,
            nextText.length
          );
        }
        showSuccess(`${label} attached`);
      } catch (error) {
        console.error(`Failed to attach ${label}:`, error);
        showError(`Could not attach that ${label}`);
      } finally {
        attachingQTubeRef.current = false;
        setIsAttachingQTube(false);
      }
    })();
  }, [text]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://')) return;
    if (attachingQuotedRef.current) return;
    if (quotedPost) return;

    const found = findTorqPostLinks(text)[0];
    if (!found) return;

    attachingQuotedRef.current = true;
    setIsAttachingQuotedPost(true);

    void (async () => {
      try {
        const post = await fetchPost(found.name, found.identifier);
        if (!post) {
          showError('Could not find that post');
          return;
        }

        setQuotedPost(found);
        setQuotedPreview(previewFromQuotedPost(post));

        const nextText = extraTextWithoutPostLinks(text);
        skipDomSyncRef.current = true;
        setText(nextText);
        if (contentEditableRef.current) {
          contentEditableRef.current.innerHTML =
            formatTextWithHashtags(nextText);
          setCursorPosition(contentEditableRef.current, nextText.length);
        }
        showSuccess('Post attached');
      } catch (error) {
        console.error('Failed to attach post:', error);
        showError('Could not attach that post');
      } finally {
        attachingQuotedRef.current = false;
        setIsAttachingQuotedPost(false);
      }
    })();
  }, [quotedPost, text]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://use-embed/IMAGE')) return;
    if (attachingGifRef.current) return;

    const remainingSlots = MAX_POST_GIFS - gifCount;
    if (remainingSlots <= 0) return;

    const already = new Set(
      media
        .filter((item) => item.type === 'gif' && item.libraryGif)
        .map((item) => libraryGifKey(item.libraryGif!))
    );
    const found = findLibraryGifEmbeds(text).find(
      (item) => !already.has(libraryGifKey(item.gif))
    );
    if (!found) return;

    attachingGifRef.current = true;
    setMedia((current) => [...current, createLibraryGifAttachment(found.gif)]);
    const nextText = removeUrlFromText(text, found.url);
    skipDomSyncRef.current = true;
    setText(nextText);
    if (contentEditableRef.current) {
      contentEditableRef.current.innerHTML = formatTextWithHashtags(nextText);
    }
    attachingGifRef.current = false;
  }, [gifCount, media, text]);

  const extractPlainText = (source: HTMLElement | string): string =>
    typeof source === 'string'
      ? htmlToPlainText(source)
      : elementToPlainText(source);

  const getCursorPosition = (element: HTMLElement, range: Range): number =>
    getPlainTextOffset(element, range);

  // Set cursor position in formatted HTML
  const setCursorPosition = (element: HTMLElement, position: number) => {
    const selection = window.getSelection();
    if (!selection) return;

    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null
    );

    let currentPos = 0;
    let targetNode: Node | null = null;
    let targetOffset = 0;

    let node;
    while ((node = walker.nextNode())) {
      const nodeLength = node.textContent?.length || 0;
      if (currentPos + nodeLength >= position) {
        targetNode = node;
        targetOffset = position - currentPos;
        break;
      }
      currentPos += nodeLength;
    }

    if (targetNode) {
      const range = document.createRange();
      range.setStart(
        targetNode,
        Math.min(targetOffset, targetNode.textContent?.length || 0)
      );
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      // Fallback: set cursor to end
      const endRange = document.createRange();
      endRange.selectNodeContents(element);
      endRange.collapse(false);
      selection.removeAllRanges();
      selection.addRange(endRange);
    }
  };

  useEffect(() => {
    setSelectedMentionIndex(0);
  }, [mentionSuggestions]);

  // Handle contentEditable input.
  // Never rebuild innerHTML while the user is typing. Android WebView / Gboard
  // keep a composing word and replace it on each prediction. If we rewrite the
  // DOM, the IME cannot replace that word and concatenates instead
  // ("notif" + "notificat" + "notification").
  const handleContentEditableInput = () => {
    if (!contentEditableRef.current) return;

    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const rangeInEditor =
      !!range &&
      contentEditableRef.current.contains(range.commonAncestorContainer);

    const cursorPosition =
      rangeInEditor && range
        ? getCursorPosition(contentEditableRef.current, range)
        : extractPlainText(contentEditableRef.current).length;

    const plainText = extractPlainText(contentEditableRef.current);
    skipDomSyncRef.current = true;
    setText(plainText);

    const textBeforeCursor = plainText.substring(0, cursorPosition);
    const mentionQuery = extractMentionQuery(textBeforeCursor);

    if (mentionQuery !== null) {
      if (!mentionPopoverPositionSetRef.current && range) {
        const rect = range.getBoundingClientRect();
        setMentionPopoverPosition({
          top: rect.bottom + 8,
          left: rect.left,
        });
        mentionPopoverPositionSetRef.current = true;
      }

      setShowMentionPopover(true);
      setMentionSearchQuery(mentionQuery);
      searchMentionUsers(mentionQuery);
    } else if (mentionQuery === null) {
      setShowMentionPopover(false);
      setMentionSearchQuery('');
      mentionPopoverPositionSetRef.current = false;
      resetMentionSearch();
    }
  };

  const applyHighlights = (restoreCursor = false) => {
    const element = contentEditableRef.current;
    if (!element || isComposingRef.current) return;

    const plainText = extractPlainText(element);
    const formatted = formatTextWithHashtags(plainText);
    if (element.innerHTML === formatted) return;

    let cursorPosition = plainText.length;
    if (restoreCursor) {
      const selection = window.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (range && element.contains(range.commonAncestorContainer)) {
        cursorPosition = getCursorPosition(element, range);
      }
    }

    element.innerHTML = formatted;
    if (restoreCursor) {
      setCursorPosition(element, cursorPosition);
    }
  };

  // Sync the editor only for external text changes (edit mode, mention insert).
  // Never clobber a focused editor — IME text can be newer than React state.
  useEffect(() => {
    if (skipDomSyncRef.current) {
      skipDomSyncRef.current = false;
      return;
    }

    const element = contentEditableRef.current;
    if (!element) return;
    if (document.activeElement === element) return;
    if (extractPlainText(element) === text) return;

    element.innerHTML = formatTextWithHashtags(text);
  }, [text]);

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    if (contentEditableRef.current) {
      const selection = window.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;

      if (range) {
        range.deleteContents();
        const textNode = document.createTextNode(emojiData.emoji);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }

      handleContentEditableInput();
    }
    setShowEmojiPicker(false);
  };

  // Handle mention selection from autocomplete
  const handleMentionSelect = (mentionName: string) => {
    if (contentEditableRef.current) {
      const selection = window.getSelection();
      if (selection?.rangeCount) {
        const plainText = extractPlainText(contentEditableRef.current);
        const cursorPosition = getCursorPosition(
          contentEditableRef.current,
          selection.getRangeAt(0)
        );

        // Find the @ symbol position
        const textBeforeCursor = plainText.substring(0, cursorPosition);
        const lastAtIndex = textBeforeCursor.lastIndexOf('@');

        if (lastAtIndex !== -1) {
          // Format mention: wrap in {} only if name contains space
          const formattedMention = mentionName.includes(' ')
            ? `@{${mentionName}}`
            : `@${mentionName}`;

          // Replace from @ to cursor with formatted mention
          const newText =
            plainText.substring(0, lastAtIndex) +
            formattedMention +
            ' ' +
            plainText.substring(cursorPosition);

          skipDomSyncRef.current = true;
          setText(newText);

          contentEditableRef.current.innerHTML =
            formatTextWithHashtags(newText);

          // Set cursor after the mention and space
          const newCursorPosition = lastAtIndex + formattedMention.length + 1; // +1 for space
          setCursorPosition(contentEditableRef.current, newCursorPosition);

          // Focus back on the contentEditable
          contentEditableRef.current.focus();
        }
      }
    }

    setShowMentionPopover(false);
    setMentionSearchQuery('');
    mentionPopoverPositionSetRef.current = false;
    resetMentionSearch();
  };

  const insertParagraphGap = (softBreak = false) => {
    if (paragraphHandledRef.current) return;
    paragraphHandledRef.current = true;
    insertPlainTextAtCursor(softBreak ? '\n' : '\n\n');
    handleContentEditableInput();
    queueMicrotask(() => {
      paragraphHandledRef.current = false;
    });
  };

  const handleBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent).inputType;
    const isParagraphInput =
      inputType === 'insertParagraph' || inputType === 'insertLineBreak';
    if (!isParagraphInput || isComposingRef.current) return;

    e.preventDefault();
    if (showMentionPopover) return;
    insertParagraphGap(inputType === 'insertLineBreak');
  };

  // Handle keyboard navigation in mention popover, and Enter as a paragraph gap
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showMentionPopover) {
      if (e.key === 'ArrowDown') {
        if (mentionSuggestions.length === 0) return;
        e.preventDefault();
        setSelectedMentionIndex((prev) =>
          prev < mentionSuggestions.length - 1 ? prev + 1 : prev
        );
      } else if (e.key === 'ArrowUp') {
        if (mentionSuggestions.length === 0) return;
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev > 0 ? prev - 1 : 0));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (mentionSuggestions.length === 0) return;
        e.preventDefault();
        handleMentionSelect(mentionSuggestions[selectedMentionIndex]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setShowMentionPopover(false);
        setMentionSearchQuery('');
        mentionPopoverPositionSetRef.current = false;
        resetMentionSearch();
      }
      return;
    }

    if (
      e.key === 'Enter' &&
      !e.nativeEvent.isComposing &&
      !isComposingRef.current
    ) {
      e.preventDefault();
      insertParagraphGap(e.shiftKey);
    }
  };

  return (
    <>
      <NewPostContainer>
        {/* Desktop Avatar */}
        <DesktopAvatar>
          <StyledAvatar name={userName} src={userAvatar} alt={userName}>
            {userName[0]}
          </StyledAvatar>
        </DesktopAvatar>

        <InputSection>
          {/* Mobile Header - Avatar inline with placeholder */}
          <MobileHeader>
            <StyledAvatar name={userName} src={userAvatar} alt={userName}>
              {userName[0]}
            </StyledAvatar>
          </MobileHeader>

          <TextFieldWrapper>
            <StyledContentEditable
              ref={contentEditableRef}
              contentEditable
              data-testid="new-post-composer"
              data-placeholder={placeholder}
              onInput={handleContentEditableInput}
              onBeforeInput={handleBeforeInput}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
                handleContentEditableInput();
              }}
              onBlur={() => {
                requestAnimationFrame(() => {
                  if (
                    document.activeElement === contentEditableRef.current ||
                    (mentionPopoverRef.current &&
                      mentionPopoverRef.current.contains(
                        document.activeElement
                      ))
                  ) {
                    return;
                  }
                  applyHighlights();
                });
              }}
              onKeyDown={handleKeyDown}
              onPaste={(e) => {
                // Check if there are any image files in the clipboard
                const clipboardItems = e.clipboardData.items;
                let hasImageFile = false;

                for (let i = 0; i < clipboardItems.length; i++) {
                  const item = clipboardItems[i];
                  if (item.type.startsWith('image/')) {
                    hasImageFile = true;
                    const file = item.getAsFile();

                    if (file) {
                      // Reject GIF files
                      if (file.type === 'image/gif') {
                        e.preventDefault();
                        alert(
                          'GIF images are not supported. Please use JPEG, PNG, or WebP format.'
                        );
                        return;
                      }

                      // Count current images
                      const currentImageCount = media.filter(
                        (m) => m.type === 'image'
                      ).length;
                      const remainingSlots = MAX_POST_IMAGES - currentImageCount;

                      if (remainingSlots <= 0) {
                        e.preventDefault();
                        alert(`Maximum ${MAX_POST_IMAGES} images allowed per post`);
                        return;
                      }

                      // Add the pasted image
                      const preview = URL.createObjectURL(file);
                      const newMedia: MediaAttachment = {
                        type: 'image',
                        file,
                        preview,
                      };
                      setMedia([...media, newMedia]);
                    }

                    // Prevent default paste behavior for images
                    e.preventDefault();
                    return;
                  }
                }

                // Handle text paste normally if no images
                if (!hasImageFile) {
                  e.preventDefault();
                  const plainText = e.clipboardData.getData('text/plain');
                  const selection = window.getSelection();
                  if (selection?.rangeCount) {
                    const range = selection.getRangeAt(0);
                    range.deleteContents();
                    const textNode = document.createTextNode(plainText);
                    range.insertNode(textNode);
                    range.setStartAfter(textNode);
                    range.collapse(true);
                    selection.removeAllRanges();
                    selection.addRange(range);
                  }
                  handleContentEditableInput();
                }
              }}
              suppressContentEditableWarning
            />
          </TextFieldWrapper>

          {isAttachingQTube && (
            <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
              Attaching video…
            </Box>
          )}
          {isAttachingQuotedPost && (
            <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
              Attaching post…
            </Box>
          )}
          {quotedPost && (
            <QuotedPostCard
              link={quotedPost}
              preview={quotedPreview}
              onRemove={() => {
                setQuotedPost(null);
                setQuotedPreview(null);
              }}
            />
          )}

          <GroupInviteEmbeds source={text} />
          <SubwireArticleEmbeds source={text} />

          {pollOptions && (
            <PollComposer options={pollOptions} onChange={setPollOptions} />
          )}

          {media.length > 0 && (
            <>
            <MediaPreviewContainer>
              {media.map((item, index) => {
                // For existing videos, find the metadata
                const existingVideoMetadata =
                  item.type === 'video' && item.existingVideo
                    ? videosWithMetadata.find(
                        (v) =>
                          v.metadataIdentifier ===
                          item.existingVideo!.identifier
                      )
                    : null;

                return (
                  <MediaPreviewItem
                    key={`${item.preview}-${index}`}
                    $dragging={dragIndex === index}
                    draggable
                    onDragStart={(event) => handleMediaDragStart(event, index)}
                    onDragOver={handleMediaDragOver}
                    onDrop={(event) => handleMediaDrop(event, index)}
                    onDragEnd={() => setDragIndex(null)}
                  >
                    {item.type === 'image' ? (
                      <MediaPreview
                        src={item.preview}
                        alt={item.file.name || `Image ${index + 1}`}
                      />
                    ) : item.type === 'gif' && item.libraryGif ? (
                      <>
                        <GifImage
                          eager
                          fill
                          fit="cover"
                          gif={item.libraryGif}
                          spinnerSize={16}
                        />
                        <VideoMetadataOverlay>GIF</VideoMetadataOverlay>
                      </>
                    ) : item.existingVideo ? (
                      existingVideoMetadata ? (
                        <>
                          <MediaPreview
                            src={
                              existingVideoMetadata.metadata.videoImage ||
                              '/default-video-thumb.png'
                            }
                            alt={
                              existingVideoMetadata.metadata.title ||
                              'Q-Tube video'
                            }
                          />
                          <VideoMetadataOverlay>
                            {existingVideoMetadata.metadata.title}
                          </VideoMetadataOverlay>
                        </>
                      ) : (
                        <Box
                          sx={{
                            width: '100%',
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            bgcolor: 'action.hover',
                          }}
                        >
                          <CircularProgress size={24} />
                        </Box>
                      )
                    ) : (
                      // New video upload
                      <>
                        <VideoPreview src={item.preview} controls />
                        {item.videoMetadata && (
                          <VideoMetadataOverlay>
                            {item.videoMetadata.title}
                          </VideoMetadataOverlay>
                        )}
                      </>
                    )}
                    <RemoveMediaButton
                      size="small"
                      aria-label={`Remove ${item.type} ${index + 1}`}
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={() => handleRemoveMedia(index)}
                    >
                      <CloseIcon fontSize="small" />
                    </RemoveMediaButton>
                    {media.length > 1 && (
                      <ReorderBar>
                        <ReorderButton
                          size="small"
                          aria-label={`Move ${item.type} left`}
                          disabled={index === 0}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={() => handleMoveMedia(index, index - 1)}
                        >
                          <ChevronLeftIcon fontSize="small" />
                        </ReorderButton>
                        <ReorderButton
                          size="small"
                          aria-label={`Move ${item.type} right`}
                          disabled={index === media.length - 1}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={() => handleMoveMedia(index, index + 1)}
                        >
                          <ChevronRightIcon fontSize="small" />
                        </ReorderButton>
                      </ReorderBar>
                    )}
                  </MediaPreviewItem>
                );
              })}
            </MediaPreviewContainer>
            {media.length > 1 && (
              <Box sx={{ fontSize: 12, color: 'text.secondary' }}>
                Drag or use the arrows to rearrange
              </Box>
            )}
            </>
          )}

          <ActionsBar>
            <MediaActions>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                multiple
                style={{ display: 'none' }}
                onChange={handleImageSelect}
              />
              <IconButton
                size="small"
                color="primary"
                onClick={() => imageInputRef.current?.click()}
                title={
                  imageCount >= MAX_POST_IMAGES
                    ? `Maximum ${MAX_POST_IMAGES} images per post`
                    : `Add images (${imageCount}/${MAX_POST_IMAGES})`
                }
                disabled={imageCount >= MAX_POST_IMAGES}
                sx={{
                  '&.Mui-disabled': {
                    opacity: 0.4,
                    cursor: 'not-allowed',
                  },
                }}
              >
                <ImageIcon />
              </IconButton>

              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                style={{ display: 'none' }}
                onChange={handleVideoSelect}
              />
              <IconButton
                size="small"
                color="primary"
                onClick={() => {
                  setShowEmojiPicker(false);
                  setShowGifPicker(true);
                }}
                title={
                  gifCount >= MAX_POST_GIFS
                    ? `Maximum ${MAX_POST_GIFS} GIFs per post`
                    : `Add GIF (${gifCount}/${MAX_POST_GIFS})`
                }
                disabled={gifCount >= MAX_POST_GIFS}
                aria-label="Add GIF"
                sx={{
                  ...(showGifPicker ? { bgcolor: 'action.selected' } : {}),
                  '&.Mui-disabled': {
                    opacity: 0.4,
                    cursor: 'not-allowed',
                  },
                }}
              >
                <GifBoxOutlinedIcon />
              </IconButton>

              <IconButton
                size="small"
                color="primary"
                onClick={() => videoInputRef.current?.click()}
                title={
                  media.some((m) => m.type === 'video')
                    ? 'Only one video per post'
                    : 'Add video'
                }
                disabled={media.some((m) => m.type === 'video')}
                sx={{
                  '&.Mui-disabled': {
                    opacity: 0.4,
                    cursor: 'not-allowed',
                  },
                }}
              >
                <VideoLibraryIcon />
              </IconButton>

              <IconButton
                size="small"
                color="primary"
                onClick={() =>
                  setPollOptions((current) =>
                    current ? null : createEmptyPollDraft()
                  )
                }
                title={pollOptions ? 'Remove poll' : 'Add poll'}
                sx={
                  pollOptions
                    ? { bgcolor: 'action.selected' }
                    : undefined
                }
              >
                <PollIcon />
              </IconButton>

              <IconButton
                size="small"
                color="primary"
                onClick={() => {
                  // Focus on the input before opening emoji picker
                  if (
                    contentEditableRef.current &&
                    document.activeElement !== contentEditableRef.current
                  ) {
                    contentEditableRef.current.focus();
                  }
                  setShowEmojiPicker(!showEmojiPicker);
                }}
                title="Add emoji"
              >
                <EmojiEmotionsIcon />
              </IconButton>
            </MediaActions>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {/* Only show visibility selector when creating a new post (not editing or replying) */}
              {!DISABLE_SUBSCRIPTIONS && !isEditing && !isReplying && (
                <VisibilitySelector size="small">
                  <Select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value)}
                    displayEmpty
                    sx={{
                      fontSize: '14px',
                      height: '36px',
                      '& .MuiSelect-select': {
                        padding: '8px 14px',
                      },
                    }}
                  >
                    <MenuItem value="public">
                      <Box
                        sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                      >
                        <PublicIcon fontSize="small" />
                        <span>Public</span>
                      </Box>
                    </MenuItem>
                    {enrichedAttachedGroups.map((group: AttachedGroup) => (
                      <MenuItem key={group.groupId} value={group.groupId}>
                        <Box
                          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                        >
                          <LockIcon fontSize="small" />
                          <span>{group.groupName}</span>
                        </Box>
                      </MenuItem>
                    ))}
                  </Select>
                </VisibilitySelector>
              )}
              <PostButton
                disabled={
                  (!text.trim() &&
                    media.length === 0 &&
                    !poll &&
                    !quotedPost) ||
                  isPublishing
                }
                onClick={handlePost}
              >
                {isPublishing
                  ? 'Publishing...'
                  : shouldPublishAsRepost({
                        isReply: isReplying,
                        isEdit: isEditing,
                        quotedPost,
                        text,
                        hasMedia: media.length > 0,
                        hasPoll: Boolean(poll),
                      })
                    ? 'Repost'
                    : 'Post'}
              </PostButton>
            </Box>
          </ActionsBar>
        </InputSection>
      </NewPostContainer>

      {showEmojiPicker &&
        createPortal(
          <>
            <Box
              sx={{
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(0, 0, 0, 0.5)',
                zIndex: 9998,
              }}
              onClick={() => setShowEmojiPicker(false)}
            />
            <EmojiPickerContainer ref={emojiPickerRef}>
                <EmojiPicker
                  onEmojiClick={handleEmojiClick}
                  autoFocusSearch={false}
                  emojiStyle={EmojiStyle.NATIVE}
                  theme={
                    theme.palette.mode === 'dark' ? Theme.DARK : Theme.LIGHT
                  }
                  height={Math.min(400, window.innerHeight - 48)}
                  width={Math.min(350, window.innerWidth - 24)}
                  lazyLoadEmojis={true}
                />
            </EmojiPickerContainer>
          </>,
          document.body
        )}

      <GifPicker
        open={showGifPicker}
        onClose={() => setShowGifPicker(false)}
        onSelect={handleSelectGif}
      />

      {showVideoMetadataDialog && (
          <VideoMetadataDialog
            open={showVideoMetadataDialog}
            videoFile={pendingVideo?.file || null}
            videoPreview={pendingVideo?.preview || null}
            onConfirm={handleVideoMetadataConfirm}
            onCancel={handleVideoMetadataCancel}
            isEncrypted={visibility !== 'public'}
          />
      )}

      {showMentionPopover &&
        createPortal(
          <MentionAutocomplete
            ref={mentionPopoverRef}
            query={mentionSearchQuery}
            suggestions={mentionSuggestions}
            followedNames={followedNames}
            selectedIndex={selectedMentionIndex}
            isSearching={isMentionSearching}
            top={mentionPopoverPosition.top}
            left={mentionPopoverPosition.left}
            onSelect={handleMentionSelect}
            onHoverIndex={setSelectedMentionIndex}
          />,
          document.body
        )}
    </>
  );
}
