import {
  Avatar,
  IconButton,
  Typography,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Skeleton,
  CircularProgress,
  Box,
  Tooltip,
  Popover,
} from '@mui/material';
import { styled } from '@mui/system';
import { alpha } from '@mui/material/styles';
import { HOVER_MEDIA } from '../styles/pressable';
import { LikeHeart } from './LikeHeart';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import RepeatIcon from '@mui/icons-material/Repeat';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import ShareIcon from '@mui/icons-material/Share';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PushPinIcon from '@mui/icons-material/PushPin';
import BlockIcon from '@mui/icons-material/Block';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VisibilityIcon from '@mui/icons-material/Visibility';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import LockIcon from '@mui/icons-material/Lock';
import ImageIcon from '@mui/icons-material/Image';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import AudioFileIcon from '@mui/icons-material/AudioFile';
import {
  formatTimestamp,
  QortalMetadata,
  useGlobal,
  Service,
  useBlockedNames as useBlockedNamesQapp,
  showSuccess,
  showError,
} from 'qapp-core';
import { Post as PostType } from '../utils/postQdn';
import { EditHistoryButton } from './EditHistoryButton';
import { usePostImageUrls } from '../hooks/usePostImageUrls';
import { rememberLoadedAvatar, useAvatarSrc } from '../utils/loadedAvatar';
import { confirmAvatarMissing } from '../utils/missingAvatars';
import { copyToClipboard } from '../utils/clipboard';
import { changeBlock } from '../utils/blockActions';
import {
  claimCopiedWebLink,
  releaseCopiedWebLink,
  showCopiedWebLink,
} from '../utils/copiedLinkNotice';

// Declare qortalRequest as a global function (provided by Qortal runtime)

import {
  useState,
  useMemo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  Fragment,
  Suspense,
  type ReactNode,
} from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  applyOptimisticEdit,
  optimisticEditKeyFor,
  optimisticEditsAtom,
  saveOptimisticEdit,
} from '../utils/optimisticEdit';
import { StandardReplyEditor } from './tqc1/StandardReplyEditor';
import {
  canDeleteStandardReply,
  deleteStandardReply,
} from '../utils/editStandardReply';
import {
  rememberRemoved,
  removedResourcesAtom,
} from '../state/global/removedContent';
import { hubErrorText, isHubDecline } from '../utils/hubDecline';
import { ConfirmDialog } from './ConfirmDialog';
import { likeBurstAtom } from '../state/global/likes';
import { useAtomEntries, useAtomEntry } from '../hooks/useAtomEntry';
import { useSuperLikes, useSuperLikeShine } from '../hooks/useSuperLikes';
import { SuperLikeButton } from './superlikes/SuperLikeButton';
import { SuperLikers } from './superlikes/SuperLikers';
import { SuperLikeDialog } from './pageParts';
import { superLikedCardRules } from './superlikes/superLikeStyle';
import { SuperLikeReplyBadge } from './superlikes/SuperLikeReplyBadge';
import { TipBadge } from './tqc1/TipBadge';
import { useCommentTip } from '../hooks/useCommentTip';
import {
  groupSuperLikers,
  readSuperLikeReplyTag,
  superLikeMarkFor,
  superLikeMarks,
} from '../utils/superLikes';
import {
  SuperLikeWhoDialog,
  type SuperLikeWho,
} from './superlikes/SuperLikeWhoDialog';
import { QTubeSuperLikeDialog } from './QTubeSuperLikeDialog';
import { WrittenInLabel } from './WrittenInLabel';
import { PostThreadContext } from '../hooks/usePostThread';
import { useLinkConversation } from '../hooks/useLinkConversation';
import { useQTubeVideoReactions } from '../hooks/useQTubeVideoReactions';
import {
  carriedQTubeVideo,
  postConversation,
} from '../utils/postConversation';
import {
  mergedLikeCount,
  mergeLikers,
  qtubeSuperLikeRecords,
  QTUBE_SUPERLIKE_EMOJI,
  readBroughtSuperLike,
  writtenInApp,
  writtenInAppLink,
} from '../utils/carriedReactions';
import { repostBusyAtom } from '../state/global/reposts';
import { useUnrepost } from '../hooks/useUnrepost';
import { useDidTurnOff } from './Vanish';
import { hexToRgba, inlineReplyThreadEnabled } from '../hooks/replyThread';
import { useReplyCountSnapshot } from '../hooks/replyCountStore';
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
import { useNearInFeedWindow } from '../hooks/useFeedWindowNear';
import { LazyImage } from './LazyImage';
import { MediaContainer, MediaGrid, mediaCellMinHeight } from './PostMediaGrid';
import { userNamesAtom } from '../state/global/userNames';
import { useOwnNames } from '../hooks/useOwnNames';
import { isPublicNodeAtom } from '../state/global/system';
import {
  memberGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../state/global/profile';
import { findGroupSubscription } from '../utils/profileSubscriptions';
import { useNavigateIfRouted } from './chain/cardHelpers';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { useIsFollowingFromList } from '../hooks/useFollows';
import { useRevRing } from '../hooks/useRevRing';
import { revOriginOf, revViewerAtom } from '../state/global/revs';
import { useRevLike } from '../hooks/useRevLike';
import { useRevReplies, useWaitingRevReplies } from '../hooks/useRevReplies';
import { WithRevRing } from './WithRevRing';
import { usePostBookmark } from '../hooks/useBookmarks';
import { BookmarkFolderPickerButton } from './BookmarkFolderPicker';
import { CardEmbed, cardEmbedUrls } from './CardEmbeds';
import { arrangePostBlocks, type PostBlock } from '../utils/postBlocks';
import { QuotedPostEmbeds } from './QuotedPostEmbed';
import { PostGifEmbeds } from './PostGifEmbeds';
import { PostAttachments } from './PostAttachments';
import { QuotedPostMedia } from './QuotedPostMedia';
import { AttachmentVideo } from './AttachmentVideo';
import { InlinePostVideo } from './InlinePostVideo';
import { QTubeTitleCard } from './qtube/QTubeTitleCard';
import {
  subscreenCardForVideo,
  subscreenVideoLinks,
} from '../utils/subscreenLinks';
import {
  readQTubeStartTime,
  subscreenTitleLink,
} from '../utils/qtubeShareLinks';
import { findQTubeVideoLink } from '../utils/qtubeLinks';
import { QTubeVideoCard } from './QTubeVideoCard';
import { backgroundVideoPostContext } from '../utils/backgroundVideos';
import { POST_AVATAR_GUTTER } from '../utils/videoFrame';
import { PostPoll } from './PostPoll';
import { PollChoiceMark, usePollChoiceLabel } from './PollChoiceMark';
import {
  gifsFromPostSources,
  libraryGifResourceUrl,
  type PostLibraryGif,
} from '../utils/libraryGifs';
import { findQdnImageEmbeds } from '../utils/qdnImageEmbeds';
import {
  isRevPostPhoto,
  isRevPostRev,
  loneRevOf,
  readRevPostItems,
} from '../utils/revPost';
import { parseRevShareLink } from '../utils/revShareLinks';
import {
  isBroughtReply,
  isTqc1Reply,
  rememberConversationRoot,
} from '../utils/tqc1Replies';
import { RevPostBlock, RevPostRibbon, revPostRows } from './revs/RevPostBlock';
import { useRevRepliesHover } from './revs/RevRepliesHover';
import { isValidPoll, type PostPoll as PostPollData } from '../utils/polls';
import {
  cardEmbedTextParts,
  findTorqPostLinks,
  textAroundCards,
  parseTorqPostLink,
  shouldHideQuitterCompatLink,
  visiblePostText,
  visibleRichPostText,
} from '../utils/quitterCompat';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { onChainFontSize, postStoredOnChain } from '../utils/onChainText';
import {
  attachmentKey,
  attachmentKind,
  attachmentsFromPostSources,
  isVideoAttachment,
  type PostAttachment,
} from '../utils/qdnAttachments';
import { fetchGroupInfo } from '../utils/groupMetadata';
import { GroupAvatarImage } from './GroupAvatar';
import {
  groupKeyPendingMessage,
  groupMembersOnlyMessage,
  subscriberOnlyMessage,
} from '../utils/subscriberPostMessage';
import {
  clickLinkInLineGap,
  linkInLineGap,
  shouldIgnorePostNavigation,
  shouldRecoverCancelledPostPress,
  suppressPostNavigation,
} from '../utils/textSelection';
import {
  readReplyLocation,
  rememberAncestryNode,
} from '../utils/replyAncestry';
import { rememberFeedScroll } from '../utils/pageScroll';
import { isPostExpanded, rememberPostExpanded } from '../utils/expandedPosts';
import { ImageViewer } from './ImageViewer';
import { PostPhotoPeek, type PostPhotoPeekState } from './PostPhotoPeek';
import { hiddenUsersAtom } from '../state/global/settings';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { RichPostText } from './RichPostText';
import { InlineAppChip, InlineMention } from './InlineMentions';
import { appLinksAsNames, inlineAppLink } from '../utils/appMentions';
import {
  hasRichFormatting,
  richTextHolds,
  splitRichCardGaps,
} from '../utils/postRichText';
import {
  addHiddenUsers,
  isHiddenUser,
  MAX_HIDDEN_USERS,
  removeHiddenUser,
} from '../utils/contentFilters';
import { replyDraftKey } from '../utils/composerDrafts';
import { useComposerDraftWaiting } from '../hooks/useComposerDraftWaiting';
import { DraftTab } from './DraftTab';

const StyledAvatar = styled(Avatar)(({ theme }) => ({
  transition: 'transform 0.2s ease',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 2px 8px rgba(0, 0, 0, 0.1)',
  // Revs: the gold ring (global styles) draws outside the avatar, so the
  // column keeps its width.
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    width: '36px',
    height: '36px',
    flexShrink: 0,
  },
}));

