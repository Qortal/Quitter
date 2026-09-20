import {
  Avatar,
  IconButton,
  Typography,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Dialog,
  Skeleton,
  Snackbar,
  CircularProgress,
  Box,
  Tooltip,
  Popover,
} from '@mui/material';
import { styled } from '@mui/system';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import RepeatIcon from '@mui/icons-material/Repeat';
import ShareIcon from '@mui/icons-material/Share';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PushPinIcon from '@mui/icons-material/PushPin';
import BlockIcon from '@mui/icons-material/Block';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VisibilityIcon from '@mui/icons-material/Visibility';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import CloseIcon from '@mui/icons-material/Close';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import LockIcon from '@mui/icons-material/Lock';
import ImageIcon from '@mui/icons-material/Image';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {
  formatTimestamp,
  QortalMetadata,
  useGlobal,
  VideoPlayer,
  Service,
  useBlockedNames as useBlockedNamesQapp,
  showSuccess,
  showError,
} from 'qapp-core';
import { Post as PostType, base64ToBytes } from '../utils/postQdn';
import { copyToClipboard } from '../utils/clipboard';

// Declare qortalRequest as a global function (provided by Qortal runtime)

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import { useReplies } from '../hooks/useReplies';
import { useReplyThread } from '../hooks/useReplyThread';
import { useReposts } from '../hooks/useReposts';
import { useHasReposted } from '../hooks/useHasReposted';
import { useHasLiked } from '../hooks/useHasLiked';
import { useLikes } from '../hooks/useLikes';
import { LikedBy, ReactionUsers } from './LikedBy';
import { QortalDisplayName } from './QortalDisplayName';
import { useVideoMetadata } from '../hooks/useVideoMetadata';
import { useParentPost } from '../hooks/useParentPost';
import { useIntersectionObserver } from '../hooks/useIntersectionObserver';
import { LazyImage } from './LazyImage';
import { userNamesAtom } from '../state/global/userNames';
import { isPublicNodeAtom } from '../state/global/system';
import { memberGroupsAtom } from '../state/global/profile';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useIsFollowingFromList } from '../hooks/useFollows';
import { useBookmarksList, useIsBookmarked } from '../hooks/useBookmarks';
import { BookmarkFolderPickerButton } from './BookmarkFolderPicker';
import { bookmarkId } from '../utils/bookmarkHelpers';
import { GroupInviteEmbeds } from './GroupInviteEmbed';
import { SubwireArticleEmbeds } from './SubwireArticleEmbed';
import { QortalAppEmbeds } from './QortalAppEmbed';
import { QuotedPostEmbeds } from './QuotedPostEmbed';
import { PostGifEmbeds } from './PostGifEmbeds';
import { PostPoll } from './PostPoll';
import {
  gifsFromPostSources,
  libraryGifResourceUrl,
  type PostLibraryGif,
} from '../utils/libraryGifs';
import { isValidPoll, type PostPoll as PostPollData } from '../utils/polls';
import { shouldHideQuitterCompatLink } from '../utils/quitterCompat';
import { shouldIgnorePostNavigation } from '../utils/textSelection';
import { ImageViewer } from './ImageViewer';
import { hiddenUsersAtom } from '../state/global/settings';
import {
  addHiddenUsers,
  isHiddenUser,
  MAX_HIDDEN_USERS,
  removeHiddenUser,
} from '../utils/contentFilters';

const StyledAvatar = styled(Avatar)(({ theme }) => ({
  transition: 'transform 0.2s ease',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 2px 8px rgba(0, 0, 0, 0.1)',
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    width: '36px',
    height: '36px',
    flexShrink: 0,
  },
}));

const DesktopAvatar = styled('div')(({ theme }) => ({
  display: 'block',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const MobilePostHeader = styled('div')(({ theme }) => ({
  display: 'none',
  '@media (max-width: 1000px)': {
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(1),
    width: '100%',
  },
}));

const MobileHeaderContent = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
});

const PostContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  padding: theme.spacing(2.5),
  margin: theme.spacing(1.5),
  marginTop: 0,
  width: '100%',
  maxWidth: '100%',
  minHeight: '180px', // Prevent layout shift by reserving minimum space
  borderRadius: theme.spacing(2),
  backgroundColor: theme.palette.background.paper,
  cursor: 'pointer',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
  position: 'relative',
  // Performance optimizations
  willChange: 'transform', // Hint browser to optimize for transform changes
  // Only transition transform for GPU acceleration - fast and snappy
  transition: 'transform 0.1s ease-out, box-shadow 0.15s ease-out',
  // Smooth fade-in animation when content loads
  '@keyframes fadeInUp': {
    from: {
      opacity: 0,
      transform: 'translateY(10px)',
    },
    to: {
      opacity: 1,
      transform: 'translateY(0)',
    },
  },
  animation: 'fadeInUp 0.3s ease-out',
  // Use pseudo-element for hover overlay (GPU-accelerated)
  '&::before': {
    content: '""',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: theme.spacing(2),
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.02)'
        : 'rgba(0, 0, 0, 0.01)',
    opacity: 0,
    transition: 'opacity 0.1s ease-out',
    pointerEvents: 'none',
  },
  '&:hover': {
    // Use transform for GPU acceleration (much faster than box-shadow alone)
    transform: 'translateZ(0) scale(1.005)', // Subtle scale, translateZ forces GPU
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 4px 12px rgba(0, 0, 0, 0.3)'
        : '0 4px 12px rgba(0, 0, 0, 0.1)',
  },
  '&:hover::before': {
    opacity: 1,
  },
  // Mobile optimizations - change to column layout
  '@media (max-width: 1000px)': {
    flexDirection: 'column',
    padding: theme.spacing(1.5),
    margin: 0,
    borderRadius: 0,
    minHeight: 'auto',
  },
}));

const PostContent = styled('div')(({ theme }) => ({
  flex: 1,
  marginLeft: theme.spacing(1.5),
  minWidth: 0, // Allow flex item to shrink below content size
  maxWidth: '100%',
  width: '100%',
  wordWrap: 'break-word',
  wordBreak: 'break-word',
  overflowWrap: 'break-word',
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    marginLeft: 0,
    width: '100%',
  },
}));

const PostHeader = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: theme.spacing(0.5),
  minWidth: 0,
  width: '100%',
  gap: theme.spacing(1),
  flexWrap: 'wrap',
  // Hide on mobile - we use MobilePostHeader instead
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const UserInfo = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
  minWidth: 0,
  flex: 1,
  overflow: 'hidden',
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    flexWrap: 'wrap',
  },
}));

const PostActions = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'space-between',
  marginTop: theme.spacing(1),
  maxWidth: '425px',
  // Better spacing on mobile
  '@media (max-width: 1000px)': {
    maxWidth: '100%',
    gap: theme.spacing(0.5),
  },
}));