const DesktopAvatar = styled('div')(() => ({
  display: 'block',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const MobilePostHeader = styled('div', {
  shouldForwardProp: (prop) => prop !== '$replyLead',
})<{ $replyLead?: boolean }>(({ theme, $replyLead }) => ({
  display: 'none',
  '@media (max-width: 1000px)': {
    display: 'flex',
    alignItems: 'flex-start',
    gap: theme.spacing(1),
    marginBottom: $replyLead ? 0 : theme.spacing(1),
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

const PostContainer = styled('div', {
  shouldForwardProp: (prop) =>
    prop !== '$threadDepth' &&
    prop !== '$inThread' &&
    prop !== '$threadTint' &&
    prop !== '$wide',
})<{
  $threadDepth?: number;
  $inThread?: boolean;
  $threadTint?: string;
  $wide?: boolean;
}>(({ theme, $threadDepth, $inThread, $threadTint, $wide }) => ({
  display: 'flex',
  '--torq-avatar-gutter': POST_AVATAR_GUTTER,
  // What a Rev post's gold line reaches past, to run edge to edge.
  '--torq-post-pad': $inThread
    ? theme.spacing(($threadDepth || 0) > 0 ? 1.5 : 2)
    : theme.spacing(2.5),
  padding: 'var(--torq-post-pad)',
  margin: $inThread
    ? ($threadDepth || 0) > 0
      ? '6px 0'
      : theme.spacing(1, 1.25)
    : theme.spacing(1.5),
  marginTop: 0,
  width: '100%',
  maxWidth: '100%',
  boxSizing: 'border-box',
  minHeight: $inThread ? 'auto' : '180px', // Prevent layout shift by reserving minimum space
  borderRadius: theme.spacing(2),
  backgroundColor:
    $inThread && $threadTint
      ? hexToRgba($threadTint, theme.palette.mode === 'dark' ? 0.16 : 0.08)
      : theme.palette.background.paper,
  cursor: 'pointer',
  border: `1px solid ${
    $inThread && $threadTint
      ? hexToRgba($threadTint, theme.palette.mode === 'dark' ? 0.32 : 0.18)
      : theme.palette.divider
  }`,
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.06)',
  position: 'relative',
  transition: 'box-shadow 0.15s ease-out',
  '@media (pointer: coarse)': {
    contentVisibility: 'auto',
    containIntrinsicSize: 'auto 280px',
  },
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
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 4px 12px rgba(0, 0, 0, 0.3)'
        : '0 4px 12px rgba(0, 0, 0, 0.1)',
  },
  '&:hover::before': {
    opacity: 1,
  },
  // A Rev post's gold line is a row of its own, above the avatar and words.
  '&[data-rev-post]': {
    flexWrap: 'wrap',
    alignContent: 'flex-start',
  },
  // Mobile optimizations - change to column layout
  '@media (max-width: 1000px)': {
    flexDirection: 'column',
    // Stacked already; wrapping a column would split a card that is
    // sized before it is drawn (content-visibility) into two.
    '&[data-rev-post]': { flexWrap: 'nowrap' },
    '--torq-avatar-gutter': '0px',
    '--torq-post-pad': theme.spacing(1.5),
    padding: 'var(--torq-post-pad)',
    alignSelf: 'stretch',
    width: $inThread || $wide ? '100%' : `calc(100% - ${theme.spacing(2.5)})`,
    maxWidth: '100%',
    margin: $wide
      ? 0
      : $inThread
        ? ($threadDepth || 0) > 0
          ? '6px 0'
          : theme.spacing(1, 0)
        : theme.spacing(0, 'auto', 1.25),
    borderRadius: theme.spacing(2),
    minHeight: 'auto',
  },
  ...superLikedCardRules(theme),
}));

const PostContent = styled('div', {
  shouldForwardProp: (prop) => prop !== '$replyLead',
})<{ $replyLead?: boolean }>(({ theme, $replyLead }) => ({
  flex: 1,
  marginLeft: theme.spacing(1.5),
  minWidth: 0, // Allow flex item to shrink below content size
  maxWidth: '100%',
  width: '100%',
  wordWrap: 'break-word',
  wordBreak: 'break-word',
  overflowWrap: 'break-word',
  // Reply cards put the author line first so it sits beside the avatar.
  ...($replyLead
    ? {
        display: 'flex',
        flexDirection: 'column' as const,
        alignItems: 'stretch',
      }
    : {}),
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    marginLeft: 0,
    width: '100%',
  },
}));

const PostHeader = styled('div', {
  shouldForwardProp: (prop) => prop !== '$replyLead',
})<{ $replyLead?: boolean }>(({ theme, $replyLead }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: theme.spacing(0.5),
  minWidth: 0,
  width: '100%',
  gap: theme.spacing(1),
  flexWrap: 'wrap',
  order: $replyLead ? -1 : undefined,
  ...($replyLead ? { marginBottom: 0 } : {}),
  // Hide on mobile - we use MobilePostHeader instead
  '@media (max-width: 1000px)': {
    display: 'none',
  },
}));

const UserInfo = styled('div')(() => ({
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
  // A tap must not leave the tint behind after liking or replying.
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor: alpha(
        theme.palette.primary.main,
        theme.palette.mode === 'dark' ? 0.15 : 0.1
      ),
      transform: 'scale(1.1)',
    },
  },
  '[data-reaction-users]:hover &': {
    backgroundColor: 'transparent',
    transform: 'none',
  },
  '@media (pointer: coarse)': {
    minWidth: 44,
    minHeight: 44,
    transition: 'none',
  },
}));

/** The ⋯ menu: small to look at, a full fingertip to hit. */
const MenuButton = styled(IconButton)({
  '@media (pointer: coarse)': {
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: -7,
      borderRadius: '50%',
    },
  },
});

const ActionGroup = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '4px',
});

const VideoStack = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.5),
  marginTop: theme.spacing(1.5),
  marginBottom: theme.spacing(1),
  width: '100%',
}));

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

const ReplyingToIndicator = styled('div', {
  shouldForwardProp: (prop) => prop !== '$static',
})<{ $static?: boolean }>(({ theme, $static }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
  color: theme.palette.text.secondary,
  fontSize: '13px',
  marginTop: 0,
  marginBottom: theme.spacing(0.75),
  cursor: $static ? 'default' : 'pointer',
  width: 'fit-content',
  maxWidth: '100%',
  padding: 0,
  borderRadius: theme.spacing(0.5),
  transition: 'all 0.2s ease',
  wordBreak: 'break-word',
  '&:hover': $static
    ? undefined
    : {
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
  gap: theme.spacing(1.5),
  width: '100%',
  boxSizing: 'border-box',
  padding: theme.spacing(2),
  marginTop: theme.spacing(1.5),
  marginBottom: theme.spacing(1),
  borderRadius: theme.spacing(2),
  [theme.breakpoints.up('sm')]: {
    gap: theme.spacing(2),
    padding: theme.spacing(3),
  },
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

export interface PostData {
  data: PostType;
  qortalMetadata: QortalMetadata;
  reposterName?: string; // Name of the user who reposted (for display purposes)
  reposterIdentifier?: string; // Identifier of the user who reposted
  reposterService?: string; // Service of the user who reposted
}

function useMaxWidth(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}

interface PostProps {
  post: PostData;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string, groupId?: number) => void;
  onShare?: (
    postId: string,
    postName: string,
    parentId?: string,
    parentName?: string
  ) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onClick?: (postId: string, postName: string, focusReplyId?: string) => void;
  onOpenReply?: (replyId: string, replyName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  isPinned?: boolean;
  isReplyInThread?: boolean; // When true, hide the quoted parent card in a conversation
  /** The post page shows what this answers above it: no quoted parent card. */
  parentShownAbove?: boolean;
  /** Replies are already listed under this card, so hover should not repeat them. */
  repliesBelow?: boolean;
  showThreadReplyTo?: boolean;
  threadDepth?: number;
  threadTint?: string;
  replyCountOverride?: number;
  feedAnchor?: string;
  wide?: boolean;
}

/**
 * Text collapses only when that hides a good part of it: a post just over the
 * length it shows when collapsed is easier to read whole. Only the text above
 * a post's cards ever collapses.
 */
const COLLAPSE_TEXT_OVER = 420;
/** Formatted text is cut by height, so it must be taller than this as well. */
const COLLAPSED_RICH_HEIGHT = 220;
const COLLAPSE_RICH_OVER = 300;

function continuationHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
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
  onOpenReply,
  onUserClick,
  onHashtagClick,
  onFollow,
  isPinned = false,
  isReplyInThread = false,
  parentShownAbove = false,
  repliesBelow = false,
  threadDepth,
  threadTint,
  replyCountOverride,
  feedAnchor,
  wide = false,
}: PostProps) {
  const { auth, identifierOperations } = useGlobal();
  const navigate = useNavigateIfRouted();
  const { addToBlockedList } = useBlockedNamesQapp();
  const { hasFetched } = useBlockedNames();
  const userNames = useAtomValue(userNamesAtom);
  const ownNames = useOwnNames();
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const memberGroups = useAtomValue(memberGroupsAtom);
  const subscriptionGroupIds = useAtomValue(subscriptionGroupIdsAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [blockMenuAnchorEl, setBlockMenuAnchorEl] =
    useState<null | HTMLElement>(null);
  // Opened with "Show more" before the feed let this card go off screen.
  const [isExpanded, setIsExpanded] = useState(() =>
    isPostExpanded(post.qortalMetadata.identifier)
  );
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(
    null
  );
  const [encryptedBadgeAnchorEl, setEncryptedBadgeAnchorEl] =
    useState<null | HTMLElement>(null);
  // Ref for intersection observer to detect when post is visible
  const postRef = useRef<HTMLDivElement>(null);
  const postPointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const openedFromPointerRef = useRef(false);
  const seenOnScreen = useIntersectionObserver(postRef, {
    threshold: 0.1,
    rootMargin: '100px',
    triggerOnce: true,
  });
  // A feed card loads its parts while still well off screen, so a reply's
  // parent or a count doesn't grow the card in view when it comes back.
  const nearInFeed = useNearInFeedWindow();
  const isVisible = seenOnScreen || nearInFeed;

  const menuOpen = Boolean(anchorEl);
  const blockMenuOpen = Boolean(blockMenuAnchorEl);

  // A post can bring an item's conversation in (utils/postConversation): the
  // item's comments are its replies, and a Q-Tube video's likes and
  // SuperLikes count with its own.
  const namedConversation = useMemo(
    () => (post.data?.repostMetadata ? null : postConversation(post.data)),
    [post.data]
  );
  // A post that names none carries the thread of its first link that has
  // one, as the Torq Standard means: a link brings its comments with it.
  const linkThread = useLinkConversation(
    post.data,
    !namedConversation &&
      !isTqc1Reply(post.qortalMetadata.identifier) &&
      !isBroughtReply(post.qortalMetadata.identifier),
    isVisible
  );
  const carriedConversation = namedConversation ?? linkThread;
  const carriedSubject = carriedConversation?.subject ?? '';
  const carriedVideo = useMemo(
    () => carriedQTubeVideo(carriedConversation),
    [carriedConversation]
  );

  // A post that starts a conversation: Torq Standard comments on it are its
  // replies too. Replies join their conversation as threads list them.
  if (
    !post.data?.groupId &&
    typeof post.data?.text === 'string' &&
    !post.data.location &&
    !isTqc1Reply(post.qortalMetadata.identifier) &&
    !isBroughtReply(post.qortalMetadata.identifier)
  ) {
    rememberConversationRoot(
      post.qortalMetadata.name,
      post.qortalMetadata.identifier,
      carriedConversation
    );
  }

  // A post that is one of its author's Revs and nothing else is that Rev
  // (utils/revPost): its likes, replies and SuperLikes are the Rev's, the
  // same as in the player. A repost of it carries the Rev too.
  const loneRev = useMemo(
    () =>
      post.data
        ? loneRevOf({
            ...post.data,
            name:
              post.data.repostMetadata?.originalPostName ||
              post.qortalMetadata.name,
          })
        : null,
    [post.data, post.qortalMetadata.name]
  );

  // Only fetch counts when post becomes visible
  const {
    count: replyCount,
    users: replyUsers,
    isLoading: isLoadingReplies,
  } = useReplies(
    post.qortalMetadata.identifier,
    post.data?.groupId,
    isVisible && replyCountOverride == null && !loneRev,
    carriedSubject
  );
  const rememberedReplies = useReplyCountSnapshot(
    post.qortalMetadata.identifier
  );
  // The count, and the replies themselves once the mouse rests on the
  // replies button (they list above it, as beside the player's).
  const [revRepliesShown, setRevRepliesShown] = useState(false);
  const revReplies = useRevReplies(
    loneRev && isVisible
      ? { name: loneRev.name, identifier: loneRev.identifier }
      : null,
    revRepliesShown
  );
  const waitingRevReplies = useWaitingRevReplies(
    loneRev?.identifier ?? '',
    auth?.name
  );
  const shownReplyCount = loneRev
    ? (revReplies.count ?? 0)
    : Math.max(replyCountOverride ?? replyCount ?? 0, rememberedReplies.count);
  const [replyPeekOpen, setReplyPeekOpen] = useState(false);
  const {
    comments: replyComments,
    ready: replyCommentsReady,
    isLoading: isLoadingReplyComments,
  } = useReplyThread(
    post.qortalMetadata.identifier,
    post.data?.groupId,
    !loneRev &&
      inlineReplyThreadEnabled(
        repliesBelow,
        isVisible,
        replyPeekOpen,
        shownReplyCount
      ),
    carriedSubject
  );

  // Decryption state for private group posts
  const [decryptedContent, setDecryptedContent] = useState<{
    text: string;
    richText?: string;
    richTextAfter?: string;
    images?: any[];
    videos?: any[];
    gifs?: PostLibraryGif[];
    attachments?: PostAttachment[];
    poll?: PostPollData;
    plainLinks?: string[];
    layout?: string[];
  } | null>(null);
  const [selectedGifIndex, setSelectedGifIndex] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptionFailed, setDecryptionFailed] = useState(false);
  const [encryptedGroupName, setEncryptedGroupName] = useState<string | null>(
    null
  );
  const [encryptedGroupOwner, setEncryptedGroupOwner] = useState<string | null>(
    null
  );

  // Fetch parent post if this is a reply
  const {
    parentPost: loadedParent,
    parentName,
    isLoadingParent,
  } = useParentPost(post.data?.location, isVisible);
  const parentEdits = useAtomEntries(optimisticEditsAtom, [
    optimisticEditKeyFor(loadedParent),
  ]);
  const parentPost = useMemo(
    () =>
      loadedParent
        ? applyOptimisticEdit(loadedParent, parentEdits)
        : loadedParent,
    [loadedParent, parentEdits]
  );
  const replyToName =
    post.data?.location?.name?.trim() || parentName?.trim() || '';
  const parentAvatar = useAvatarSrc(parentPost?.qortalMetadata.name);

  // Attempt to decrypt encrypted group posts
  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    const attemptDecryption = async () => {
      // An optimistic edit drops encryptedContent so the new plaintext shows
      // immediately. Clear any earlier decrypt so it cannot cover that text.
      if (post.data?.encryptedContent && post.data?.groupId) {
        setIsDecrypting(true);
        try {
          const decrypted = await qortalRequest({
            action: 'DECRYPT_QORTAL_GROUP_DATA',
            groupId: post.data.groupId,
            base64: post.data.encryptedContent,
          });

          if (cancelled) return;
          // Parse the decrypted content
          const jsonString = decodeURIComponent(escape(atob(decrypted)));
          const parsedContent = JSON.parse(jsonString);

          setDecryptedContent(parsedContent);
          setDecryptionFailed(false);
        } catch (error) {
          if (cancelled) return;
          console.error('Failed to decrypt post content:', error);
          setDecryptionFailed(true);
        } finally {
          if (!cancelled) setIsDecrypting(false);
        }
      } else {
        setDecryptedContent(null);
        setDecryptionFailed(false);
        setIsDecrypting(false);
      }
    };

    void attemptDecryption();
    return () => {
      cancelled = true;
    };
  }, [isVisible, post.data?.encryptedContent, post.data?.groupId]);

  const knownEncryptedGroupName = post.data?.groupId
    ? memberGroups?.get(post.data.groupId) || null
    : null;
  // Why a group post stays locked: a member whose key is still to come, a
  // subscription to take out, or a private group to join.
  const lockedGroupId = decryptionFailed ? post.data?.groupId : undefined;
  const lockedForMember = Boolean(
    lockedGroupId && memberGroups?.has(lockedGroupId)
  );
  const [lockedSubscription, setLockedSubscription] = useState<
    boolean | null
  >(null);
  useEffect(() => {
    if (!lockedGroupId || lockedForMember) return;
    let cancelled = false;
    setLockedSubscription(null);
    void findGroupSubscription(
      lockedGroupId,
      identifierOperations as unknown as Parameters<
        typeof findGroupSubscription
      >[1]
    ).then((found) => {
      if (!cancelled) setLockedSubscription(Boolean(found));
    });
    return () => {
      cancelled = true;
    };
  }, [identifierOperations, lockedForMember, lockedGroupId]);
  const isSubscriptionGroup = Boolean(
    post.data?.groupId &&
      (subscriptionGroupIds?.includes(post.data.groupId) ||
        (lockedSubscription && !lockedForMember))
  );

  useEffect(() => {
    if (!post.data?.groupId) return;
    let cancelled = false;
    void fetchGroupInfo(post.data.groupId).then((info) => {
      if (cancelled || !info) return;
      setEncryptedGroupName(info.groupName || null);
      setEncryptedGroupOwner(info.ownerName || null);
    });
    return () => {
      cancelled = true;
    };
  }, [post.data?.groupId]);

  const MAX_TEXT_LENGTH = 280;
  // Determine if this is a repost
  const isRepost = !!post.data?.repostMetadata;

  // A Torq Standard comment, or a Q-Tube one a post brought in: changed in
  // the app it was written in.
  const isStandardComment =
    isTqc1Reply(post.qortalMetadata.identifier) ||
    isBroughtReply(post.qortalMetadata.identifier);
  const writtenIn = isStandardComment ? writtenInApp(post.data) : null;
  const writtenInLink = writtenIn ? writtenInAppLink(post.data) : null;
  const broughtSuperLike = isBroughtReply(post.qortalMetadata.identifier)
    ? readBroughtSuperLike(post.data)
    : null;

  // Check ownership: for reposts, check both qortalMetadata.name and reposterName
  const isOwnPost =
    auth?.name === post.qortalMetadata.name ||
    (isRepost && auth?.name === post.reposterName);

  // Get the original post author for reposts
  const originalPostAuthor = isRepost
    ? post.data.repostMetadata?.originalPostName || post.qortalMetadata.name
    : post.qortalMetadata.name;
  const replyPollChoice = usePollChoiceLabel(
    isReplyInThread ? originalPostAuthor : null
  );

  // Get reposts for this post (only when visible)
  const {
    count: repostCount,
    users: repostUsers,
    isLoading: isLoadingReposts,
  } = useReposts(post.qortalMetadata.identifier, originalPostAuthor, isVisible);

  // Check if the current user has already reposted this original post (only when visible)
  const {
    hasReposted: hasAlreadyReposted,
    isLoading: isLoadingRepost,
    repostResource,
  } = useHasReposted(
    post.qortalMetadata.identifier,
    originalPostAuthor,
    isVisible
  );
  const unrepost = useUnrepost();
  const repostBusy = useAtomEntry(
    repostBusyAtom,
    post.qortalMetadata.identifier
  );
  const repostRelease = useDidTurnOff(hasAlreadyReposted);

  // For reposts, use the original post identifier for likes; a post that is
  // a Rev likes, and is SuperLiked, as the Rev.
  const likeIdentifier = loneRev
    ? loneRev.identifier
    : isRepost
      ? post.data.repostMetadata?.originalPostIdentifier ||
        post.qortalMetadata.identifier
      : post.qortalMetadata.identifier;
  const revLike = useRevLike();
  const playRevs = useSetAtom(revViewerAtom);
  // The Rev's replies, in the player, as from its replies button there.
  const openRevReplies = (focus: boolean) => {
    if (!loneRev) return;
    playRevs({
      people: [{ name: loneRev.name, revs: revPostRows([loneRev]) }],
      startName: loneRev.name,
      startIdentifier: loneRev.identifier,
      openSheet: { tab: 'replies', focus },
    });
  };
  const revRepliesHover = useRevRepliesHover({
    rev: loneRev,
    me: auth?.name,
    replies: revReplies,
    waiting: waitingRevReplies,
    onOpenChange: setRevRepliesShown,
    onOpenAll: openRevReplies,
    onOpenProfile: (name) => onUserClick?.(name),
    onOpenTag: onHashtagClick,
  });
  const pollChoices = useAtomEntry(publishedPollChoicesAtom, likeIdentifier);

  // Check if the current user has liked this post (or the original post for reposts) (only when visible)
  const { hasLiked, likePending } = useHasLiked(likeIdentifier, isVisible);
  const likeBurst = useAtomEntry(likeBurstAtom, likeIdentifier) ?? 0;

  // Get likes for this post (or the original post for reposts) (only when visible)
  const {
    count: torqLikeCount,
    likers: torqLikers,
    isLoading: isLoadingLikers,
  } = useLikes(likeIdentifier, isVisible);

  // A post that carries a Q-Tube video: the heart likes the video on Q-Tube,
  // and the video's likes and SuperLikes count with the post's.
  const superLikeNextRef = useRef<SuperLikeWho | null>(null);
  const [superLikeWhoOpen, setSuperLikeWhoOpen] = useState(false);
  const qtube = useQTubeVideoReactions({
    channel: carriedVideo?.channel ?? '',
    metadataIdentifier: carriedVideo?.metadataIdentifier ?? '',
    visible: isVisible && Boolean(carriedVideo),
    onSuperLikeDone: (sent) => {
      const next = superLikeNextRef.current;
      superLikeNextRef.current = null;
      // Both: the post's SuperLike follows the video's.
      if (sent && next === 'both') {
        setSuperLikeUsed(true);
        setSuperLikeOpen(true);
      }
    },
  });
  const qtubeStats = carriedVideo ? qtube.stats : null;
  const likers = useMemo(
    () => mergeLikers(torqLikers, qtubeStats?.likers),
    [qtubeStats?.likers, torqLikers]
  );
  const likeCount = mergedLikeCount(torqLikers, torqLikeCount, qtubeStats);
  const likedHere = hasLiked || Boolean(qtubeStats?.viewerLiked);

  // SuperLikes are public, so a private group post has none.
  const superLikeAllowed = !post.data?.groupId && !post.data?.encryptedContent;
  const superLikes = useSuperLikes(
    likeIdentifier,
    originalPostAuthor,
    isVisible && superLikeAllowed
  );
  const qtubeSuperLikes = useMemo(
    () => qtubeSuperLikeRecords(qtubeStats, carriedVideo),
    [carriedVideo, qtubeStats]
  );
  const supporters = useMemo(
    () =>
      qtubeSuperLikes.length
        ? groupSuperLikers([
            ...superLikes.supporters.flatMap((supporter) => supporter.superLikes),
            ...qtubeSuperLikes,
          ])
        : superLikes.supporters,
    [qtubeSuperLikes, superLikes.supporters]
  );
  const supportersTotal =
    superLikes.total + (qtubeStats ? qtubeStats.superLikeQort : 0);
  const viewerSuperLiked =
    superLikes.viewerSuperLiked ||
    Boolean(
      auth?.name &&
        qtubeSuperLikes.some(
          (record) => record.name.toLowerCase() === auth.name!.toLowerCase()
        )
    );
  const superLiked = superLikeAllowed && supporters.length > 0;
  const superLikeShine = useSuperLikeShine(likeIdentifier);
  // Replies that carry this post's SuperLikes show gold in its hover list.
  const superLikeReplyMarks = useMemo(
    () =>
      superLikeMarks(
        superLikes.supporters.flatMap((supporter) => supporter.superLikes)
      ),
    [superLikes.supporters]
  );
  // This reply is itself a SuperLike's message: its parent's checked
  // SuperLikes must include the payment it names, from its author.
  const superLikeTag = isRepost ? null : readSuperLikeReplyTag(post.data);
  const superLikeParent = superLikeTag ? readReplyLocation(post.data) : null;
  const parentSuperLikes = useSuperLikes(
    superLikeParent?.identifier ?? '',
    superLikeParent?.name ?? '',
    Boolean(superLikeParent) && isVisible
  );
  // A Torq Standard comment shown as a reply can carry a tip, checked on
  // chain like in the comments panel. Kept apart from SuperLikes.
  const commentTip = useCommentTip(
    post.qortalMetadata,
    isRepost ? null : post.data,
    isVisible
  );
  const superLikeReply =
    superLikeTag && superLikeParent
      ? superLikeMarkFor(
          superLikeMarks(
            parentSuperLikes.supporters.flatMap(
              (supporter) => supporter.superLikes
            )
          ),
          superLikeTag.signature,
          post.qortalMetadata.name
        )
      : null;
  // Your own comment or SuperLike message from another app's thread is
  // edited in place: only its words change.
  const canEditStandardReply =
    isStandardComment && !isRepost && auth?.name === post.qortalMetadata.name;
  const [editingStandardReply, setEditingStandardReply] = useState(false);
  const setOptimisticEdits = useSetAtom(optimisticEditsAtom);
  const finishStandardReplyEdit = (
    saved: { text: string; before: string } | null
  ) => {
    setEditingStandardReply(false);
    if (!saved) return;
    // The links Torq shows after a comment's words (its pictures, what it
    // is about) stay after the new words.
    const shown = String(post.data?.text ?? '');
    const after = shown.startsWith(saved.before)
      ? shown.slice(saved.before.length)
      : '';
    setOptimisticEdits((edits) =>
      saveOptimisticEdit(
        edits,
        post.qortalMetadata.name,
        post.qortalMetadata.identifier,
        { ...post.data, text: `${saved.text}${after}` }
      )
    );
    showSuccess(
      broughtSuperLike ? 'SuperLike message updated' : 'Reply updated'
    );
  };
  const canDeleteOwnStandardReply =
    canEditStandardReply &&
    canDeleteStandardReply(post.qortalMetadata.identifier);
  const [confirmStandardDelete, setConfirmStandardDelete] = useState(false);
  const setRemovedResources = useSetAtom(removedResourcesAtom);
  const deleteOwnStandardReply = () => {
    setConfirmStandardDelete(false);
    const { name, identifier, created } = post.qortalMetadata;
    const removed = { name, identifier };
    setRemovedResources((current) => rememberRemoved(current, removed));
    deleteStandardReply({
      myName: name,
      identifier,
      created: created ?? 0,
    }).then(
      () => showSuccess('Reply deleted'),
      (error) => {
        // It stays when Hub declines or the delete fails.
        setRemovedResources((current) =>
          current.filter(
            (entry) =>
              !(entry.name === name && entry.identifier === identifier)
          )
        );
        if (!isHubDecline(error)) {
          showError(hubErrorText(error) || "Couldn't delete it. Try again.");
        }
      }
    );
  };
  const [superLikeOpen, setSuperLikeOpen] = useState(false);
  // The sheet mounts on first use and stays, so it can animate closed.
  const [superLikeUsed, setSuperLikeUsed] = useState(false);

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
  const ownLikePreview = auth?.name === originalPostAuthor && likeCount > 0;
  const ownRepostPreview = auth?.name === originalPostAuthor && repostCount > 0;
  const receivedLikes =
    Boolean(auth?.name) && auth.name === originalPostAuthor && likeCount > 0;
  const showLiked = likedHere || receivedLikes;

  // Disable reply button if no auth.name
  const cannotReply = !auth?.name;
  // A reply to this post closed before it was sent, kept to finish.
  const replyDraftWaiting = useComposerDraftWaiting(
    replyDraftKey(post.qortalMetadata.identifier)
  );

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

    // Block the original post author
    await changeBlock([originalPostAuthor], true, addToBlockedList);
  };

  // Check if the post author is one of the user's own names
  const isOwnName = userNames.includes(originalPostAuthor);
  const canSuperLike =
    superLikeAllowed && Boolean(auth?.name) && !isOwnName && !cannotLike;
  // It appears once you like the post, and stays once you've SuperLiked it.
  const showSuperLikeButton =
    canSuperLike && (likedHere || viewerSuperLiked);
  // Someone else's video: the SuperLike can go to its creator, the poster,
  // or both. Your own video, or theirs posted by them: one choice only.
  const videoSuperLikeOk = Boolean(carriedVideo) && !qtube.ownVideo;
  const startSuperLike = () => {
    const openPostSuperLike = () => {
      setSuperLikeUsed(true);
      setSuperLikeOpen(true);
    };
    if (!videoSuperLikeOk || !carriedVideo) {
      openPostSuperLike();
    } else if (
      carriedVideo.channel.toLowerCase() === originalPostAuthor.toLowerCase()
    ) {
      qtube.openSuperLike();
    } else {
      setSuperLikeWhoOpen(true);
    }
  };
  const chooseSuperLike = (who: SuperLikeWho) => {
    setSuperLikeWhoOpen(false);
    if (who === 'post') {
      setSuperLikeUsed(true);
      setSuperLikeOpen(true);
      return;
    }
    superLikeNextRef.current = who;
    qtube.openSuperLike();
  };
  const pressLike = () => {
    if (cannotLike) return;
    if (loneRev) {
      void revLike.now(
        { name: loneRev.name, identifier: loneRev.identifier },
        hasLiked
      );
      return;
    }
    // Liked on Torq before: that like is taken back. Otherwise the video's.
    if (!hasLiked && qtubeStats && !qtube.likeBlocked) {
      void qtube.toggleLike();
      return;
    }
    onLike(likeIdentifier, hasLiked);
  };
  const isFollowingAuthor = useIsFollowingFromList(originalPostAuthor);
  // Already following: the menu has nothing to offer, unfollowing lives on
  // the profile.
  const canFollowAuthor = Boolean(
    auth?.name && !isOwnName && !isPublicNode && !isFollowingAuthor && onFollow
  );
  const canBlockAuthor = Boolean(
    auth?.name && !isOwnName && !isPublicNode && hasFetched
  );
  const canHideAuthor = Boolean(originalPostAuthor && !isOwnName);
  const authorIsHidden = isHiddenUser(originalPostAuthor, hiddenUsers);
  const {
    isBookmarked,
    folderId: bookmarkFolderId,
    folders: bookmarkFolders,
    toggle: toggleBookmark,
    moveToFolder,
  } = usePostBookmark(originalPostAuthor, post.qortalMetadata.identifier);
  const renderFolderPicker = () =>
    isBookmarked ? (
      <BookmarkFolderPickerButton
        folders={bookmarkFolders}
        currentFolderId={bookmarkFolderId}
        onSelect={(folderId) => void moveToFolder(folderId)}
      />
    ) : null;
  const canBookmark = Boolean(
    auth?.name && originalPostAuthor && post.qortalMetadata.identifier
  );
  const showOtherUserMenu =
    canFollowAuthor || canBlockAuthor || canBookmark || canHideAuthor;

  const handleFollow = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleBlockMenuClose();
    if (!originalPostAuthor) return;
    onFollow?.(originalPostAuthor);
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
    void toggleBookmark();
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

  const quotedNavigationBlocked = (event: React.MouseEvent) =>
    shouldIgnorePostNavigation(event, null, {
      controlRoot: event.currentTarget,
    });

  const openQuotedPost = (identifier: string, name: string) => {
    const postName = name.trim();
    const postId = identifier.trim();
    if (!postId || !postName) return;
    if (
      parentPost &&
      parentPost.qortalMetadata.identifier === postId &&
      parentPost.data
    ) {
      rememberAncestryNode({
        name: postName,
        identifier: postId,
        data: parentPost.data,
        resource: {
          data: parentPost.data,
          qortalMetadata: {
            name: postName,
            identifier: postId,
            service: parentPost.qortalMetadata.service,
            created: parentPost.qortalMetadata.created,
          },
        },
      });
    }
    onClick(postId, postName);
  };

  const handleReplyToClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (clickLinkInLineGap(event)) return;
    if (quotedNavigationBlocked(event)) return;
    const identifier = post.data?.location?.identifier || '';
    const name =
      replyToName || parentPost?.qortalMetadata.name || parentName || '';
    openQuotedPost(identifier, name);
  };

  const handleParentPostClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (clickLinkInLineGap(event)) return;
    if (quotedNavigationBlocked(event)) return;
    if (!parentPost) return;
    openQuotedPost(
      parentPost.qortalMetadata.identifier,
      parentPost.qortalMetadata.name?.trim() ||
        parentName?.trim() ||
        post.data?.location?.name?.trim() ||
        ''
    );
  };

  const rememberThisPost = () => {
    const name = post.qortalMetadata.name;
    const identifier = post.qortalMetadata.identifier;
    if (name && identifier && post.data) {
      rememberAncestryNode({
        name,
        identifier,
        data: post.data,
        resource: {
          data: post.data,
          qortalMetadata: {
            name,
            identifier,
            service: post.qortalMetadata.service,
            created: post.qortalMetadata.created,
            updated: post.qortalMetadata.updated,
          },
        },
      });
    }
    return { name, identifier };
  };

  const markFeedPlace = () => {
    if (feedAnchor) rememberFeedScroll(feedAnchor);
  };

  const handlePostPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    if (selectedImageIndex !== null || selectedGifIndex !== null) return;
    const pressed = event.target;
    if (
      pressed instanceof Element &&
      pressed.closest(
        '[data-post-control], [data-post-actions], [data-reaction-users], [data-post-attachments], [data-audio-player], a, button'
      )
    ) {
      return;
    }
    // Between a wrapped link's lines: the click copies or opens the link.
    if (linkInLineGap(event.currentTarget, event.clientX, event.clientY)) {
      postPointerStartRef.current = null;
      return;
    }
    const start = { x: event.clientX, y: event.clientY };
    postPointerStartRef.current = start;
    let settled = false;
    const finish = (up: PointerEvent) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      if (shouldIgnorePostNavigation(up, start)) return;
      if (
        up.type === 'pointercancel' &&
        !shouldRecoverCancelledPostPress(up, start)
      ) {
        return;
      }
      const { name, identifier } = rememberThisPost();
      openedFromPointerRef.current = true;
      markFeedPlace();
      onClick(identifier, name);
    };
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
  };

  const openHoveredReply = (replyId: string, replyName: string) => {
    const name = post.qortalMetadata.name;
    const identifier = post.qortalMetadata.identifier;
    if (name && identifier && post.data) {
      rememberAncestryNode({
        name,
        identifier,
        data: post.data,
        resource: {
          data: post.data,
          qortalMetadata: {
            name,
            identifier,
            service: post.qortalMetadata.service,
            created: post.qortalMetadata.created,
            updated: post.qortalMetadata.updated,
          },
        },
      });
    }
    if (onOpenReply) {
      onOpenReply(replyId, replyName);
      return;
    }
    onClick(identifier, name, replyId);
  };

  const handlePostClick = (event: React.MouseEvent) => {
    if (selectedImageIndex !== null || selectedGifIndex !== null) return;
    if (clickLinkInLineGap(event)) {
      openedFromPointerRef.current = false;
      return;
    }
    if (openedFromPointerRef.current) {
      openedFromPointerRef.current = false;
      return;
    }
    if (shouldIgnorePostNavigation(event, postPointerStartRef.current)) return;
    const { name, identifier } = rememberThisPost();
    markFeedPlace();
    onClick(identifier, name);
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

  // The badge opens the group's page, where members read its posts and
  // anyone else can ask to join.
  const handleEncryptedBadgeClick = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    const groupId = post.data?.groupId;
    if (navigate && groupId) {
      navigate(`/search/groups/${groupId}`);
      return;
    }
    setEncryptedBadgeAnchorEl(event.currentTarget);
  };

  const handleEncryptedBadgeClose = () => {
    setEncryptedBadgeAnchorEl(null);
  };

  const encryptedBadgePopoverOpen = Boolean(encryptedBadgeAnchorEl);
  const subscriptionGroupName =
    (post.data?.groupId && memberGroups?.get(post.data.groupId)) ||
    encryptedGroupName;
  const encryptedBadge = post.data?.groupId ? (
    <EncryptedIndicator
      sx={{ cursor: 'pointer' }}
      onClick={handleEncryptedBadgeClick}
      role="button"
      aria-label={
        subscriptionGroupName
          ? `Encrypted to ${subscriptionGroupName}. Open the group`
          : 'Encrypted to a private group. Open the group'
      }
    >
      <LockIcon />
      <span className="encrypted-text">Encrypted</span>
      {encryptedGroupOwner && subscriptionGroupName ? (
        <Tooltip title={subscriptionGroupName} arrow placement="top">
          <Box
            component="span"
            sx={{ display: 'inline-flex', lineHeight: 0, ml: 0.25 }}
          >
            <GroupAvatarImage
              ownerName={encryptedGroupOwner}
              groupId={post.data.groupId}
              alt={subscriptionGroupName}
              sx={{
                borderRadius: '50%',
                display: 'block',
                height: 16,
                objectFit: 'cover',
                width: 16,
              }}
            />
          </Box>
        </Tooltip>
      ) : null}
    </EncryptedIndicator>
  ) : null;

  const handleLinkClick = useCallback(
    async (event: React.MouseEvent, url: string) => {
      event.stopPropagation();
      event.preventDefault();
      if (!claimCopiedWebLink(url)) return;

      try {
        await copyToClipboard(url);
        showCopiedWebLink('Link copied to clipboard!');
      } catch (err) {
        releaseCopiedWebLink();
        console.error('Failed to copy link:', err);
        showError("Couldn't copy the link. Try again.");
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

  const handleQortalLinkClick = useCallback(
    async (event: React.MouseEvent, url: string) => {
      event.stopPropagation();
      event.preventDefault();

      try {
        const parsedPost = parseTorqPostLink(url);
        if (parsedPost) {
          onClick(parsedPost.identifier, parsedPost.name, parsedPost.focusId);
          return;
        }

        await qortalRequest({
          action: 'OPEN_NEW_TAB',
          qortalLink: url,
        });
      } catch (error) {
        console.error('Failed to handle qortal link:', error);
      }
    },
    [onClick]
  );

  const handleShowMoreClick = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      rememberPostExpanded(post.qortalMetadata.identifier, !isExpanded);
      setIsExpanded(!isExpanded);
    },
    [isExpanded, post.qortalMetadata.identifier]
  );

  // Convert base64 images to data URLs with proper MIME type detection
  // Use decrypted images if available, otherwise use original post images
  // Keep a previous group decrypt from covering an edit that is already plaintext.
  const activeDecrypted = post.data?.encryptedContent ? decryptedContent : null;
  const imagesToDisplay = activeDecrypted?.images || post.data?.images;
  const postTextForEmbeds = activeDecrypted?.text || post.data?.text || '';
  // A Rev post's Revs, which show in gold instead of as photos and videos.
  // Only its author's own count: see utils/revPost.
  const postRevs = post.data?.encryptedContent ? undefined : post.data?.revs;
  const revItems = useMemo(
    () => readRevPostItems({ name: originalPostAuthor, revs: postRevs }),
    [originalPostAuthor, postRevs]
  );
  const allEmbeddedImages = useMemo(
    () => findQdnImageEmbeds(postTextForEmbeds),
    [postTextForEmbeds]
  );
  // Pictures other Q-Apps share as `use-embed/IMAGE` links (Q-MEME memes)
  // join the post's own photos; a Rev's own photo is shown with its Rev.
  const embeddedImages = useMemo(
    () =>
      revItems.length
        ? allEmbeddedImages.filter((embed) => !isRevPostPhoto(revItems, embed))
        : allEmbeddedImages,
    [allEmbeddedImages, revItems]
  );
  const imageSources = useMemo(
    () => [...(imagesToDisplay || []), ...embeddedImages],
    [embeddedImages, imagesToDisplay]
  );
  const imageUrls = usePostImageUrls(imageSources);

  const handleImageClick = useCallback(
    (event: React.MouseEvent, imageIndex: number) => {
      event.stopPropagation();
      event.preventDefault();
      suppressPostNavigation();
      setSelectedImageIndex(imageIndex);
    },
    []
  );

  // A finger resting on a photo lifts it with its own menu, as on X.
  const [photoPeek, setPhotoPeek] = useState<PostPhotoPeekState | null>(null);
  const handlePhotoLongPress = useCallback(
    (index: number, image: HTMLImageElement) => {
      const rect = image.getBoundingClientRect();
      const aspect =
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? image.naturalWidth / image.naturalHeight
          : rect.width / Math.max(1, rect.height);
      suppressPostNavigation();
      try {
        navigator.vibrate?.(12);
      } catch {
        // No buzz on this device.
      }
      setPhotoPeek({
        open: true,
        index,
        origin: {
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          aspect,
        },
      });
    },
    []
  );
  const closePhotoPeek = useCallback(
    () =>
      setPhotoPeek((current) =>
        current ? { ...current, open: false } : current
      ),
    []
  );

  const handleCloseImageViewer = useCallback((event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    setSelectedImageIndex(null);
  }, []);

  const displayGifs = useMemo(
    () =>
      gifsFromPostSources({
        gifs: activeDecrypted?.gifs || post.data?.gifs,
        text: activeDecrypted?.text || post.data?.text,
      }),
    [
      activeDecrypted?.gifs,
      activeDecrypted?.text,
      post.data?.gifs,
      post.data?.text,
    ]
  );

  const displayAttachments = useMemo(
    () =>
      attachmentsFromPostSources({
        attachments: activeDecrypted?.attachments || post.data?.attachments,
        text: activeDecrypted?.text || post.data?.text,
        richText: activeDecrypted?.richText || post.data?.richText,
      }),
    [
      activeDecrypted?.attachments,
      activeDecrypted?.richText,
      activeDecrypted?.text,
      post.data?.attachments,
      post.data?.richText,
      post.data?.text,
    ]
  );

  const parentAttachments = useMemo(
    () =>
      attachmentsFromPostSources({
        attachments: parentPost?.data?.attachments,
        text: parentPost?.data?.text,
        richText: parentPost?.data?.richText,
      }),
    [parentPost]
  );
  const fileAttachments = displayAttachments.filter(
    (attachment) => !isVideoAttachment(attachment)
  );
  const videoAttachments = displayAttachments.filter(isVideoAttachment);
  const audioAttachments = fileAttachments.filter(
    (attachment) => attachmentKind(attachment) === 'audio'
  );
  const documentAttachments = fileAttachments.filter(
    (attachment) => attachmentKind(attachment) !== 'audio'
  );
  const parentFileAttachments = parentAttachments.filter(
    (attachment) => !isVideoAttachment(attachment)
  );
  const parentVideoAttachments = parentAttachments.filter(isVideoAttachment);

  const parentGifs = useMemo(
    () =>
      gifsFromPostSources({
        gifs: parentPost?.data?.gifs,
        text: parentPost?.data?.text,
      }),
    [parentPost]
  );

  const parentEmbeddedImages = useMemo(
    () => findQdnImageEmbeds(parentPost?.data?.text || ''),
    [parentPost]
  );
  const parentImageSources = useMemo(
    () => [...(parentPost?.data?.images || []), ...parentEmbeddedImages],
    [parentEmbeddedImages, parentPost]
  );
  const parentImageUrls = usePostImageUrls(parentImageSources);

  const parentVisibleText = useMemo(() => {
    const text = parentPost?.data?.text || '';
    const visible = visiblePostText(text, {
      hasEmbeddedAttachment: parentAttachments.length > 0,
      hasEmbeddedGif: parentGifs.length > 0,
      hasEmbeddedImage: parentEmbeddedImages.length > 0,
      hasEmbeddedVideo: Boolean(parentPost?.data?.videos?.length),
    });
    if (!parentAttachments.length) return visible;
    return visible
      .replace(/qortal:\/\/use-embed\/ATTACHMENT\?[^\s]*/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }, [
    parentAttachments.length,
    parentEmbeddedImages.length,
    parentGifs.length,
    parentPost,
  ]);

  const postBodyText = activeDecrypted?.text || post.data?.text || '';
  const postPlainLinks = activeDecrypted?.plainLinks || post.data?.plainLinks;
  const postVideos = activeDecrypted?.videos || post.data?.videos;
  // An older post's Subscreen title, attached as its video: it shows with it.
  const postVideoLinks = useMemo(
    () =>
      subscreenVideoLinks(postBodyText, postVideos, {
        plainLinks: postPlainLinks,
      }),
    [postBodyText, postPlainLinks, postVideos]
  );

  const hideLinkOptions = useMemo(
    () => ({
      postName: originalPostAuthor,
      postIdentifier: isRepost
        ? post.data.repostMetadata?.originalPostIdentifier ||
          post.qortalMetadata.identifier
        : post.qortalMetadata.identifier,
      hasPoll: isValidPoll(activeDecrypted?.poll || post.data?.poll),
      hasEmbeddedVideo: Boolean(
        (activeDecrypted?.videos || post.data?.videos)?.length
      ),
      hasEmbeddedGif: displayGifs.length > 0,
      hasEmbeddedImage: allEmbeddedImages.length > 0,
      hasEmbeddedAttachment: displayAttachments.length > 0,
      imageCount: imagesToDisplay?.length ?? 0,
      plainLinks: activeDecrypted?.plainLinks || post.data?.plainLinks,
      videoLinks: postVideoLinks,
    }),
    [
      postVideoLinks,
      activeDecrypted?.plainLinks,
      activeDecrypted?.poll,
      activeDecrypted?.videos,
      allEmbeddedImages.length,
      displayAttachments.length,
      displayGifs.length,
      imagesToDisplay?.length,
      isRepost,
      originalPostAuthor,
      post.data?.plainLinks,
      post.data?.poll,
      post.data?.repostMetadata?.originalPostIdentifier,
      post.data?.videos,
      post.qortalMetadata.identifier,
    ]
  );

  const withQshareShares = displayAttachments.length === 0;
  const postCardUrls = useMemo(
    () =>
      cardEmbedUrls(postBodyText, {
        plainLinks: postPlainLinks,
        withQshareShares,
        videoLinks: postVideoLinks,
      }).filter((url) => {
        // A Rev post's own Revs show in gold, not as cards too.
        const rev = revItems.length ? parseRevShareLink(url) : null;
        return !(rev && isRevPostRev(revItems, rev));
      }),
    [postBodyText, postPlainLinks, postVideoLinks, revItems, withQshareShares]
  );
  // The order the author put the cards, photos and the rest in, if saved.
  const postLayout = activeDecrypted?.layout || post.data?.layout;
  const hasLayout = Array.isArray(postLayout);
  const postBlocks = useMemo(
    () => arrangePostBlocks(postLayout, postCardUrls.length),
    [postCardUrls.length, postLayout]
  );
  // Video files show with the files when the author placed them.
  const stackedVideoAttachments = hasLayout ? [] : videoAttachments;
  const embedParts = useMemo(() => {
    if (!postCardUrls.length) {
      return {
        ...cardEmbedTextParts(postBodyText, hideLinkOptions),
        under: [] as string[],
      };
    }
    const { before, under } = textAroundCards(
      postBodyText,
      postCardUrls,
      hideLinkOptions
    );
    return {
      before,
      after: under.filter(Boolean).join('\n\n'),
      under,
    };
  }, [hideLinkOptions, postBodyText, postCardUrls]);

  // Parse text and render with clickable hashtags, mentions, and links
  const renderTextWithHashtags = useMemo(() => {
    const visible = embedParts.before;
    const shouldTruncate = visible.length > COLLAPSE_TEXT_OVER && !isExpanded;
    const displayText = shouldTruncate
      ? visible.slice(0, MAX_TEXT_LENGTH)
      : visible;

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
            <InlineMention
              key={matchIndex}
              name={mentionName}
              onClick={(e) => handleMentionClick(e, tag)}
            />
          );
        }
        matchIndex++;
      } else if (url) {
        const app = inlineAppLink(url);
        if (shouldHideQuitterCompatLink(url, hideLinkOptions)) {
          matchIndex++;
        } else if (app) {
          elements.push(
            <InlineAppChip
              key={matchIndex}
              url={app.url}
              name={app.name}
              service={app.service}
              identifier={app.identifier}
              onOpen={(e) =>
                handleQortalLinkClick(e as React.MouseEvent, app.url)
              }
            />
          );
          if (app.trail) elements.push(app.trail);
        } else if (url.startsWith('qortal://')) {
          elements.push(
            <QortalLinkText
              key={matchIndex}
              data-post-control=""
              data-post-link=""
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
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
              data-post-control=""
              data-post-link=""
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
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
    embedParts.before,
    post.data?.poll,
    post.data?.videos,
    post.data?.repostMetadata?.originalPostIdentifier,
    activeDecrypted?.text,
    activeDecrypted?.poll,
    activeDecrypted?.videos,
    displayGifs.length,
    hideLinkOptions,
    originalPostAuthor,
    isRepost,
    handleHashtagClick,
    handleMentionClick,
    handleLinkClick,
    handleLinkContextMenu,
    handleQortalLinkClick,
    isExpanded,
  ]);

  const postRichText = activeDecrypted?.richText || post.data?.richText || '';
  const hasRichPostText = hasRichFormatting(postRichText);
  // Copy written under a card embed carries its own HTML, so it can keep
  // bold/italic/lists without being pulled above the card.
  const postRichTextAfter =
    activeDecrypted?.richTextAfter || post.data?.richTextAfter || '';
  const hasRichAfterText = hasRichFormatting(postRichTextAfter);
  // Worked out once per text, not on every render of the card.
  const visibleRichAfterText = useMemo(
    () =>
      hasRichAfterText
        ? visibleRichPostText(postRichTextAfter, hideLinkOptions)
        : '',
    [hasRichAfterText, hideLinkOptions, postRichTextAfter]
  );
  const visibleAfterText = hasRichAfterText
    ? visibleRichAfterText
    : embedParts.after;
  const visibleRichText = useMemo(
    () =>
      hasRichPostText ? visibleRichPostText(postRichText, hideLinkOptions) : '',
    [hasRichPostText, hideLinkOptions, postRichText]
  );
  const shouldHideUrl = useCallback(
    (url: string) => shouldHideQuitterCompatLink(url, hideLinkOptions),
    [hideLinkOptions]
  );
  const richCanCollapse =
    hasRichPostText && visibleRichText.length > COLLAPSE_TEXT_OVER;
  const richTextRef = useRef<HTMLDivElement | null>(null);
  const [richTextTall, setRichTextTall] = useState(false);
  // Before it paints, so long text doesn't show whole and then jump. The
  // width can change what fits, so look again on a resize.
  useLayoutEffect(() => {
    const text = richTextRef.current;
    if (!richCanCollapse || !text) {
      setRichTextTall(false);
      return;
    }
    const check = () => setRichTextTall(text.offsetHeight > COLLAPSE_RICH_OVER);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(text);
    return () => observer.disconnect();
  }, [richCanCollapse, postRichText]);
  const needsShowMore = hasRichPostText
    ? richCanCollapse && richTextTall
    : embedParts.before.length > COLLAPSE_TEXT_OVER;
  // Folded, a post shows the start of its text and nothing written further
  // down: text under its cards waits for Show more too, so Show more never
  // sits in the middle of the post.
  const textFolded = needsShowMore && !isExpanded;
  const hasLeadText = hasRichPostText
    ? visibleRichText.length > 0
    : embedParts.before.length > 0;
  const continuationText = (html: string) => (
    <Box sx={{ mt: 1 }}>
      <RichPostText
        html={html}
        onHashtagClick={handleHashtagClick}
        onMentionClick={handleMentionClick}
        onLinkClick={handleLinkClick}
        onLinkContextMenu={handleLinkContextMenu}
        onQortalLinkClick={handleQortalLinkClick}
        shouldHideUrl={shouldHideUrl}
      />
    </Box>
  );
  // What the author wrote under one card. Formatted text is counted from the
  // end: a post from before text could go between cards has only the last.
  const richCardGaps = hasRichAfterText
    ? splitRichCardGaps(postRichTextAfter)
    : [];
  const textUnderCard = (index: number) => {
    if (textFolded) return null;
    const rich =
      richCardGaps[richCardGaps.length - (embedParts.under.length - index)];
    if (rich !== undefined) {
      return visibleRichPostText(rich, hideLinkOptions)
        ? continuationText(rich)
        : null;
    }
    const plain = embedParts.under[index];
    if (!plain) return null;
    // Already in the formatted text above, as in a post pasted whole.
    if (hasRichPostText && richTextHolds(postRichText, plain)) return null;
    return continuationText(continuationHtml(plain));
  };

  // Fetch video metadata for new format videos
  // Use decrypted videos if available, otherwise use original post videos
  // A Rev post's videos play as Revs, so they get no player of their own.
  const storedVideos = activeDecrypted?.videos || post.data?.videos;
  const videosToFetch = useMemo(
    () =>
      revItems.length
        ? storedVideos?.filter((video) => video?.source !== 'rev')
        : storedVideos,
    [revItems.length, storedVideos]
  );
  // Words alone, stored on the chain, show a quarter larger. Anything else
  // in the post (photos, videos, GIFs, files, a poll, Revs, a card or a
  // quote) keeps them normal size. See utils/onChainText.
  const onChainWords = useMemo(
    () =>
      !imageSources.length &&
      !storedVideos?.length &&
      !displayGifs.length &&
      !displayAttachments.length &&
      !revItems.length &&
      !postCardUrls.length &&
      !isValidPoll(activeDecrypted?.poll || post.data?.poll) &&
      !findTorqPostLinks(postBodyText).some(
        (link) => !isPlainQortalLink(link.url, postPlainLinks)
      ) &&
      postStoredOnChain(post),
    [
      activeDecrypted?.poll,
      displayAttachments.length,
      displayGifs.length,
      imageSources.length,
      post,
      postBodyText,
      postCardUrls.length,
      postPlainLinks,
      revItems.length,
      storedVideos?.length,
    ]
  );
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

  const compactLayout = useMaxWidth('(max-width: 1000px)');
  const avatarName =
    isRepost && originalPostAuthor
      ? originalPostAuthor
      : post.qortalMetadata.name;
  // No picture for a name that never published one: its initial shows.
  const avatarSrc = useAvatarSrc(avatarName);
  const avatarImgProps = {
    onLoad: (event: React.SyntheticEvent<HTMLImageElement>) =>
      rememberLoadedAvatar(
        avatarName,
        event.currentTarget.currentSrc,
        event.currentTarget
      ),
    onError: () => void confirmAvatarMissing(avatarName),
  };
  // An avatar with a Rev ring plays their Revs; otherwise it opens the profile.
  const revRing = useRevRing(avatarName);
  const handleAvatarClick = (event: React.MouseEvent) => {
    if (revRing.ring && revRing.open(revOriginOf(event.currentTarget))) {
      event.stopPropagation();
      return;
    }
    handleUserClick(event);
  };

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
          metadataName: video.metadataName,
          metadataIdentifier: video.metadataIdentifier,
          key: video.key,
          iv: video.iv,
          mimeType: video.mimeType,
          display: video.display,
        }))),
  ];

  const pictureMedia = allMedia.filter(
    (media): media is Extract<(typeof allMedia)[number], { type: 'image' }> =>
      media.type === 'image' && Boolean(media.url)
  );
  const videoMedia = allMedia.filter((media) => media.type === 'video');
  const replyAuthorLeads = Boolean(post.data?.location) && !isReplyInThread;

  // Each thing under the text, for the order the author put them in.
  const renderPostBlock = (block: PostBlock): ReactNode => {
    switch (block.kind) {
      case 'card':
        return (
          <>
            <CardEmbed
              url={postCardUrls[block.index]}
              plainLinks={postPlainLinks}
              withQshareShares={withQshareShares}
              onUserClick={onUserClick}
            />
            {textUnderCard(block.index)}
          </>
        );
      case 'quote':
        return (
          <QuotedPostEmbeds
            source={postBodyText}
            plainLinks={activeDecrypted?.plainLinks || post.data?.plainLinks}
            excludeName={originalPostAuthor}
            excludeIdentifier={
              isRepost
                ? post.data.repostMetadata?.originalPostIdentifier ||
                  post.qortalMetadata.identifier
                : post.qortalMetadata.identifier
            }
            onOpen={onClick}
          />
        );
      case 'gifs':
        return (
          <PostGifEmbeds
            gifs={displayGifs}
            onOpen={(index) => setSelectedGifIndex(index)}
          />
        );
      case 'audio':
        return (
          <PostAttachments
            attachments={hasLayout ? audioAttachments : fileAttachments}
          />
        );
      case 'files':
        // A post without a layout shows its files with its audio, and its
        // video files with its video.
        if (!hasLayout) return null;
        return (
          <>
            <PostAttachments attachments={documentAttachments} />
            {videoAttachments.length > 0 && (
              <VideoStack
                data-post-attachments
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
              >
                {videoAttachments.map((attachment) => (
                  <AttachmentVideo
                    key={attachmentKey(attachment)}
                    attachment={attachment}
                    post={backgroundVideoPostContext(
                      post,
                      activeDecrypted?.text || post.data?.text
                    )}
                  />
                ))}
              </VideoStack>
            )}
          </>
        );
      case 'poll':
        return (
          <>
            {isValidPoll(activeDecrypted?.poll || post.data?.poll) && (
              <PostPoll
                postId={
                  isRepost
                    ? post.data.repostMetadata?.originalPostIdentifier ||
                      post.qortalMetadata.identifier
                    : post.qortalMetadata.identifier
                }
                poll={activeDecrypted?.poll || post.data.poll!}
                isAuthor={auth?.name === originalPostAuthor}
                shouldFetch={isVisible}
                groupId={post.data?.groupId}
                onUserClick={onUserClick}
              />
            )}
          </>
        );
      case 'photos':
        return (
          <>
            {pictureMedia.length > 0 && (
              <MediaContainer
                data-post-attachments
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <MediaGrid count={pictureMedia.length}>
                  {pictureMedia.map((media, index) => (
                    <LazyImage
                      key={index}
                      src={media.url}
                      alt={`Media ${index + 1}`}
                      minHeight={mediaCellMinHeight(pictureMedia.length)}
                      showCropHint={pictureMedia.length === 1}
                      onClick={(e) => handleImageClick(e, index)}
                      onLongPress={(image) =>
                        handlePhotoLongPress(index, image)
                      }
                    />
                  ))}
                </MediaGrid>
              </MediaContainer>
            )}
          </>
        );
      case 'video':
        return (
          <>
            {(videoSkeletons.length > 0 ||
              videoMedia.length > 0 ||
              stackedVideoAttachments.length > 0) && (
              <VideoStack
                data-post-attachments
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
                onTouchStart={(event) => event.stopPropagation()}
              >
                {videoSkeletons.map((media) => (
                  <VideoSkeletonContainer key={`skeleton-${media.index}`}>
                    <VideoSkeletonContent>
                      <Skeleton
                        variant="rectangular"
                        width="100%"
                        height="100%"
                        animation="wave"
                        sx={{
                          position: 'absolute',
                          inset: 0,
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
                ))}
                {videoMedia.map((media) => {
                  const reference = media.metadata?.videoReference;
                  if (!reference) return null;
                  const title =
                    media.metadata?.title ||
                    media.metadata?.filename ||
                    'Video';
                  const encryption =
                    media.key && media.iv
                      ? {
                          encryptionType: 'streamed-v1' as const,
                          iv: media.iv,
                          key: media.key,
                          mimeType: media.mimeType || 'video/mp4',
                        }
                      : undefined;
                  const playbackPost = backgroundVideoPostContext(
                    post,
                    activeDecrypted?.text || post.data?.text
                  );
                  const card = subscreenCardForVideo(
                    postBodyText,
                    {
                      name: media.metadataName,
                      identifier: media.metadataIdentifier,
                    },
                    {
                      plainLinks:
                        activeDecrypted?.plainLinks || post.data?.plainLinks,
                      videoCount: videoMedia.length,
                    }
                  );
                  const titleLink = card ? subscreenTitleLink(card.url) : null;
                  if (titleLink) {
                    return (
                      <QTubeTitleCard
                        key={`subscreen-${titleLink.url}`}
                        link={titleLink}
                        playback={{
                          resource: reference,
                          poster: media.metadata?.videoImage,
                          filename: media.metadata?.filename,
                          encryption,
                          post: playbackPost,
                        }}
                      />
                    );
                  }
                  if (
                    (media.display === 'card' || card) &&
                    media.metadata
                  ) {
                    return (
                      <QTubeVideoCard
                        key={`qtube-${media.metadataName}-${media.metadataIdentifier}`}
                        channel={media.metadataName}
                        metadataIdentifier={media.metadataIdentifier}
                        metadata={media.metadata}
                        encryption={encryption}
                        post={playbackPost}
                        link={findQTubeVideoLink(postBodyText, {
                          name: media.metadataName,
                          identifier: media.metadataIdentifier,
                        })}
                      />
                    );
                  }
                  return (
                    <InlinePostVideo
                      key={`${reference.name}-${reference.identifier}`}
                      title={title}
                      poster={media.metadata?.videoImage}
                      filename={media.metadata?.filename}
                      resource={reference}
                      post={playbackPost}
                      encryption={encryption}
                      startAt={readQTubeStartTime(
                        findQTubeVideoLink(postBodyText, {
                          name: media.metadataName,
                          identifier: media.metadataIdentifier,
                        })
                      )}
                    />
                  );
                })}
                {stackedVideoAttachments.map((attachment) => (
                  <AttachmentVideo
                    key={attachmentKey(attachment)}
                    attachment={attachment}
                    post={backgroundVideoPostContext(
                      post,
                      activeDecrypted?.text || post.data?.text
                    )}
                  />
                ))}
              </VideoStack>
            )}
          </>
        );
    }
  };

  return (
    <PostThreadContext.Provider value={carriedSubject || null}>
    <PostContainer
      ref={postRef}
      data-torq-post-card=""
      data-torq-post-id={post.qortalMetadata.identifier || undefined}
      data-feed-anchor={feedAnchor || undefined}
      onPointerDown={handlePostPointerDown}
      onClick={handlePostClick}
      data-superliked={superLiked ? '' : undefined}
      data-superlike-reply={
        superLikeReply || broughtSuperLike ? '' : undefined
      }
      data-tip-reply={commentTip?.state === 'ok' ? '' : undefined}
      data-superlike-shine={superLiked && superLikeShine ? '' : undefined}
      data-rev-post={revItems.length ? '' : undefined}
      $inThread={isReplyInThread}
      $wide={wide}
      $threadDepth={threadDepth}
      $threadTint={threadTint}
    >
      {revItems.length ? (
        <RevPostRibbon
          items={revItems}
          sharedAt={post.qortalMetadata.created || post.data?.timestamp || 0}
        />
      ) : null}
      <DesktopAvatar>
        <StyledAvatar
          src={compactLayout ? undefined : avatarSrc}
          alt={`${avatarName} avatar`}
          imgProps={avatarImgProps}
          onClick={handleAvatarClick}
          data-post-control=""
          data-rev-ring={revRing.ring}
          sx={{ cursor: onUserClick || revRing.ring ? 'pointer' : 'default' }}
        >
          {avatarName[0]}
        </StyledAvatar>
      </DesktopAvatar>
      <PostContent $replyLead={replyAuthorLeads}>
        {/* Mobile Header - Avatar inline with username */}
        <MobilePostHeader $replyLead={replyAuthorLeads}>
          <StyledAvatar
            src={compactLayout ? avatarSrc : undefined}
            alt={`${avatarName} avatar`}
            imgProps={avatarImgProps}
            onClick={handleAvatarClick}
            data-post-control=""
            data-rev-ring={revRing.ring}
            sx={{ cursor: onUserClick || revRing.ring ? 'pointer' : 'default' }}
          >
            {avatarName[0]}
          </StyledAvatar>
          <MobileHeaderContent>
            <Typography
              variant="body1"
              fontWeight={700}
              onClick={handleUserClick}
              data-post-control=""
              data-author-name=""
              sx={{
                cursor: onUserClick ? 'pointer' : 'default',
                '&:hover': onUserClick ? { textDecoration: 'underline' } : {},
                wordBreak: 'break-word',
                overflowWrap: 'break-word',
                minWidth: 0,
                width: 'fit-content',
                maxWidth: '100%',
                alignSelf: 'flex-start',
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
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                minWidth: 0,
              }}
            >
              {replyPollChoice ? (
                <PollChoiceMark text={replyPollChoice} />
              ) : null}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  minWidth: 0,
                  flexWrap: 'wrap',
                }}
              >
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    fontSize: '14px',
                  }}
                >
                  {formatTimestamp(post.qortalMetadata.created)}
                </Typography>
                {writtenIn ? (
                  <WrittenInLabel
                    app={writtenIn}
                    link={writtenInLink}
                    onOpen={handleQortalLinkClick}
                  />
                ) : null}
                <EditHistoryButton
                  created={post.qortalMetadata.created}
                  updated={post.qortalMetadata.updated}
                  name={post.qortalMetadata.name}
                  identifier={post.qortalMetadata.identifier}
                  text={activeDecrypted?.text || post.data?.text || ''}
                  images={activeDecrypted?.images || post.data?.images}
                  videos={activeDecrypted?.videos || post.data?.videos}
                  gifs={activeDecrypted?.gifs || post.data?.gifs}
                  attachments={
                    activeDecrypted?.attachments || post.data?.attachments
                  }
                />
              </Box>
              {encryptedBadge}
            </Box>
          </MobileHeaderContent>
          {(isBookmarked || isOwnPost || showOtherUserMenu) && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                // Keeps the ⋯ button's larger touch target off the folder
                // button, as the desktop header's gap does.
                gap: 1,
                marginLeft: 'auto',
                flexShrink: 0,
              }}
            >
              {renderFolderPicker()}
              {isOwnPost ? (
                <MenuButton
                  size="small"
                  onClick={handleMenuClick}
                  aria-label="Post actions"
                  aria-controls={menuOpen ? 'post-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={menuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </MenuButton>
              ) : showOtherUserMenu ? (
                <MenuButton
                  size="small"
                  onClick={handleBlockMenuClick}
                  aria-label="More options"
                  aria-controls={blockMenuOpen ? 'block-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={blockMenuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </MenuButton>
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
        {post.data?.location && !isReplyInThread && (
          <ReplyingToIndicator
            $static={isReplyInThread}
            data-post-control=""
            onClick={
              isReplyInThread
                ? (event) => event.stopPropagation()
                : handleReplyToClick
            }
          >
            <ReplyRoundedIcon
              aria-hidden
              sx={{ fontSize: 16, transform: 'scaleX(-1)' }}
            />
            <Typography variant="caption" sx={{ fontWeight: 500 }}>
              {replyToName ? (
                <>
                  Replying to{' '}
                  {/* With their picture, as in posts' text; the name opens
                      their profile, the rest of the line the post. */}
                  <InlineMention
                    name={replyToName}
                    onClick={
                      onUserClick
                        ? (event) => {
                            event.stopPropagation();
                            onUserClick(replyToName);
                          }
                        : undefined
                    }
                  />
                </>
              ) : (
                'Replying to a post'
              )}
            </Typography>
          </ReplyingToIndicator>
        )}
        {!isReplyInThread &&
          !parentShownAbove &&
          post.data?.location &&
          isLoadingParent && (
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
        {!isReplyInThread &&
          !parentShownAbove &&
          post.data?.location &&
          parentPost && (
          <ParentPostContainer
            data-testid="parent-post"
            data-post-control=""
            onClick={handleParentPostClick}
          >
            <WithRevRing name={parentPost.qortalMetadata.name}>
              <StyledAvatar
                src={parentAvatar}
                imgProps={{
                  onError: () =>
                    void confirmAvatarMissing(parentPost.qortalMetadata.name),
                }}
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
            </WithRevRing>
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
              {parentVisibleText && (
                <ParentPostText>
                  {appLinksAsNames(parentVisibleText).replace(
                    /@\{([^}]+)\}/g,
                    '@$1'
                  )}
                </ParentPostText>
              )}
              {parentFileAttachments.length > 0 && (
                <PostAttachments attachments={parentFileAttachments} compact />
              )}
              <QuotedPostMedia
                imageUrls={parentImageUrls}
                gifs={parentGifs}
                videos={parentPost.data?.videos}
                attachmentVideos={parentVideoAttachments}
                groupId={parentPost.data?.groupId}
                post={backgroundVideoPostContext(parentPost)}
              />
            </ParentPostContent>
          </ParentPostContainer>
        )}
        <PostHeader $replyLead={replyAuthorLeads} data-post-author="">
          <UserInfo>
            <Typography
              variant="body1"
              fontWeight={700}
              onClick={handleUserClick}
              data-post-control=""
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
            {replyPollChoice ? <PollChoiceMark text={replyPollChoice} /> : null}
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
            {writtenIn ? (
              <WrittenInLabel
                app={writtenIn}
                link={writtenInLink}
                onOpen={handleQortalLinkClick}
              />
            ) : null}
            <EditHistoryButton
              created={post.qortalMetadata.created}
              updated={post.qortalMetadata.updated}
              name={post.qortalMetadata.name}
              identifier={post.qortalMetadata.identifier}
              text={activeDecrypted?.text || post.data?.text || ''}
              images={activeDecrypted?.images || post.data?.images}
              videos={activeDecrypted?.videos || post.data?.videos}
              gifs={activeDecrypted?.gifs || post.data?.gifs}
              attachments={
                activeDecrypted?.attachments || post.data?.attachments
              }
            />
          </UserInfo>
          {encryptedBadge}
          {isOwnPost ? (
            <>
              {renderFolderPicker()}
              <MenuButton
                size="small"
                onClick={handleMenuClick}
                aria-label="Post actions"
                aria-controls={menuOpen ? 'post-menu' : undefined}
                aria-haspopup="true"
                aria-expanded={menuOpen ? 'true' : undefined}
              >
                <MoreHorizIcon fontSize="small" />
              </MenuButton>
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
                {canEditStandardReply ? (
                  <MenuItem
                    onClick={(event) => {
                      event.stopPropagation();
                      handleMenuClose();
                      setEditingStandardReply(true);
                    }}
                  >
                    <ListItemIcon>
                      <EditIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>Edit</ListItemText>
                  </MenuItem>
                ) : null}
                {canDeleteOwnStandardReply ? (
                  <MenuItem
                    onClick={(event) => {
                      event.stopPropagation();
                      handleMenuClose();
                      setConfirmStandardDelete(true);
                    }}
                    sx={{ color: 'error.main' }}
                  >
                    <ListItemIcon>
                      <DeleteIcon fontSize="small" color="error" />
                    </ListItemIcon>
                    <ListItemText>Delete</ListItemText>
                  </MenuItem>
                ) : null}
                {!isRepost && !isStandardComment && (
                  <MenuItem onClick={handleEdit}>
                    <ListItemIcon>
                      <EditIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>Edit</ListItemText>
                  </MenuItem>
                )}
                {!isStandardComment && (
                  <MenuItem onClick={handleDelete} sx={{ color: 'error.main' }}>
                    <ListItemIcon>
                      <DeleteIcon fontSize="small" color="error" />
                    </ListItemIcon>
                    <ListItemText>Delete</ListItemText>
                  </MenuItem>
                )}
              </Menu>
            </>
          ) : (
            showOtherUserMenu && (
              <>
                {renderFolderPicker()}
                <MenuButton
                  size="small"
                  onClick={handleBlockMenuClick}
                  aria-label="More options"
                  aria-controls={blockMenuOpen ? 'block-menu' : undefined}
                  aria-haspopup="true"
                  aria-expanded={blockMenuOpen ? 'true' : undefined}
                >
                  <MoreHorizIcon fontSize="small" />
                </MenuButton>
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
                    <MenuItem onClick={handleFollow}>
                      <ListItemIcon>
                        <PersonAddIcon fontSize="small" />
                      </ListItemIcon>
                      <ListItemText>Follow @{originalPostAuthor}</ListItemText>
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
                    <MenuItem
                      onClick={handleBlock}
                      sx={{ color: 'error.main' }}
                    >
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
              {lockedForMember
                ? "This post didn't open"
                : 'This post is encrypted'}
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{
                maxWidth: '480px',
                overflowWrap: 'anywhere',
                textAlign: 'center',
                width: '100%',
              }}
            >
              {lockedForMember
                ? groupKeyPendingMessage(
                    knownEncryptedGroupName || encryptedGroupName
                  )
                : isSubscriptionGroup
                  ? subscriberOnlyMessage(
                      originalPostAuthor,
                      knownEncryptedGroupName || encryptedGroupName
                    )
                  : groupMembersOnlyMessage(
                      knownEncryptedGroupName || encryptedGroupName
                    )}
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
                      ) : type === 'audio' ? (
                        <>
                          <AudioFileIcon sx={{ fontSize: 16 }} />
                          <span>Audio</span>
                        </>
                      ) : type === 'file' ? (
                        <>
                          <AttachFileIcon sx={{ fontSize: 16 }} />
                          <span>File</span>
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
          (activeDecrypted && !decryptionFailed)) && (
          <>
            {superLikeReply ? (
              <SuperLikeReplyBadge
                mark={superLikeReply}
                recipient={superLikeParent?.name || ''}
              />
            ) : broughtSuperLike ? (
              <SuperLikeReplyBadge
                mark={{
                  name: post.qortalMetadata.name,
                  emoji: QTUBE_SUPERLIKE_EMOJI,
                  amount: broughtSuperLike.amount,
                }}
                recipient={broughtSuperLike.to}
              />
            ) : null}
            {commentTip ? (
              <Box sx={{ alignSelf: 'flex-start', mb: 0.75, mt: 0.25 }}>
                <TipBadge
                  amount={commentTip.amount}
                  state={commentTip.state}
                  publisher={
                    (post.data as { tip?: { publisher?: string } } | undefined)
                      ?.tip?.publisher
                  }
                />
              </Box>
            ) : null}
            {canDeleteOwnStandardReply ? (
              // The dialog's clicks would reach the card and open the post.
              <span
                style={{ display: 'contents' }}
                onClick={(event) => event.stopPropagation()}
              >
                <ConfirmDialog
                  open={confirmStandardDelete}
                  title="Delete this reply?"
                  message="It is removed from the conversation in every app, Q-Tube too. Answers to it stay."
                  confirmText="Delete"
                  initialFocus="cancel"
                  onCancel={() => setConfirmStandardDelete(false)}
                  onConfirm={deleteOwnStandardReply}
                />
              </span>
            ) : null}
            {editingStandardReply ? (
              <StandardReplyEditor
                name={post.qortalMetadata.name}
                identifier={post.qortalMetadata.identifier}
                superLike={Boolean(broughtSuperLike)}
                onDone={finishStandardReplyEdit}
              />
            ) : null}
            {!editingStandardReply &&
              (hasLeadText || needsShowMore) &&
              (hasRichPostText ? (
                <Box
                  sx={{
                    mb: displayAttachments.length ? 0.5 : 1,
                    fontSize: onChainWords
                      ? (theme) =>
                          onChainFontSize(theme.typography.body1.fontSize)
                      : undefined,
                  }}
                >
                  <Box
                    sx={{
                      maxHeight:
                        !isExpanded && needsShowMore
                          ? COLLAPSED_RICH_HEIGHT
                          : 'none',
                      overflow: 'hidden',
                    }}
                  >
                    <div ref={richTextRef}>
                      <RichPostText
                        html={postRichText}
                        onHashtagClick={handleHashtagClick}
                        onMentionClick={handleMentionClick}
                        onLinkClick={handleLinkClick}
                        onLinkContextMenu={handleLinkContextMenu}
                        onQortalLinkClick={handleQortalLinkClick}
                        shouldHideUrl={shouldHideUrl}
                      />
                    </div>
                  </Box>
                  {needsShowMore && (
                    <ShowMoreButton
                      data-post-control=""
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={handleShowMoreClick}
                    >
                      {isExpanded ? 'Show less' : 'Show more'}
                    </ShowMoreButton>
                  )}
                </Box>
              ) : (
                <Typography
                  variant="body1"
                  sx={{
                    mb: displayAttachments.length ? 0.5 : 1,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    fontSize: onChainWords
                      ? (theme) =>
                          onChainFontSize(theme.typography.body1.fontSize)
                      : undefined,
                  }}
                >
                  {renderTextWithHashtags}
                  {needsShowMore && (
                    <>
                      {!isExpanded && '... '}
                      <ShowMoreButton
                        data-post-control=""
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={handleShowMoreClick}
                      >
                        {isExpanded ? 'Show less' : 'Show more'}
                      </ShowMoreButton>
                    </>
                  )}
                </Typography>
              ))}

            {!postCardUrls.length &&
            visibleAfterText &&
            !textFolded &&
            !(
              hasRichPostText &&
              !hasRichAfterText &&
              richTextHolds(postRichText, embedParts.after)
            )
              ? continuationText(
                  hasRichAfterText
                    ? postRichTextAfter
                    : continuationHtml(embedParts.after)
                )
              : null}
            {revItems.length ? <RevPostBlock items={revItems} /> : null}
            {postBlocks.map((block) => (
              <Fragment
                key={
                  block.kind === 'card'
                    ? `card-${postCardUrls[block.index]}`
                    : block.kind
                }
              >
                {renderPostBlock(block)}
              </Fragment>
            ))}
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
                count={shownReplyCount}
                users={replyUsers}
                isLoading={isLoadingReplies && shownReplyCount === 0}
                comments={replyCommentsReady ? replyComments : null}
                commentsLoading={isLoadingReplyComments}
                showPreview={!isReplyInThread && !repliesBelow && !loneRev}
                alsoLiked={likers}
                alsoReposted={repostUsers}
                pollChoices={pollChoices}
                postAuthor={originalPostAuthor}
                ownNames={ownNames}
                superLikes={superLikeReplyMarks}
                onOpenChange={setReplyPeekOpen}
                onOpenThread={() => {
                  if (loneRev) {
                    openRevReplies(false);
                    return;
                  }
                  if (onOpenReply && isReplyInThread) {
                    openHoveredReply(
                      post.qortalMetadata.identifier,
                      post.qortalMetadata.name
                    );
                    return;
                  }
                  onClick(
                    post.qortalMetadata.identifier,
                    post.qortalMetadata.name
                  );
                }}
                onOpenComment={(comment) =>
                  openHoveredReply(comment.identifier, comment.userName)
                }
                onQuickReply={() => {
                  if (loneRev) openRevReplies(true);
                  else if (!cannotReply) {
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
                  // A Rev: a resting mouse lists its replies, a tap plays.
                  {...revRepliesHover.spot}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (loneRev) openRevReplies(true);
                    else if (!cannotReply) {
                      onReply(
                        post.qortalMetadata.identifier,
                        post.qortalMetadata.name,
                        post.data?.groupId // Pass groupId if this is an encrypted post
                      );
                    }
                  }}
                  sx={
                    cannotReply ? { opacity: 0.5, cursor: 'not-allowed' } : {}
                  }
                  disabled={cannotReply}
                  aria-label={
                    replyDraftWaiting ? 'Reply, your draft is kept' : undefined
                  }
                >
                  <ChatBubbleOutlineIcon fontSize="small" />
                  {replyDraftWaiting ? (
                    <DraftTab aria-hidden>Draft</DraftTab>
                  ) : null}
                </ActionButton>
              </ReactionUsers>
              {revRepliesHover.panel}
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
                  alsoLiked={likers}
                  alsoCommented={replyUsers}
                  onUserClick={onUserClick}
                  openOnPress={ownRepostPreview}
                >
                  <ActionButton
                    size="small"
                    aria-label={hasAlreadyReposted ? 'Unrepost' : 'Repost'}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isLoadingRepost || repostBusy) return;
                      if (hasAlreadyReposted) {
                        void unrepost(
                          post.qortalMetadata.identifier,
                          repostResource
                        );
                        return;
                      }
                      if (!cannotRepost) {
                        onRetweet(post.qortalMetadata.identifier, post);
                      }
                    }}
                    sx={
                      hasAlreadyReposted
                        ? { color: 'success.main' }
                        : (cannotRepost && !ownRepostPreview) ||
                            isLoadingRepost ||
                            repostBusy
                          ? { opacity: 0.5, cursor: 'not-allowed' }
                          : {}
                    }
                    disabled={
                      isLoadingRepost ||
                      repostBusy ||
                      (!hasAlreadyReposted && cannotRepost && !ownRepostPreview)
                    }
                  >
                    <RepeatIcon
                      fontSize="small"
                      sx={
                        repostRelease
                          ? {
                              '@keyframes torqRepostRelease': {
                                '0%': { opacity: 1, transform: 'scale(1)' },
                                '100%': {
                                  opacity: 0.35,
                                  transform: 'scale(0.82)',
                                },
                              },
                              animation: 'torqRepostRelease 280ms ease',
                            }
                          : undefined
                      }
                    />
                  </ActionButton>
                </ReactionUsers>
              </ActionGroup>
            )}

            <ActionGroup>
              <LikedBy
                count={likeCount}
                likers={likers}
                isLoading={isLoadingLikers}
                accent={showLiked}
                alsoReposted={repostUsers}
                alsoCommented={replyUsers}
                onUserClick={onUserClick}
                openOnPress={ownLikePreview}
              >
                <ActionButton
                  size="small"
                  aria-label="Like"
                  aria-pressed={showLiked}
                  aria-busy={likePending || undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    // For reposts, like the original post instead
                    pressLike();
                  }}
                  sx={
                    showLiked
                      ? {
                          color: 'error.main',
                          opacity: 1,
                          '&.Mui-disabled': {
                            color: 'error.main',
                            opacity: 1,
                          },
                        }
                      : cannotLike && !ownLikePreview
                        ? { opacity: 0.5, cursor: 'not-allowed' }
                        : {}
                  }
                  disabled={cannotLike && !ownLikePreview}
                >
                  <LikeHeart
                    liked={showLiked}
                    burst={hasLiked ? likeBurst : 0}
                    pending={likePending || qtube.liking}
                  />
                </ActionButton>
              </LikedBy>
              {canSuperLike ? (
                <SuperLikeButton
                  shown={showSuperLikeButton}
                  active={viewerSuperLiked}
                  onClick={startSuperLike}
                />
              ) : null}
            </ActionGroup>

            <ActionGroup>
              <ActionButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  const parent = readReplyLocation(post.data);
                  onShare(
                    post.qortalMetadata.identifier,
                    post.qortalMetadata.name,
                    parent?.identifier,
                    parent?.name
                  );
                }}
              >
                <ShareIcon fontSize="small" />
              </ActionButton>
            </ActionGroup>
          </PostActions>
        )}

        {superLiked ? (
          <SuperLikers
            supporters={supporters}
            total={supportersTotal}
            onUserClick={onUserClick}
          />
        ) : null}
      </PostContent>

      {superLikeUsed && canSuperLike ? (
        // Its own file: the post stays as it is until the dialog can open.
        <Suspense fallback={null}>
          <SuperLikeDialog
            open={superLikeOpen}
            target={{
              postId: likeIdentifier,
              author: originalPostAuthor,
              snippet: (post.data?.text || '')
                .replace(/\s+/g, ' ')
                .slice(0, 120),
              isReply: Boolean(readReplyLocation(post.data)),
              isRev: Boolean(loneRev),
            }}
            onClose={() => setSuperLikeOpen(false)}
          />
        </Suspense>
      ) : null}

      {carriedVideo && canSuperLike ? (
        <>
          <SuperLikeWhoDialog
            open={superLikeWhoOpen}
            channel={carriedVideo.channel}
            poster={originalPostAuthor}
            onChoose={chooseSuperLike}
            onClose={() => setSuperLikeWhoOpen(false)}
          />
          <QTubeSuperLikeDialog
            {...qtube.superLikeDialog}
            title={
              videoMedia.find(
                (media) =>
                  media.metadataIdentifier === carriedVideo.metadataIdentifier
              )?.metadata?.title || 'this video'
            }
          />
        </>
      ) : null}

      <ImageViewer
        open={selectedImageIndex !== null}
        images={imageUrls}
        index={selectedImageIndex ?? 0}
        authorName={avatarName}
        onClose={() => handleCloseImageViewer()}
        onIndexChange={setSelectedImageIndex}
      />

      <PostPhotoPeek
        peek={photoPeek}
        photos={imageUrls}
        authorName={avatarName}
        allowPosting={!post.data?.encryptedContent && !post.data?.groupId}
        onClose={closePhotoPeek}
        onOpenFull={setSelectedImageIndex}
        onShareLink={() => {
          const parent = readReplyLocation(post.data);
          onShare(
            post.qortalMetadata.identifier,
            post.qortalMetadata.name,
            parent?.identifier,
            parent?.name
          );
        }}
      />

      <ImageViewer
        open={selectedGifIndex !== null}
        images={displayGifs.map((gif) => libraryGifResourceUrl(gif))}
        index={selectedGifIndex ?? 0}
        authorName={avatarName}
        onClose={() => setSelectedGifIndex(null)}
        onIndexChange={setSelectedGifIndex}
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
            {subscriptionGroupName
              ? `${isSubscriptionGroup ? 'Subscription' : 'Private group'}: ${subscriptionGroupName}`
              : 'Encrypted Post'}
          </Typography>
        </Box>
      </Popover>
    </PostContainer>
    </PostThreadContext.Provider>
  );
}