const ActionButton = styled(IconButton)(({ theme }) => ({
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

const ActionGroup = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
});

const MediaContainer = styled('div')(({ theme }) => ({
  marginTop: theme.spacing(1.5),
  marginBottom: theme.spacing(1),
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  border: `1px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 4px 12px rgba(0, 0, 0, 0.3)'
      : '0 4px 12px rgba(0, 0, 0, 0.08)',
  transition: 'transform 0.2s ease',
  maxWidth: '100%',
  width: '100%',
  '&:hover': {
    transform: 'scale(1.01)',
  },
}));

const MediaGrid = styled('div')<{ count: number }>(({ theme, count }) => {
  const columns = count === 1 ? 1 : count <= 4 ? 2 : 3;
  const compact = count > 4;
  return {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, 1fr)`,
    gap: '2px',
    maxHeight:
      count === 1 ? '500px' : compact ? 'none' : count === 3 ? '450px' : '300px',
    minHeight: count === 1 ? '300px' : compact ? '140px' : '200px',
    gridAutoRows:
      count === 1 ? '100%' : compact ? '140px' : count === 3 ? '200px' : '200px',
    maxWidth: '100%',
    width: '100%',
    '@media (max-width: 1000px)': {
      gridTemplateColumns: `repeat(${count === 1 ? 1 : 2}, 1fr)`,
      maxHeight:
        count === 1
          ? 'none'
          : compact
            ? 'none'
            : count === 2
              ? '400px'
              : count === 3
                ? '450px'
                : '300px',
      minHeight: count === 1 ? 'auto' : compact ? '140px' : '180px',
      gridAutoRows:
        count === 1 ? 'auto' : compact ? '140px' : '200px',
    },
  };
});

const VideoContainer = styled('div')({
  position: 'relative',
  width: '100%',
  height: '100%',
  minHeight: '150px',
});

const VideoMetadataOverlay = styled('div')(({ theme }) => ({
  position: 'absolute',
  bottom: 0,
  left: 0,
  right: 0,
  background: 'linear-gradient(to top, rgba(0, 0, 0, 0.9), transparent)',
  padding: theme.spacing(1.5, 1.5, 1, 1.5),
  color: '#fff',
  pointerEvents: 'none',
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(0.5),
}));

const VideoTitle = styled('div')({
  fontSize: '14px',
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

const VideoPlayIconOverlay = styled('div')({
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  pointerEvents: 'none',
  zIndex: 1,
});

const VideoSkeletonContainer = styled('div')({
  position: 'relative',
  width: '100%',
  paddingTop: '56.25%', // 16:9 aspect ratio
  backgroundColor: '#000',
  borderRadius: '8px',
  overflow: 'hidden',
});

const VideoSkeletonContent = styled('div')({
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
});

const ImageViewerDialog = styled(Dialog)(() => ({
  '& .MuiDialog-paper': {
    maxWidth: '100vw',
    maxHeight: '100vh',
    width: '100vw',
    height: '100vh',
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    boxShadow: 'none',
    margin: 0,
    borderRadius: 0,
  },
  '& .MuiBackdrop-root': {
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
  },
}));

const ImageViewerContent = styled('div')({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  height: '100vh',
});

const CloseButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  top: theme.spacing(2),
  right: theme.spacing(2),
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.5)',
  '&:hover': {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  zIndex: 1,
}));


const PinnedIndicator = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  color: theme.palette.text.secondary,
  fontSize: '13px',
  marginBottom: theme.spacing(1),
  maxWidth: '100%',
  wordBreak: 'break-word',
  '& svg': {
    fontSize: '16px',
    flexShrink: 0,
  },
}));

const ReplyingToIndicator = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  color: theme.palette.text.secondary,
  fontSize: '13px',
  marginBottom: theme.spacing(0.5),
  cursor: 'pointer',
  width: 'fit-content',
  maxWidth: '100%',
  padding: theme.spacing(0.5, 0),
  borderRadius: theme.spacing(0.5),
  transition: 'all 0.2s ease',
  wordBreak: 'break-word',
  '&:hover': {
    color: theme.palette.primary.main,
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.1)'
        : 'rgba(29, 155, 240, 0.05)',
  },
}));

const RepostedByIndicator = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  color: theme.palette.text.secondary,
  fontSize: '13px',
  fontWeight: 500,
  marginBottom: theme.spacing(0.75),
  paddingLeft: theme.spacing(0.5),
  maxWidth: '100%',
  wordBreak: 'break-word',
  '& svg': {
    fontSize: '18px',
    color: 'var(--torq-repost, #00ba7c)',
    flexShrink: 0,
  },
}));

const EncryptedIndicator = styled('div')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  padding: theme.spacing(0.25, 1),
  borderRadius: '12px',
  fontSize: '12px',
  fontWeight: 600,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 152, 0, 0.15)'
      : 'rgba(255, 152, 0, 0.1)',
  color: theme.palette.mode === 'dark' ? '#ffb74d' : '#f57c00',
  border: `1px solid ${
    theme.palette.mode === 'dark'
      ? 'rgba(255, 152, 0, 0.3)'
      : 'rgba(255, 152, 0, 0.2)'
  }`,
  '& svg': {
    fontSize: '14px',
  },
  // Mobile: show only icon, hide text
  '@media (max-width: 600px)': {
    padding: theme.spacing(0.5),
    gap: 0,
    '& .encrypted-text, & .info-icon': {
      display: 'none',
    },
  },
}));

const Hashtag = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  '&:hover': {
    textDecoration: 'underline',
    color: theme.palette.primary.dark,
  },
}));

const Mention = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  '&:hover': {
    textDecoration: 'underline',
    color: theme.palette.primary.dark,
  },
}));

const LinkText = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 500,
  cursor: 'pointer',
  textDecoration: 'underline',
  transition: 'all 0.2s ease',
  wordBreak: 'break-all',
  '&:hover': {
    color: theme.palette.primary.dark,
    opacity: 0.8,
  },
}));

const QortalLinkText = styled('span')({
  color: '#8ab4f8',
  fontWeight: 500,
  cursor: 'pointer',
  textDecoration: 'underline',
  transition: 'all 0.2s ease',
  wordBreak: 'break-all',
  '&:hover': {
    opacity: 0.8,
  },
});

const ShowMoreButton = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: '15px',
  marginLeft: theme.spacing(0.5),
  transition: 'all 0.2s ease',
  '&:hover': {
    textDecoration: 'underline',
    color: theme.palette.primary.dark,
  },
}));

const ParentPostContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5),
  marginBottom: theme.spacing(1.5),
  marginTop: theme.spacing(0.5),
  borderRadius: theme.spacing(1.5),
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.02)'
      : 'rgba(0, 0, 0, 0.02)',
  cursor: 'pointer',
  transition: 'all 0.2s ease',
  position: 'relative',
  '&::before': {
    content: '""',
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '3px',
    backgroundColor: theme.palette.primary.main,
    borderRadius: theme.spacing(1.5, 0, 0, 1.5),
  },
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(0, 0, 0, 0.04)',
    borderColor: theme.palette.primary.main,
  },
}));

const ParentPostContent = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
});

const ParentPostHeader = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
  color: theme.palette.text.secondary,
}));

const ParentPostText = styled('div')(({ theme }) => ({
  fontSize: '14px',
  color: theme.palette.text.primary,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  display: '-webkit-box',
  WebkitLineClamp: 3,
  WebkitBoxOrient: 'vertical',
  wordBreak: 'break-word',
  lineHeight: 1.4,
}));

const ParentPostSkeleton = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5),
  marginBottom: theme.spacing(1.5),
  marginTop: theme.spacing(0.5),
  borderRadius: theme.spacing(1.5),
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.02)'
      : 'rgba(0, 0, 0, 0.02)',
}));

const EncryptedContentContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.spacing(2),
  padding: theme.spacing(3),
  marginTop: theme.spacing(1.5),
  marginBottom: theme.spacing(1),
  borderRadius: theme.spacing(2),
  border: `2px dashed ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 193, 7, 0.05)'
      : 'rgba(255, 193, 7, 0.03)',
}));

const EncryptedIconWrapper = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '64px',
  height: '64px',
  borderRadius: '50%',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 193, 7, 0.15)'
      : 'rgba(255, 193, 7, 0.1)',
  color: theme.palette.warning.main,
}));

const ResourceTypeChip = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  padding: theme.spacing(0.5, 1.5),
  borderRadius: theme.spacing(1),
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.1)'
      : 'rgba(0, 0, 0, 0.08)',
  fontSize: '13px',
  fontWeight: 500,
}));

// Helper function to extract components from qortal:// URLs
const extractQortalComponents = (url: string) => {
  if (!url || !url.startsWith('qortal://')) {
    return null;
  }

  // Skip links starting with "qortal://use-"
  if (url.startsWith('qortal://use-')) {
    return null;
  }

  const cleanUrl = url.replace(/^(qortal:\/\/)/, '');
  if (cleanUrl.includes('/')) {
    const parts = cleanUrl.split('/');
    const service = parts[0].toUpperCase();
    parts.shift();
    const name = parts[0];
    parts.shift();
    let identifier;
    const path = parts.join('/');
    return { service, name, identifier, path };
  }

  return null;
};

// Helper function to detect image MIME type from base64 data
const detectImageMimeType = (base64: string): string => {
  try {
    const binary = atob(base64.substring(0, 20));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    // PNG: 89 50 4E 47
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return 'image/png';
    }
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    // WebP: RIFF ... WEBP
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // GIF: 47 49 46
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return 'image/gif';
    }

    // Default to WebP as that's what compressImage uses
    return 'image/webp';
  } catch (error) {
    return 'image/webp';
  }
};

export interface PostData {
  data: PostType;
  qortalMetadata: QortalMetadata;
  reposterName?: string; // Name of the user who reposted (for display purposes)
  reposterIdentifier?: string; // Identifier of the user who reposted
  reposterService?: string; // Service of the user who reposted
}

interface PostProps {
  post: PostData;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string, groupId?: number) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  isPinned?: boolean;
  isReplyInThread?: boolean; // When true, hide the "Replying to" section for nested replies
}

export function Post({
  post,
  onLike = () => {},
  onRetweet = () => {},
  onReply = () => {},
  onShare = () => {},
  onEdit,
  onDelete,
  onPin,
  onClick = () => {},
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
  isPinned = false,
  isReplyInThread = false,
}: PostProps) {
  const { auth } = useGlobal();
  const { addToBlockedList } = useBlockedNamesQapp();
  const { hasFetched } = useBlockedNames();
  const userNames = useAtomValue(userNamesAtom);
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const memberGroups = useAtomValue(memberGroupsAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [blockMenuAnchorEl, setBlockMenuAnchorEl] =
    useState<null | HTMLElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(
    null
  );
  const [selectedVideoIndex, setSelectedVideoIndex] = useState<number | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [encryptedBadgeAnchorEl, setEncryptedBadgeAnchorEl] =
    useState<null | HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Ref for intersection observer to detect when post is visible
  const postRef = useRef<HTMLDivElement>(null);
  const postPointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isVisible = useIntersectionObserver(postRef, {
    threshold: 0.1,
    rootMargin: '100px',
    triggerOnce: true,
  });
  const [fetchSecondary, setFetchSecondary] = useState(false);

  useEffect(() => {
    if (!isVisible) return;
    const timer = window.setTimeout(() => setFetchSecondary(true), 160);
    return () => window.clearTimeout(timer);
  }, [isVisible]);

  const menuOpen = Boolean(anchorEl);
  const blockMenuOpen = Boolean(blockMenuAnchorEl);

  // Only fetch counts when post becomes visible
  const {
    count: replyCount,
    users: replyUsers,
    isLoading: isLoadingReplies,
  } = useReplies(post.qortalMetadata.identifier, post.data?.groupId, isVisible);
  const [replyPeekOpen, setReplyPeekOpen] = useState(false);
  const {
    comments: replyComments,
    ready: replyCommentsReady,
    isLoading: isLoadingReplyComments,
  } = useReplyThread(
    post.qortalMetadata.identifier,
    post.data?.groupId,
    replyPeekOpen && (replyCount || 0) > 0
  );

  // Decryption state for private group posts
  const [decryptedContent, setDecryptedContent] = useState<{
    text: string;
    images?: any[];
    videos?: any[];
    gifs?: PostLibraryGif[];
    poll?: PostPollData;
  } | null>(null);
  const [selectedGifIndex, setSelectedGifIndex] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptionFailed, setDecryptionFailed] = useState(false);

  // Fetch parent post if this is a reply
  const { parentPost, isLoadingParent } = useParentPost(post.data?.location);

  // Attempt to decrypt encrypted group posts
  useEffect(() => {
    const attemptDecryption = async () => {
      // Check if this is an encrypted group post
      if (post.data?.encryptedContent && post.data?.groupId) {
        setIsDecrypting(true);
        try {
          const decrypted = await qortalRequest({
            action: 'DECRYPT_QORTAL_GROUP_DATA',
            groupId: post.data.groupId,
            base64: post.data.encryptedContent,
          });

          // Parse the decrypted content
          const jsonString = decodeURIComponent(escape(atob(decrypted)));
          const parsedContent = JSON.parse(jsonString);

          setDecryptedContent(parsedContent);
          setDecryptionFailed(false);
        } catch (error) {
          console.error('Failed to decrypt post content:', error);
          setDecryptionFailed(true);
        } finally {
          setIsDecrypting(false);
        }
      }
    };

    attemptDecryption();
  }, [post.data?.encryptedContent, post.data?.groupId]);

  const MAX_TEXT_LENGTH = 280;
  // Determine if this is a repost
  const isRepost = !!post.data?.repostMetadata;

  // Check ownership: for reposts, check both qortalMetadata.name and reposterName
  const isOwnPost =
    auth?.name === post.qortalMetadata.name ||
    (isRepost && auth?.name === post.reposterName);

  // Get the original post author for reposts
  const originalPostAuthor = isRepost
    ? post.data.repostMetadata?.originalPostName || post.qortalMetadata.name
    : post.qortalMetadata.name;

  // Get reposts for this post (only when visible)
  const {
    count: repostCount,
    users: repostUsers,
    isLoading: isLoadingReposts,
  } = useReposts(
    post.qortalMetadata.identifier,
    originalPostAuthor,
    fetchSecondary
  );

  // Check if the current user has already reposted this original post (only when visible)
  const { hasReposted: hasAlreadyReposted, isLoading: isLoadingRepost } =
    useHasReposted(
      post.qortalMetadata.identifier,
      originalPostAuthor,
      fetchSecondary
    );

  // For reposts, use the original post identifier for likes
  const likeIdentifier = isRepost
    ? post.data.repostMetadata?.originalPostIdentifier ||
      post.qortalMetadata.identifier
    : post.qortalMetadata.identifier;

  // Check if the current user has liked this post (or the original post for reposts) (only when visible)
  const { hasLiked, isLoading: isLoadingLike } = useHasLiked(
    likeIdentifier,
    isVisible
  );

  // Get likes for this post (or the original post for reposts) (only when visible)
  const { count: likeCount, likers, isLoading: isLoadingLikers } = useLikes(
    likeIdentifier,
    isVisible
  );

  // Disable repost button if:
  // 1. No auth.name (not logged in)
  // 2. It's the original author's post (including if you're viewing your own original post)
  // 3. It's your own repost (you're viewing your repost of someone else's post)
  // 4. You've already reposted this original content (viewing someone's post that you've already reposted)
  // 5. It's an encrypted post (can't repost private content)
  const cannotRepost =
    !auth?.name || // Not logged in
    auth?.name === originalPostAuthor || // Original author can't repost their own content
    isOwnPost || // Can't repost your own repost
    hasAlreadyReposted || // Already reposted this original post
    !!post.data?.groupId; // Can't repost encrypted posts

  // Disable like button if user is the original post author (can't like your own post even if it's reposted)
  const cannotLike = !auth?.name || auth?.name === originalPostAuthor;

  // Disable reply button if no auth.name
  const cannotReply = !auth?.name;

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = (event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    setAnchorEl(null);
  };

  const handleBlockMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setBlockMenuAnchorEl(event.currentTarget);
  };

  const handleBlockMenuClose = (event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    setBlockMenuAnchorEl(null);
  };

  const handleBlock = async (event: React.MouseEvent) => {
    event.stopPropagation();
    handleBlockMenuClose();

    if (!auth?.name) return;

    // Prevent blocking own names
    if (userNames.includes(originalPostAuthor)) {
      console.warn('Cannot block your own name');
      return;
    }

    try {
      // Block the original post author
      await addToBlockedList([originalPostAuthor]);
    } catch (error) {
      console.error('Error blocking user:', error);
    }
  };

  // Check if the post author is one of the user's own names
  const isOwnName = userNames.includes(originalPostAuthor);
  const isFollowingAuthor = useIsFollowingFromList(originalPostAuthor);
  const canFollowAuthor = Boolean(
    auth?.name &&
      !isOwnName &&
      !isPublicNode &&
      (isFollowingAuthor ? onUnfollow : onFollow)
  );
  const canBlockAuthor = Boolean(
    auth?.name && !isOwnName && !isPublicNode && hasFetched
  );
  const canHideAuthor = Boolean(originalPostAuthor && !isOwnName);
  const authorIsHidden = isHiddenUser(originalPostAuthor, hiddenUsers);
  const { toggleBookmark, store: bookmarkStore, moveToFolder } =
    useBookmarksList();
  const isBookmarked = useIsBookmarked(
    originalPostAuthor,
    post.qortalMetadata.identifier
  );
  const currentBookmark = bookmarkStore.bookmarks.find(
    (bookmark) =>
      bookmark.id ===
      bookmarkId(originalPostAuthor, post.qortalMetadata.identifier)
  );
  const renderFolderPicker = () =>
    isBookmarked ? (
      <BookmarkFolderPickerButton
        folders={bookmarkStore.folders}
        currentFolderId={currentBookmark?.folderId ?? null}
        onSelect={(folderId) =>
          void moveToFolder(
            bookmarkId(originalPostAuthor, post.qortalMetadata.identifier),
            folderId
          )
        }
      />
    ) : null;
  const canBookmark = Boolean(
    auth?.name && originalPostAuthor && post.qortalMetadata.identifier
  );
  const showOtherUserMenu =
    canFollowAuthor || canBlockAuthor || canBookmark || canHideAuthor;

  const handleFollowToggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleBlockMenuClose();
    if (!originalPostAuthor) return;
    if (isFollowingAuthor) {
      onUnfollow?.(originalPostAuthor);
    } else {
      onFollow?.(originalPostAuthor);
    }
  };

  const handleHideToggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleBlockMenuClose();
    if (!originalPostAuthor || isOwnName) return;
    if (authorIsHidden) {
      setHiddenUsers(removeHiddenUser(hiddenUsers, originalPostAuthor));
      return;
    }
    if (hiddenUsers.length >= MAX_HIDDEN_USERS) {
      showError(`You can hide up to ${MAX_HIDDEN_USERS} users`);
      return;
    }
    setHiddenUsers(addHiddenUsers(hiddenUsers, originalPostAuthor));
  };

  const handleBookmarkToggle = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    handleBlockMenuClose();
    if (!canBookmark || !originalPostAuthor) return;
    const removing = isBookmarked;
    void toggleBookmark(originalPostAuthor, post.qortalMetadata.identifier);
    showSuccess(removing ? 'Removed from Bookmarks' : 'Saved to Bookmarks');
  };

  const handleEdit = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    onEdit?.(post.qortalMetadata.identifier, post);
  };

  const handleDelete = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    const copyPost = structuredClone(post);
    if (
      isRepost &&
      post.reposterName &&
      post.reposterIdentifier &&
      post.reposterService
    ) {
      copyPost.qortalMetadata.name = post.reposterName;
      copyPost.qortalMetadata.identifier = post.reposterIdentifier;
      copyPost.qortalMetadata.service = post.reposterService as Service;
    }

    onDelete?.(copyPost);
  };

  const canPinPost = Boolean(
    onPin &&
      auth?.name &&
      !isPublicNode &&
      originalPostAuthor === auth.name &&
      !post.data?.location &&
      !post.data?.groupId
  );

  const handlePin = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    if (!canPinPost || !originalPostAuthor) return;
    onPin?.(post.qortalMetadata.identifier, originalPostAuthor);
  };

  const handleReplyToClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (shouldIgnorePostNavigation(event, postPointerStartRef.current)) return;
    if (post.data?.location?.identifier) {
      onClick(
        post.data.location.identifier,
        post.data.location.name || post.qortalMetadata.name
      );
    }
  };

  const handleParentPostClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (shouldIgnorePostNavigation(event, postPointerStartRef.current)) return;
    if (parentPost) {
      onClick(
        parentPost.qortalMetadata.identifier,
        parentPost.qortalMetadata.name
      );
    }
  };

  const handlePostPointerDown = (event: React.PointerEvent) => {
    postPointerStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handlePostClick = (event: React.MouseEvent) => {
    if (shouldIgnorePostNavigation(event, postPointerStartRef.current)) return;
    onClick(post.qortalMetadata.identifier, post.qortalMetadata.name);
  };

  const handleUserClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (onUserClick) {
      // For reposts, navigate to original author; otherwise use the post's author
      const targetUser =
        isRepost && originalPostAuthor
          ? originalPostAuthor
          : post.qortalMetadata.name;
      onUserClick(targetUser);
    }
  };

  const handleHashtagClick = useCallback(
    (event: React.MouseEvent, hashtag: string) => {
      event.stopPropagation();
      if (onHashtagClick) {
        // Remove the # from the hashtag before passing to handler
        const cleanHashtag = hashtag.startsWith('#')
          ? hashtag.substring(1)
          : hashtag;
        onHashtagClick(cleanHashtag);
      }
    },
    [onHashtagClick]
  );

  const handleMentionClick = useCallback(
    (event: React.MouseEvent, mention: string) => {
      event.stopPropagation();
      if (onUserClick) {
        // Extract username from mention
        // Handle both formats: @username and @{username with spaces}
        let username = mention;
        if (mention.startsWith('@{') && mention.endsWith('}')) {
          // @{username with spaces} format
          username = mention.slice(2, -1);
        } else if (mention.startsWith('@')) {
          // @username format
          username = mention.substring(1);
        }
        onUserClick(username);
      }
    },
    [onUserClick]
  );

  const handleEncryptedBadgeClick = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setEncryptedBadgeAnchorEl(event.currentTarget);
  };

  const handleEncryptedBadgeClose = (
    event?: {},
    reason?: 'backdropClick' | 'escapeKeyDown'
  ) => {
    setEncryptedBadgeAnchorEl(null);
  };

  const encryptedBadgePopoverOpen = Boolean(encryptedBadgeAnchorEl);

  const handleLinkClick = useCallback(
    async (event: React.MouseEvent, url: string) => {
      event.stopPropagation();
      event.preventDefault();

      try {
        // Copy link to clipboard
        await copyToClipboard(url);
        setCopiedLink(true);

        // Hide the indicator after 2 seconds
        setTimeout(() => {
          setCopiedLink(false);
        }, 2000);
      } catch (err) {
        console.error('Failed to copy link:', err);
      }
    },
    []
  );

  const handleLinkContextMenu = useCallback(
    (event: React.MouseEvent, _url: string) => {
      // Allow right-click for copy functionality
      event.stopPropagation();
    },
    []
  );

  const handleCloseCopiedSnackbar = useCallback(() => {
    setCopiedLink(false);
  }, []);

  const handleQortalLinkClick = useCallback(
    async (event: React.MouseEvent, url: string) => {
      event.stopPropagation();
      event.preventDefault();

      try {
        let copyUrl: string = url;
        copyUrl = copyUrl?.replace(/^(qortal:\/\/)/, '');

        // Handle the new 'use' format
        if (copyUrl && copyUrl?.startsWith('use-')) {
          const parts = copyUrl.split('/');
          parts.shift();
          const action = parts.length > 0 ? parts[0].split('-')[1] : null; // e.g., 'invite' from 'action-invite'
          parts.shift();
          const id = parts.length > 0 ? parts[0].split('-')[1] : null; // e.g., '321' from 'groupid-321'
          if (action === 'join' && id) {
            await qortalRequest({
              action: 'JOIN_GROUP',
              groupId: +id,
            });
            return;
          }
        }

        // Handle regular qortal:// links
        const res = extractQortalComponents(url);
        if (res) {
          await qortalRequest({
            action: 'OPEN_NEW_TAB',
            qortalLink: url,
          });
        }
      } catch (error) {
        console.error('Failed to handle qortal link:', error);
      }
    },
    []
  );

  const handleShowMoreClick = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      setIsExpanded(!isExpanded);
    },
    [isExpanded]
  );

  // Convert base64 images to data URLs with proper MIME type detection
  // Use decrypted images if available, otherwise use original post images
  const imagesToDisplay = decryptedContent?.images || post.data?.images;
  const imageUrls = useMemo(
    () =>
      (imagesToDisplay || []).map((image) => {
        if (!image.src || image.src.length === 0) {
          return '';
        }
        const mimeType = detectImageMimeType(image.src);
        return `data:${mimeType};base64,${image.src}`;
      }),
    [imagesToDisplay]
  );

  const handleImageClick = useCallback(
    (event: React.MouseEvent, imageIndex: number) => {
      event.stopPropagation();
      event.preventDefault();
      setSelectedImageIndex(imageIndex);
    },
    []
  );

  const handleCloseImageViewer = useCallback((event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    setSelectedImageIndex(null);
  }, []);

  // Video click handlers
  const handleVideoClick = useCallback(
    (event: React.MouseEvent, mediaIndex: number) => {
      event.stopPropagation();
      event.preventDefault();
      setSelectedVideoIndex(mediaIndex);
    },
    []
  );

  const handleCloseVideoViewer = useCallback((event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    setSelectedVideoIndex(null);
  }, []);

  // Keyboard navigation for video viewer
  useEffect(() => {
    if (selectedVideoIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleCloseVideoViewer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedVideoIndex, handleCloseVideoViewer]);

  const displayGifs = useMemo(
    () =>
      gifsFromPostSources({
        gifs: decryptedContent?.gifs || post.data?.gifs,
        text: decryptedContent?.text || post.data?.text,
      }),
    [decryptedContent?.gifs, decryptedContent?.text, post.data?.gifs, post.data?.text]
  );

  // Parse text and render with clickable hashtags, mentions, and links
  const renderTextWithHashtags = useMemo(() => {
    // Use decrypted content if available, otherwise use original post text
    const text = decryptedContent?.text || post.data?.text || '';
    const shouldTruncate = text.length > MAX_TEXT_LENGTH && !isExpanded;
    const displayText = shouldTruncate ? text.slice(0, MAX_TEXT_LENGTH) : text;

    // Combined regex to match hashtags, mentions (both formats), HTTP URLs, and qortal:// URLs
    // Only match @ and # when preceded by whitespace or at start of text to avoid matching email addresses
    // Matches: #hashtag, @username, @{username with spaces}, http(s):// URLs, qortal:// URLs
    const combinedRegex =
      /(^|[\s])(@\{[^}]+\}|@[a-zA-Z0-9_\u2800-]+|#\w+)|(https?:\/\/[^\s]+|qortal:\/\/[^\s]+)/g;

    const elements: (string | React.ReactElement | null)[] = [];
    let lastIndex = 0;
    let matchIndex = 0;

    // Use matchAll to iterate through all matches
    const matches = Array.from(displayText.matchAll(combinedRegex));

    matches.forEach((match) => {
      const fullMatch = match[0];
      const prefix = match[1] || ''; // Whitespace or start of string
      const tagWithPrefix = match[2]; // @mention or #hashtag (with prefix requirement)
      const url = match[3]; // URL (no prefix requirement)
      const matchStart = match.index!;

      // Add text before this match
      if (matchStart > lastIndex) {
        const textBefore = displayText.slice(lastIndex, matchStart);
        if (textBefore) {
          elements.push(textBefore);
          matchIndex++;
        }
      }

      // Add the prefix (whitespace) if it exists
      if (prefix) {
        elements.push(prefix);
        matchIndex++;
      }

      // Handle the matched pattern
      if (tagWithPrefix) {
        const tag = tagWithPrefix;
        // Check if it's a hashtag
        if (tag.startsWith('#')) {
          elements.push(
            <Hashtag
              key={matchIndex}
              onClick={(e) => handleHashtagClick(e, tag)}
            >
              {tag}
            </Hashtag>
          );
        }
        // Check if it's a mention (@username or @{username with spaces})
        else if (tag.startsWith('@')) {
          // Display without curly braces for better appearance
          const displayMention =
            tag.startsWith('@{') && tag.endsWith('}')
              ? '@' + tag.slice(2, -1)
              : tag;
          const mentionName = displayMention.startsWith('@')
            ? displayMention.slice(1)
            : displayMention;
          elements.push(
            <Mention
              key={matchIndex}
              onClick={(e) => handleMentionClick(e, tag)}
            >
              <QortalDisplayName name={mentionName} prefix="@" />
            </Mention>
          );
        }
        matchIndex++;
      } else if (url) {
        if (
          shouldHideQuitterCompatLink(url, {
            postName: originalPostAuthor,
            postIdentifier: isRepost
              ? post.data.repostMetadata?.originalPostIdentifier ||
                post.qortalMetadata.identifier
              : post.qortalMetadata.identifier,
            hasPoll: isValidPoll(decryptedContent?.poll || post.data?.poll),
            hasEmbeddedVideo: Boolean(
              (decryptedContent?.videos || post.data?.videos)?.length
            ),
            hasEmbeddedGif: displayGifs.length > 0,
          })
        ) {
          matchIndex++;
        } else if (
          url.startsWith('qortal://') &&
          !url.startsWith('qortal://use-embed/')
        ) {
          elements.push(
            <QortalLinkText
              key={matchIndex}
              onClick={(e) => handleQortalLinkClick(e, url)}
              onContextMenu={(e) => e.stopPropagation()}
            >
              {url}
            </QortalLinkText>
          );
        }
        // Check if it's an HTTP/HTTPS URL
        else if (url.startsWith('http://') || url.startsWith('https://')) {
          elements.push(
            <LinkText
              key={matchIndex}
              onClick={(e) => handleLinkClick(e, url)}
              onContextMenu={(e) => handleLinkContextMenu(e, url)}
            >
              {url}
            </LinkText>
          );
        }
        matchIndex++;
      }

      lastIndex = matchStart + fullMatch.length;
    });

    // Add remaining text after the last match
    if (lastIndex < displayText.length) {
      elements.push(displayText.slice(lastIndex));
    }

    return elements;
  }, [
    post.data?.text,
    post.data?.poll,
    post.data?.videos,
    post.data?.repostMetadata?.originalPostIdentifier,
    decryptedContent?.text,
    decryptedContent?.poll,
    decryptedContent?.videos,
    displayGifs.length,
    originalPostAuthor,
    isRepost,
    handleHashtagClick,
    handleMentionClick,
    handleLinkClick,
    handleLinkContextMenu,
    handleQortalLinkClick,
    isExpanded,
  ]);

  const postBodyText = decryptedContent?.text || post.data?.text || '';
  const needsShowMore = postBodyText.length > MAX_TEXT_LENGTH;
  const hasVisiblePostText = renderTextWithHashtags.some((element) =>
    typeof element === 'string' ? element.trim().length > 0 : Boolean(element)
  );

  // Fetch video metadata for new format videos
  // Use decrypted videos if available, otherwise use original post videos
  const videosToFetch = decryptedContent?.videos || post.data?.videos;
  const { videosWithMetadata, isLoading: isLoadingVideos } = useVideoMetadata(
    videosToFetch,
    post.data?.groupId
  );

  // Add skeleton placeholders for loading videos
  // For encrypted posts, check videosToFetch (which includes decryptedContent.videos)
  // For non-encrypted posts, check post.data.videos
  const videoSkeletons =
    isLoadingVideos && videosToFetch && videosToFetch.length > 0
      ? videosToFetch.map((_, index) => ({
          type: 'video-skeleton' as const,
          index,
        }))
      : [];

  const allMedia = [
    ...imageUrls.map((url) => ({
      type: 'image' as const,
      url,
    })),
    // Show skeletons while loading, otherwise show videos with metadata
    ...(isLoadingVideos
      ? videoSkeletons
      : videosWithMetadata.map((video) => ({
          type: 'video' as const,
          url: video.videoUrl,
          metadata: video.metadata,
          key: video.key,
          iv: video.iv,
          mimeType: video.mimeType,
        }))),
  ];

  return (
    <PostContainer
      ref={postRef}
      onPointerDown={handlePostPointerDown}
      onClick={handlePostClick}
    >
      <DesktopAvatar>
        <StyledAvatar
          src={`/arbitrary/THUMBNAIL/${isRepost && originalPostAuthor ? originalPostAuthor : post.qortalMetadata.name}/qortal_avatar?async=true`}
          alt={`${isRepost && originalPostAuthor ? originalPostAuthor : post.qortalMetadata.name} avatar`}
          onClick={handleUserClick}
          sx={{ cursor: onUserClick ? 'pointer' : 'default' }}
        >
          {isRepost && originalPostAuthor
            ? originalPostAuthor[0]
            : post.qortalMetadata.name[0]}
        </StyledAvatar>
      </DesktopAvatar>
      <PostContent>
        {/* Mobile Header - Avatar inline with username */}
        <MobilePostHeader>
          <StyledAvatar
            src={`/arbitrary/THUMBNAIL/${isRepost && originalPostAuthor ? originalPostAuthor : post.qortalMetadata.name}/qortal_avatar?async=true`}
            alt={`${isRepost && originalPostAuthor ? originalPostAuthor : post.qortalMetadata.name} avatar`}
            onClick={handleUserClick}
            sx={{ cursor: onUserClick ? 'pointer' : 'default' }}
          >
            {isRepost && originalPostAuthor
              ? originalPostAuthor[0]
              : post.qortalMetadata.name[0]}
          </StyledAvatar>
          <MobileHeaderContent>
            <Typography
              variant="body1"
              fontWeight={700}
              onClick={handleUserClick}
              sx={{
                cursor: onUserClick ? 'pointer' : 'default',
                '&:hover': onUserClick ? { textDecoration: 'underline' } : {},
                wordBreak: 'break-word',
                overflowWrap: 'break-word',
                minWidth: 0,
              }}
            >
              <QortalDisplayName
                name={
                  isRepost && originalPostAuthor
                    ? originalPostAuthor
                    : post.qortalMetadata.name
                }
              />
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  fontSize: '14px',
                }}
              >
                {formatTimestamp(post.qortalMetadata.created)}
              </Typography>
              {post.data?.groupId &&
                (memberGroups && memberGroups.get(post.data.groupId) ? (
                  <Tooltip
                    title={`Subscription: ${memberGroups.get(post.data.groupId)}`}
                    arrow
                    placement="top"
                  >
                    <EncryptedIndicator
                      sx={{ cursor: 'pointer' }}
                      onClick={handleEncryptedBadgeClick}
                    >
                      <LockIcon />
                      <span className="encrypted-text">Encrypted</span>
                      <InfoOutlinedIcon
                        className="info-icon"
                        sx={{
                          fontSize: '14px',
                        }}
                      />
                    </EncryptedIndicator>
                  </Tooltip>
                ) : (
                  <EncryptedIndicator
                    onClick={handleEncryptedBadgeClick}
                    sx={{ cursor: 'pointer' }}
                  >
                    <LockIcon />
                    <span className="encrypted-text">Encrypted</span>
                  </EncryptedIndicator>
                ))}
            </Box>
          </MobileHeaderContent>
          {(isBookmarked || isOwnPost || showOtherUserMenu) && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                marginLeft: 'auto',
                flexShrink: 0,
              }}
            >
              {renderFolderPicker()}
              {isOwnPost ? (
                <IconButton
                  size="small"
                  onClick={handleMenuClick}
                  aria-label="Post actions"
                  aria-controls={menuOpen ? 'post-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={menuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </IconButton>
              ) : showOtherUserMenu ? (
                <IconButton
                  size="small"
                  onClick={handleBlockMenuClick}
                  aria-label="More options"
                  aria-controls={blockMenuOpen ? 'block-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={blockMenuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </IconButton>
              ) : null}
            </Box>
          )}
        </MobilePostHeader>
        {isRepost && (
          <RepostedByIndicator>
            <RepeatIcon />
            <Typography variant="caption" sx={{ fontWeight: 500 }}>
              <QortalDisplayName
                name={post.reposterName || post.qortalMetadata.name}
              />{' '}
              reposted
            </Typography>
          </RepostedByIndicator>
        )}
        {isPinned && (
          <PinnedIndicator>
            <PushPinIcon />
            <Typography variant="caption">Pinned</Typography>
          </PinnedIndicator>
        )}
        {!isReplyInThread && post.data?.location && (
          <ReplyingToIndicator onClick={handleReplyToClick}>
            <Typography variant="caption" sx={{ fontWeight: 500 }}>
              Replying to{' '}
              <QortalDisplayName name={post.data.location.name} prefix="@" />
            </Typography>
          </ReplyingToIndicator>
        )}
        {!isReplyInThread && post.data?.location && isLoadingParent && (
          <ParentPostSkeleton>
            <Skeleton
              variant="circular"
              width={40}
              height={40}
              sx={{ flexShrink: 0 }}
            />
            <ParentPostContent>
              <Skeleton variant="text" width="40%" height={20} />
              <Skeleton variant="text" width="90%" />
              <Skeleton variant="text" width="75%" />
            </ParentPostContent>
          </ParentPostSkeleton>
        )}
        {!isReplyInThread && post.data?.location && parentPost && (
          <ParentPostContainer onClick={handleParentPostClick}>
            <StyledAvatar
              src={`/arbitrary/THUMBNAIL/${parentPost.qortalMetadata.name}/qortal_avatar?async=true`}
              alt={`${parentPost.qortalMetadata.name} avatar`}
              sx={{
                width: 40,
                height: 40,
                flexShrink: 0,
                cursor: 'pointer',
              }}
            >
              {parentPost.qortalMetadata.name[0]}
            </StyledAvatar>
            <ParentPostContent>
              <ParentPostHeader>
                <Typography
                  variant="body2"
                  fontWeight={600}
                  sx={{ color: 'text.primary' }}
                >
                  <QortalDisplayName name={parentPost.qortalMetadata.name} />
                </Typography>
                <Typography variant="caption">
                  · {formatTimestamp(parentPost.qortalMetadata.created)}
                </Typography>
              </ParentPostHeader>
              {parentPost.data?.text && (
                <ParentPostText>
                  {parentPost.data.text.replace(/@\{([^}]+)\}/g, '@$1')}
                </ParentPostText>
              )}
              {parentPost.data?.images && parentPost.data.images.length > 0 && (
                <Typography
                  variant="caption"
                  sx={{
                    color: 'text.secondary',
                    fontStyle: 'italic',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                  }}
                >
                  📷 {parentPost.data.images.length}{' '}
                  {parentPost.data.images.length === 1 ? 'image' : 'images'}
                </Typography>
              )}
              {parentPost.data?.videos && parentPost.data.videos.length > 0 && (
                <Typography
                  variant="caption"
                  sx={{
                    color: 'text.secondary',
                    fontStyle: 'italic',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                  }}
                >
                  🎥 {parentPost.data.videos.length}{' '}
                  {parentPost.data.videos.length === 1 ? 'video' : 'videos'}
                </Typography>
              )}
            </ParentPostContent>
          </ParentPostContainer>
        )}
        <PostHeader>
          <UserInfo>
            <Typography
              variant="body1"
              fontWeight={700}
              onClick={handleUserClick}
              sx={{
                cursor: onUserClick ? 'pointer' : 'default',
                '&:hover': onUserClick ? { textDecoration: 'underline' } : {},
                wordBreak: 'break-word',
                overflowWrap: 'break-word',
                minWidth: 0,
              }}
            >
              <QortalDisplayName
                name={
                  isRepost && originalPostAuthor
                    ? originalPostAuthor
                    : post.qortalMetadata.name
                }
              />
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              · {formatTimestamp(post.qortalMetadata.created)}
            </Typography>
          </UserInfo>
          {post.data?.groupId &&
            (memberGroups && memberGroups.get(post.data.groupId) ? (
              <Tooltip
                title={`Subscription: ${memberGroups.get(post.data.groupId)}`}
                arrow
                placement="top"
              >
                <EncryptedIndicator
                  sx={{ cursor: 'pointer' }}
                  onClick={handleEncryptedBadgeClick}
                >
                  <LockIcon />
                  <span className="encrypted-text">Encrypted</span>
                  <InfoOutlinedIcon
                    className="info-icon"
                    sx={{
                      fontSize: '14px',
                    }}
                  />
                </EncryptedIndicator>
              </Tooltip>
            ) : (
              <EncryptedIndicator
                onClick={handleEncryptedBadgeClick}
                sx={{ cursor: 'pointer' }}
              >
                <LockIcon />
                <span className="encrypted-text">Encrypted</span>
              </EncryptedIndicator>
            ))}
          {isOwnPost ? (
            <>
              {renderFolderPicker()}
              <IconButton
                size="small"
                onClick={handleMenuClick}
                aria-label="Post actions"
                aria-controls={menuOpen ? 'post-menu' : undefined}
                aria-haspopup="true"
                aria-expanded={menuOpen ? 'true' : undefined}
              >
                <MoreHorizIcon fontSize="small" />
              </IconButton>
              <Menu
                id="post-menu"
                anchorEl={anchorEl}
                open={menuOpen}
                onClose={() => handleMenuClose()}
                onClick={(e) => e.stopPropagation()}
                transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
              >
                {canBookmark ? (
                  <MenuItem onClick={handleBookmarkToggle}>
                    <ListItemIcon>
                      {isBookmarked ? (
                        <BookmarkIcon fontSize="small" />
                      ) : (
                        <BookmarkBorderIcon fontSize="small" />
                      )}
                    </ListItemIcon>
                    <ListItemText>
                      {isBookmarked
                        ? 'Remove from Bookmarks'
                        : 'Add to Bookmarks'}
                    </ListItemText>
                  </MenuItem>
                ) : null}
                {canPinPost ? (
                  <MenuItem onClick={handlePin}>
                    <ListItemIcon>
                      <PushPinIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>
                      {isPinned ? 'Unpin from profile' : 'Pin to profile'}
                    </ListItemText>
                  </MenuItem>
                ) : null}
                {!isRepost && (
                  <MenuItem onClick={handleEdit}>
                    <ListItemIcon>
                      <EditIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>Edit</ListItemText>
                  </MenuItem>
                )}
                <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
                  <ListItemIcon>
                    <DeleteIcon fontSize="small" color="error" />
                  </ListItemIcon>
                  <ListItemText>Delete</ListItemText>
                </MenuItem>
              </Menu>
            </>
          ) : (
            showOtherUserMenu && (
              <>
                {renderFolderPicker()}
                <IconButton
                  size="small"
                  onClick={handleBlockMenuClick}
                  aria-label="More options"
                  aria-controls={blockMenuOpen ? 'block-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={blockMenuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </IconButton>
                <Menu
                  id="block-menu"
                  anchorEl={blockMenuAnchorEl}
                  open={blockMenuOpen}
                  onClose={() => handleBlockMenuClose()}
                  onClick={(e) => e.stopPropagation()}
                  transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                  anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                >
                  {canBookmark ? (
                    <MenuItem onClick={handleBookmarkToggle}>
                      <ListItemIcon>
                        {isBookmarked ? (
                          <BookmarkIcon fontSize="small" />
                        ) : (
                          <BookmarkBorderIcon fontSize="small" />
                        )}
                      </ListItemIcon>
                      <ListItemText>
                        {isBookmarked
                          ? 'Remove from Bookmarks'
                          : 'Add to Bookmarks'}
                      </ListItemText>
                    </MenuItem>
                  ) : null}
                  {canFollowAuthor ? (
                    <MenuItem onClick={handleFollowToggle}>
                      <ListItemIcon>
                        {isFollowingAuthor ? (
                          <PersonRemoveIcon fontSize="small" />
                        ) : (
                          <PersonAddIcon fontSize="small" />
                        )}
                      </ListItemIcon>
                      <ListItemText>
                        {isFollowingAuthor ? 'Unfollow' : 'Follow'} @
                        {originalPostAuthor}
                      </ListItemText>
                    </MenuItem>
                  ) : null}
                  {canHideAuthor ? (
                    <MenuItem onClick={handleHideToggle}>
                      <ListItemIcon>
                        {authorIsHidden ? (
                          <VisibilityIcon fontSize="small" />
                        ) : (
                          <VisibilityOffIcon fontSize="small" />
                        )}
                      </ListItemIcon>
                      <ListItemText>
                        {authorIsHidden ? 'Unhide' : 'Hide'} @
                        {originalPostAuthor}
                      </ListItemText>
                    </MenuItem>
                  ) : null}
                  {canBlockAuthor ? (
                    <MenuItem onClick={handleBlock} sx={{ color: 'error.main' }}>
                      <ListItemIcon>
                        <BlockIcon fontSize="small" color="error" />
                      </ListItemIcon>
                      <ListItemText>Block @{originalPostAuthor}</ListItemText>
                    </MenuItem>
                  ) : null}
                </Menu>
              </>
            )
          )}
        </PostHeader>

        {/* Show encrypted content placeholder if decryption failed */}
        {post.data?.encryptedContent && decryptionFailed && (
          <EncryptedContentContainer>
            <EncryptedIconWrapper>
              <LockIcon sx={{ fontSize: 40 }} />
            </EncryptedIconWrapper>
            <Typography
              variant="h6"
              sx={{ fontWeight: 600, textAlign: 'center' }}
            >
              This post is encrypted
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ textAlign: 'center', maxWidth: '400px' }}
            >
              You don't have access to view this private group post. Join the
              group to see the content. If you are part of the group, wait until
              the admins re-encrypt the keys.
            </Typography>
            {post.data.resourcesTypes &&
              post.data.resourcesTypes.length > 0 && (
                <Box
                  sx={{
                    display: 'flex',
                    gap: 1,
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                  }}
                >
                  {post.data.resourcesTypes.map((type, index) => (
                    <ResourceTypeChip key={index}>
                      {type === 'image' ? (
                        <>
                          <ImageIcon sx={{ fontSize: 16 }} />
                          <span>Image</span>
                        </>
                      ) : type === 'video' ? (
                        <>
                          <VideoLibraryIcon sx={{ fontSize: 16 }} />
                          <span>Video</span>
                        </>
                      ) : type === 'gif' ? (
                        <>
                          <GifBoxOutlinedIcon sx={{ fontSize: 16 }} />
                          <span>GIF</span>
                        </>
                      ) : (
                        <span>{type}</span>
                      )}
                    </ResourceTypeChip>
                  ))}
                </Box>
              )}
          </EncryptedContentContainer>
        )}

        {/* Show loading state while decrypting */}
        {post.data?.encryptedContent && isDecrypting && (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <CircularProgress size={24} />
          </Box>
        )}

        {/* Show decrypted or public content */}
        {(!post.data?.encryptedContent ||
          (decryptedContent && !decryptionFailed)) && (
          <>
            {(hasVisiblePostText || needsShowMore) && (
              <Typography
                variant="body1"
                sx={{ mb: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
              >
                {renderTextWithHashtags}
                {needsShowMore && (
                  <>
                    {!isExpanded && '... '}
                    <ShowMoreButton onClick={handleShowMoreClick}>
                      {isExpanded ? 'Show less' : 'Show more'}
                    </ShowMoreButton>
                  </>
                )}
              </Typography>
            )}

            <GroupInviteEmbeds source={postBodyText} />
            <SubwireArticleEmbeds source={postBodyText} />
            <QortalAppEmbeds source={postBodyText} />
            <QuotedPostEmbeds
              source={postBodyText}
              excludeName={originalPostAuthor}
              excludeIdentifier={
                isRepost
                  ? post.data.repostMetadata?.originalPostIdentifier ||
                    post.qortalMetadata.identifier
                  : post.qortalMetadata.identifier
              }
              onOpen={onClick}
            />
            <PostGifEmbeds
              gifs={displayGifs}
              onOpen={(index) => setSelectedGifIndex(index)}
            />

                {isValidPoll(decryptedContent?.poll || post.data?.poll) && (
              <PostPoll
                postId={
                  isRepost
                    ? post.data.repostMetadata?.originalPostIdentifier ||
                      post.qortalMetadata.identifier
                    : post.qortalMetadata.identifier
                }
                poll={decryptedContent?.poll || post.data.poll!}
                isAuthor={auth?.name === originalPostAuthor}
                shouldFetch={isVisible}
                onUserClick={onUserClick}
              />
            )}

            {allMedia.length > 0 && (
              <MediaContainer onClick={(e) => e.stopPropagation()}>
                <MediaGrid count={allMedia.length}>
                  {allMedia.map((media, index) =>
                    media.type === 'image' ? (
                      <LazyImage
                        key={index}
                        src={media.url}
                        alt={`Media ${index + 1}`}
                        onClick={(e) => handleImageClick(e, index)}
                      />
                    ) : media.type === 'video-skeleton' ? (
                      <VideoSkeletonContainer key={`skeleton-${index}`}>
                        <VideoSkeletonContent>
                          <Skeleton
                            variant="rectangular"
                            width="100%"
                            height="100%"
                            animation="wave"
                            sx={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              right: 0,
                              bottom: 0,
                              bgcolor: 'rgba(255, 255, 255, 0.1)',
                            }}
                          />
                          <PlayCircleIcon
                            sx={{
                              fontSize: 64,
                              color: 'rgba(255, 255, 255, 0.3)',
                              position: 'relative',
                              zIndex: 1,
                            }}
                          />
                        </VideoSkeletonContent>
                      </VideoSkeletonContainer>
                    ) : (
                      <VideoContainer key={index}>
                        <LazyImage
                          src={
                            media.metadata?.videoImage ||
                            '/default-video-thumb.png'
                          }
                          alt={media.metadata?.title || `Video ${index + 1}`}
                          onClick={(e) => handleVideoClick(e, index)}
                        />
                        <VideoPlayIconOverlay>
                          <PlayCircleIcon
                            sx={{
                              fontSize: 64,
                              color: 'rgba(255, 255, 255, 0.9)',
                            }}
                          />
                        </VideoPlayIconOverlay>
                        {media.metadata && (
                          <VideoMetadataOverlay>
                            <VideoTitle>{media.metadata.title}</VideoTitle>
                          </VideoMetadataOverlay>
                        )}
                      </VideoContainer>
                    )
                  )}
                </MediaGrid>
              </MediaContainer>
            )}
          </>
        )}

        {/* Only show actions if decryption didn't fail */}
        {!(post.data?.encryptedContent && decryptionFailed) && (
          <PostActions
            data-post-actions
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
          >
            <ActionGroup>
              <ReactionUsers
                kind="reply"
                count={replyCount || 0}
                users={replyUsers}
                isLoading={isLoadingReplies}
                comments={replyCommentsReady ? replyComments : null}
                commentsLoading={isLoadingReplyComments}
                onOpenChange={setReplyPeekOpen}
                onQuickReply={() => {
                  if (!cannotReply) {
                    onReply(
                      post.qortalMetadata.identifier,
                      post.qortalMetadata.name,
                      post.data?.groupId
                    );
                  }
                }}
                onCommentReply={(comment) => {
                  if (!cannotReply) {
                    onReply(
                      comment.identifier,
                      comment.userName,
                      post.data?.groupId
                    );
                  }
                }}
                quickReplyDisabled={cannotReply}
                onUserClick={onUserClick}
              >
                <ActionButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!cannotReply) {
                      onReply(
                        post.qortalMetadata.identifier,
                        post.qortalMetadata.name,
                        post.data?.groupId // Pass groupId if this is an encrypted post
                      );
                    }
                  }}
                  sx={cannotReply ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                  disabled={cannotReply}
                >
                  <ChatBubbleOutlineIcon fontSize="small" />
                </ActionButton>
              </ReactionUsers>
            </ActionGroup>

            {/* Hide repost button entirely for encrypted posts */}
            {!post.data?.groupId && (
              <ActionGroup>
                <ReactionUsers
                  kind="repost"
                  count={repostCount}
                  users={repostUsers}
                  isLoading={isLoadingReposts}
                  accent={hasAlreadyReposted}
                  onUserClick={onUserClick}
                >
                  <ActionButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      // Prevent reposting own content or already retweeted content
                      if (!cannotRepost && !isLoadingRepost) {
                        onRetweet(post.qortalMetadata.identifier, post);
                      }
                    }}
                    sx={
                      hasAlreadyReposted
                        ? { color: 'success.main' }
                        : cannotRepost || isLoadingRepost
                          ? { opacity: 0.5, cursor: 'not-allowed' }
                          : {}
                    }
                    disabled={cannotRepost || isLoadingRepost}
                  >
                    {isLoadingRepost ? (
                      <CircularProgress size={20} sx={{ color: 'inherit' }} />
                    ) : (
                      <RepeatIcon fontSize="small" />
                    )}
                  </ActionButton>
                </ReactionUsers>
              </ActionGroup>
            )}

            <ActionGroup>
              <LikedBy
                count={likeCount}
                likers={likers}
                isLoading={isLoadingLikers}
                accent={hasLiked}
                onUserClick={onUserClick}
              >
                <ActionButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    // For reposts, like the original post instead
                    if (!cannotLike && !isLoadingLike) {
                      onLike(likeIdentifier, hasLiked);
                    }
                  }}
                  sx={
                    hasLiked
                      ? { color: 'error.main' }
                      : cannotLike || isLoadingLike
                        ? { opacity: 0.5, cursor: 'not-allowed' }
                        : {}
                  }
                  disabled={cannotLike || isLoadingLike}
                >
                  {isLoadingLike ? (
                    <CircularProgress size={20} sx={{ color: 'inherit' }} />
                  ) : hasLiked ? (
                    <FavoriteIcon fontSize="small" />
                  ) : (
                    <FavoriteBorderIcon fontSize="small" />
                  )}
                </ActionButton>
              </LikedBy>
            </ActionGroup>

            <ActionGroup>
              <ActionButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  onShare(
                    post.qortalMetadata.identifier,
                    post.qortalMetadata.name
                  );
                }}
              >
                <ShareIcon fontSize="small" />
              </ActionButton>
            </ActionGroup>
          </PostActions>
        )}
      </PostContent>

      <ImageViewer
        open={selectedImageIndex !== null}
        images={imageUrls}
        index={selectedImageIndex ?? 0}
        onClose={() => handleCloseImageViewer()}
        onIndexChange={setSelectedImageIndex}
      />

      <ImageViewer
        open={selectedGifIndex !== null}
        images={displayGifs.map((gif) => libraryGifResourceUrl(gif))}
        index={selectedGifIndex ?? 0}
        onClose={() => setSelectedGifIndex(null)}
        onIndexChange={setSelectedGifIndex}
      />

      {/* Video Viewer Dialog */}
      <ImageViewerDialog
        open={selectedVideoIndex !== null}
        onClose={() => handleCloseVideoViewer()}
        maxWidth={false}
        onClick={(e) => e.stopPropagation()}
      >
        <ImageViewerContent onClick={(e) => e.stopPropagation()}>
          <CloseButton onClick={(e) => handleCloseVideoViewer(e)}>
            <CloseIcon />
          </CloseButton>

          {selectedVideoIndex !== null &&
            allMedia[selectedVideoIndex] &&
            allMedia[selectedVideoIndex].type === 'video' &&
            (() => {
              const selectedVideo = allMedia[selectedVideoIndex];
              if (selectedVideo.type !== 'video') return null;

              return (
                <div
                  style={{
                    maxWidth: '1200px',
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    padding: '20px',
                  }}
                >
                  {/* Video Player */}
                  {selectedVideo.metadata?.videoReference && (
                    <div style={{ width: '100%', height: '70vh' }}>
                      <VideoPlayer
                        poster={selectedVideo.metadata.videoImage}
                        videoRef={videoRef}
                        qortalVideoResource={{
                          name: selectedVideo.metadata.videoReference.name,
                          service: selectedVideo.metadata.videoReference
                            .service as Service,
                          identifier:
                            selectedVideo.metadata.videoReference.identifier,
                        }}
                        autoPlay={true}
                        filename={selectedVideo.metadata.filename}
                        styling={{
                          progressSlider: {
                            thumbColor: 'white',
                            railColor: '',
                            trackColor: '#4285f4',
                          },
                        }}
                        {...(selectedVideo.key &&
                          selectedVideo.iv && {
                            encryption: {
                              encryptionType: 'streamed-v1',
                              iv: selectedVideo.iv,
                              key: selectedVideo.key,
                              mimeType: selectedVideo.mimeType || 'video/mp4',
                            },
                          })}
                      />
                    </div>
                  )}

                  {/* Video metadata */}
                  {selectedVideo.metadata && (
                    <div
                      style={{
                        marginTop: '20px',
                        color: 'white',
                        width: '100%',
                      }}
                    >
                      <Typography variant="h5" sx={{ fontWeight: 600, mb: 1 }}>
                        {selectedVideo.metadata.title}
                      </Typography>
                    </div>
                  )}
                </div>
              );
            })()}
        </ImageViewerContent>
      </ImageViewerDialog>

      {/* Copied Link Notification */}
      <Snackbar
        open={copiedLink}
        autoHideDuration={2000}
        onClose={handleCloseCopiedSnackbar}
        message="Link copied to clipboard!"
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{
          '& .MuiSnackbarContent-root': {
            backgroundColor: (theme) => theme.palette.success.main,
            fontWeight: 500,
          },
        }}
      />

      {/* Encrypted Badge Popover */}
      <Popover
        open={encryptedBadgePopoverOpen}
        anchorEl={encryptedBadgeAnchorEl}
        onClose={handleEncryptedBadgeClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        slotProps={{
          backdrop: {
            onMouseDown: (event: React.MouseEvent) => {
              event.stopPropagation();
            },
            onClick: (event: React.MouseEvent) => {
              event.stopPropagation();
            },
          },
        }}
        sx={{
          '& .MuiPopover-paper': {
            borderRadius: 2,
            mt: 1,
            px: 2,
            py: 1.5,
            boxShadow: (theme) =>
              theme.palette.mode === 'dark'
                ? '0 4px 20px rgba(0, 0, 0, 0.5)'
                : '0 4px 20px rgba(0, 0, 0, 0.15)',
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <LockIcon sx={{ fontSize: '16px', color: 'warning.main' }} />
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {memberGroups &&
            post.data?.groupId &&
            memberGroups.get(post.data.groupId)
              ? `Subscription: ${memberGroups.get(post.data.groupId)}`
              : 'Encrypted Post'}
          </Typography>
        </Box>
      </Popover>
    </PostContainer>
  );
}
