import {
  IconButton,
  Box,
  useTheme,
  LinearProgress,
  Select,
  Menu,
  MenuItem,
  ListSubheader,
  FormControl,
  alpha,
} from '@mui/material';
import { styled } from '@mui/system';
import { accentWash } from '../styles/theme/theme';
import ImageIcon from '@mui/icons-material/Image';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import EmojiEmotionsIcon from '@mui/icons-material/EmojiEmotions';
import TextFormatIcon from '@mui/icons-material/TextFormat';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import PublicIcon from '@mui/icons-material/Public';
import LockIcon from '@mui/icons-material/Lock';
import {
  lazy,
  Suspense,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { EmojiClickData, EmojiStyle, Theme } from 'emoji-picker-react';
import type { VideoMetadata as VideoMetadataType } from './VideoMetadataDialog';
import { useVideoMetadata } from '../hooks/useVideoMetadata';
import { fetchPost, MediaAttachment } from '../utils/postQdn';
import {
  ComposerVideoEmbed,
  uploadPreviewMetadata,
  type VideoDisplayChoice,
} from './ComposerVideoEmbed';
import { useMediaInfo } from '../hooks/useMediaInfo';
import { showError, showSuccess } from 'qapp-core';
import { recordError } from '../utils/errorLog';
import { useAtomValue } from 'jotai';
import {
  postableGroupIdsAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../state/global/profile';
import type { PrivateGroup } from '../utils/privateGroups';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useGroupKeyCheck } from '../hooks/useGroupKeyCheck';
import { holdElementAboveKeyboard } from '../utils/pageScroll';
import {
  popReplyComposer,
  pushReplyComposer,
} from '../utils/replyComposerFocus';
import { GroupAvatarImage } from './GroupAvatar';
import { suppressPostNavigation } from '../utils/textSelection';
import { MAX_POST_GIFS, MAX_POST_IMAGES } from '../constants/media';
import { GifImage } from './GifImage';
import { GifPicker } from './GifPicker';
import {
  createLibraryGifAttachment,
  findLibraryGifEmbeds,
  libraryGifKey,
  type LibraryGif,
} from '../utils/libraryGifs';
import {
  createQdnImageAttachment,
  findQdnImageEmbeds,
  qdnImageEmbedKey,
  qdnImageLabel,
} from '../utils/qdnImageEmbeds';
import { moveItem } from '../utils/mediaOrder';
import {
  fetchPastedVideoMetadata,
  findPastedVideoLink,
} from '../utils/embeddableVideoLinks';
import {
  findQTubeLinks,
  parseQTubeLink,
  qTubeAttachmentKey,
  qtubeVideoAppLink,
  removeUrlFromText,
} from '../utils/qtubeLinks';
import { followedUsersAtom } from '../state/global/follows';
import {
  elementToPlainText,
  getPlainTextOffset,
  charBeforeCaret,
  htmlToPlainText,
  insertPlainTextAtCursor,
  lockedPieceOf,
  setPlainTextCaret,
} from '../utils/contentEditableText';
import { useMentionSearch } from '../hooks/useMentionSearch';
import { useAppMentionSearch } from '../hooks/useAppMentionSearch';
import { useComposerChips } from '../hooks/useComposerChips';
import { useComposerUndo } from '../hooks/useComposerUndo';
import { shortcutMod } from '../utils/shortcutLabel';
import { composerChipHtml } from '../utils/composerChips';
import {
  appMentionLink,
  mentionRows,
  type AppMentionSuggestion,
} from '../utils/appMentions';
import { MentionAutocomplete } from './MentionAutocomplete';
import {
  COMPOSER_HASHTAG_MENU_ID,
  ComposerHashtagMenu,
} from './ComposerHashtagMenu';
import type { HashtagTrend } from '../utils/hashtagTrends';
import { mentionWordAfterCaret } from '../utils/mentionSearch';
import { QortalAvatar } from './QortalAvatar';
import { NewRevPlus } from './revs/NewRevPlus';
import { EmojiPickerLoader, preloadEmojiPicker } from './EmojiPickerLoader';
import { CardEmbed, cardEmbedUrls } from './CardEmbeds';
import {
  ComposerConversationContext,
  type ComposerConversationChoice,
} from '../hooks/usePostThread';
import type { CarriedConversation } from '../utils/postConversation';
import { ComposerBlocks, type ComposerBlockItem } from './ComposerBlocks';
import {
  arrangeComposerBlocks,
  cardOfBlock,
  composerBlocksFromLayout,
  moveComposerBlock,
  postLayoutFromComposer,
  rememberComposerBlocks,
  type PostBlockKind,
} from '../utils/postBlocks';
import { QTubeTitleCard } from './qtube/QTubeTitleCard';
import { subscreenTitleLink } from '../utils/qtubeShareLinks';
import {
  findSubscreenLinks,
  parseSubscreenLink,
} from '../utils/subscreenLinks';
import { PollComposer } from './PollComposer';
import PollIcon from '@mui/icons-material/Poll';
import { createAnonVoteKey, isAnonVoteKey } from '../utils/anonPoll';
import {
  createEmptyPollDraft,
  draftFromPoll,
  isAnonymousPoll,
  isValidPoll,
  normalizePoll,
  pollDraftProblem,
  pollEndsAt,
  pollVoterRules,
  pollWeighting,
  type PollDraftOption,
  type PollVoterRules,
  type PollWeighting,
  type PostPoll,
} from '../utils/polls';
import {
  appendLinkIfMissing,
  composeAroundCardEmbeds,
  extraTextWithoutPostLinks,
  findTorqPostLinks,
  isEmbeddableVideoLink,
  shouldPublishAsRepost,
  splitBetweenCardEmbeds,
  type TorqPostLink,
} from '../utils/quitterCompat';
import { findGroupJoinLinks } from '../utils/qortalGroupLinks';
import { chainLinkForPaste, findChainLinks } from '../utils/chainLinks';
import { findQortalAppOrWebsiteLinks } from '../utils/qortalAppLinks';
import { findQTubeChannelLinks } from '../utils/qtubeLinks';
import { findSubwireArticleLinks } from '../utils/subwireLinks';
import {
  followEditedPlainLinks,
  isPlainQortalLink,
  prunePlainQortalLinks,
  rememberPlainQortalLink,
} from '../utils/plainQortalLinks';
import {
  clearComposerDraft,
  type CardGap,
  hasComposerDraftContent,
  openComposerDraft,
  readComposerDraft,
  saveComposerDraft,
  type ComposerDraft,
} from '../utils/composerDrafts';
import {
  previewFromQuotedPost,
  QuotedPostCard,
  type QuotedPostPreview,
} from './QuotedPostEmbed';
import {
  FormatToolbar,
  type FormatCommand,
  type ListCommand,
} from './FormatToolbar';
import {
  AttachmentDetailsDialog,
  PublishFilesDialog,
  QdnAttachmentDialog,
} from './AttachmentDialog';
import {
  attachmentKey,
  buildAttachmentEmbed,
  createLinkedAttachmentMedia,
  createSharedThumbnailId,
  createUploadAttachmentMedia,
  fileWithName,
  filterPublishableFiles,
  findAttachmentRefsInText,
  findQTubeAlbumRefs,
  isVideoFile,
  resolveAttachmentInput,
} from '../utils/qdnAttachments';
import {
  HUB_VIDEO_ACCEPT,
  hubPlaybackMime,
  unsupportedHubVideoMessage,
  videoPublishFile,
} from '../utils/videoPlayback';
import {
  hydrateWebBuilderThumbnail,
  isWebBuilderFolderLink,
  resolveWebBuilderFolderFiles,
  webBuilderFileToAttachment,
  type WebBuilderFolderFile,
} from '../utils/webBuilderFolders';
import {
  ComposerAttachments,
  isComposerAudioFile,
} from './ComposerAttachments';
import { MediaContainer, MediaGrid, mediaCellMinHeight } from './PostMediaGrid';
import { RevPostBlock, RevPostRibbon } from './revs/RevPostBlock';
import type { RevPostItem } from '../utils/revPost';
import {
  clipboardImageFiles,
  clipboardImageSources,
  imageFileFromSource,
  imageSourcesIn,
  isImageFile,
  sniffedImageFiles,
  untypedClipboardFiles,
} from '../utils/pastedImages';

type FormatShortcut = FormatCommand | ListCommand;

function matchFormatShortcut(event: KeyboardEvent): FormatShortcut | null {
  if (event.isComposing) return null;
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;

  const code = event.code;
  const key = event.key.toLowerCase();

  if (!event.shiftKey && (code === 'KeyB' || key === 'b')) return 'bold';
  if (!event.shiftKey && (code === 'KeyI' || key === 'i')) return 'italic';
  if (!event.shiftKey && (code === 'KeyU' || key === 'u')) return 'underline';
  if (event.shiftKey && (code === 'Digit8' || key === '*' || key === '8')) {
    return 'disc';
  }
  if (event.shiftKey && (code === 'Minus' || key === '-' || key === '_')) {
    return 'dash';
  }
  if (event.shiftKey && (code === 'Digit7' || key === '&' || key === '7')) {
    return 'ol';
  }
  return null;
}
import {
  caretIsAtStartOfListItem,
  editorHasRichFormatting,
  getEditorFormatState,
  hasRichFormatting,
  insertNewListItem,
  markNearestList,
  joinRichCardGaps,
  plainTextToRichHtml,
  readComposerPublishPayload,
  splitRichCardGaps,
  removeTextFromEditor,
  hashtagQueryAtCaret,
  highlightCompletedHashtags,
  mentionQueryAtCaret,
  replaceHashtagAtCaret,
  replaceMentionQueryAtCursor,
  sanitizePostRichText,
  selectionIsInListItem,
  splitOutOfInlineFormats,
  unwrapListItemAtCaret,
  type EditorFormatState,
} from '../utils/postRichText';
import {
  clipboardToPostRichHtml,
  insertPostRichHtmlAtCursor,
} from '../utils/markdownToPostRichText';
import {
  postBodyFitsOnChain,
  textMayFitOnChain,
  type ReplyTarget,
} from '../utils/onChainText';

// The video details dialog carries the rich text editor (about 230 KB). It
// loads once a video is chosen.
const loadVideoMetadataDialog = () => import('./VideoMetadataDialog');

/** Drops the chosen video and says why, keeping the draft. */
function VideoMetadataDialogUnavailable({
  onCancel,
}: {
  onCancel: () => void;
}) {
  const cancelled = useRef(false);
  useEffect(() => {
    if (cancelled.current) return;
    cancelled.current = true;
    showError('Video details could not load. Reload Torq to add a video.');
    onCancel();
  }, [onCancel]);
  return null;
}

type VideoMetadataDialogProps = ComponentProps<
  typeof import('./VideoMetadataDialog').VideoMetadataDialog
>;
const VideoMetadataDialog = lazy<ComponentType<VideoMetadataDialogProps>>(() =>
  loadVideoMetadataDialog().then(
    (module) => ({ default: module.VideoMetadataDialog }),
    // A failed download, say after Torq was published again, must not take
    // the composer and its draft down with it.
    () => ({ default: VideoMetadataDialogUnavailable })
  )
);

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

// Holds your avatar and the + for a new Rev on its corner.
const AvatarSpot = styled('span')({
  position: 'relative',
  display: 'inline-flex',
  flexShrink: 0,
});

const DesktopAvatar = styled('div')(() => ({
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
  richText?: string;
  /** Formatting for the copy written under a card embed. */
  richTextAfter?: string;
  media: MediaAttachment[];
  groupId?: number; // Optional group ID for private posts
  poll?: PostPoll | null;
  quotedPost?: TorqPostLink | null;
  plainLinks?: string[];
  /** The order of what is under the text. See utils/postBlocks. */
  layout?: string[];
  /** Your own Revs, making this a Rev post. See utils/revPost. */
  revs?: RevPostItem[];
  /** A card's conversation the post brings in. See utils/postConversation. */
  conversation?: CarriedConversation | null;
}

const QTUBE_SHARE_KEY = 'torq-qtube-share-display';

/** How the author last chose to show a video: as a card unless they said not. */
function rememberedQTubeDisplay(): VideoDisplayChoice {
  try {
    return localStorage.getItem(QTUBE_SHARE_KEY) === 'video' ? 'video' : 'card';
  } catch {
    return 'card';
  }
}

function rememberQTubeDisplay(display: VideoDisplayChoice) {
  try {
    localStorage.setItem(QTUBE_SHARE_KEY, display);
  } catch {
    // Private mode or blocked storage: ask with the default next time.
  }
}

// Once per device: the tip on where words go once too long for the chain.
const CHAIN_TIP_KEY = 'torq-chain-text-tip';

function chainTipSeen(): boolean {
  try {
    return localStorage.getItem(CHAIN_TIP_KEY) === 'seen';
  } catch {
    // Blocked storage can't remember it, so it is never shown.
    return true;
  }
}

function rememberChainTipSeen() {
  try {
    localStorage.setItem(CHAIN_TIP_KEY, 'seen');
  } catch {
    // Blocked storage: chainTipSeen() says seen anyway.
  }
}

/** A video linked from Q-Tube, not uploaded here and not a Subscreen title. */
function isLinkedQTubeVideo(item: MediaAttachment): boolean {
  return Boolean(
    item.type === 'video' &&
      item.existingVideo &&
      item.existingVideo.source !== 'upload' &&
      item.sourceUrl &&
      !parseSubscreenLink(item.sourceUrl) &&
      parseQTubeLink(item.sourceUrl)
  );
}

/**
 * Whether a video can be a Q-Tube card: a linked Q-Tube video, or one
 * uploaded with a public post (Torq publishes those to Q-Tube). A group's
 * video is encrypted, so it is never on Q-Tube and stays the player.
 */
function canShowVideoCard(item: MediaAttachment, groupPost: boolean): boolean {
  if (groupPost || item.type !== 'video') return false;
  if (item.sourceUrl && parseSubscreenLink(item.sourceUrl)) return false;
  if (item.existingVideo) {
    return item.existingVideo.source === 'upload'
      ? !item.existingVideo.key
      : isLinkedQTubeVideo(item);
  }
  return Boolean(item.videoMetadata);
}

function videoDisplayOf(item: MediaAttachment): VideoDisplayChoice {
  const display = item.existingVideo
    ? item.existingVideo.display
    : item.videoDisplay;
  return display === 'card' ? 'card' : 'video';
}

function withVideoDisplay(
  item: MediaAttachment,
  display: VideoDisplayChoice
): MediaAttachment {
  if (item.existingVideo) {
    const { display: _previous, ...video } = item.existingVideo;
    return {
      ...item,
      existingVideo: display === 'card' ? { ...video, display: 'card' } : video,
    };
  }
  const { videoDisplay: _previous, ...upload } = item;
  return display === 'card' ? { ...upload, videoDisplay: 'card' } : upload;
}

const DiscardDraftButton = styled(IconButton)(({ theme }) => ({
  display: 'none',
  position: 'absolute',
  top: 6,
  right: 6,
  zIndex: 2,
  width: 28,
  height: 28,
  color: theme.palette.text.secondary,
  // On a computer it comes once there is something to discard.
  '&[data-has-draft="true"]': {
    display: 'inline-flex',
  },
  // On a phone it also closes the open composer, so it is always there.
  '@media (max-width: 1000px)': {
    display: 'inline-flex',
    top: 4,
    right: 4,
  },
}));

const NewPostContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  position: 'relative',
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
  // The create-post window scrolls as one sheet, so the draft can grow.
  '&[data-expanded="true"] .torq-composer-field': {
    maxHeight: 'none',
    overflowY: 'visible',
  },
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
    margin: theme.spacing(1.25, 1.25, 1),
    borderRadius: theme.spacing(2),
    gap: theme.spacing(1),
    // Simpler focus state on mobile
    '&:focus-within': {
      transform: 'none',
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 2px 8px rgba(0, 0, 0, 0.3)'
          : '0 2px 8px rgba(0, 0, 0, 0.06)',
    },
    // Idle: avatar and the prompt share one short row, tools stay hidden.
    '&[data-compact="true"]': {
      padding: '8px 14px',
    },
    '& .torq-composer-body': {
      display: 'grid',
      gridTemplateColumns: 'auto minmax(0, 1fr)',
      alignItems: 'start',
      columnGap: theme.spacing(1.25),
      rowGap: theme.spacing(1),
    },
    '& .torq-composer-avatar': {
      gridColumn: 1,
      gridRow: 1,
      marginBottom: 0,
    },
    '& .torq-composer-field-wrap': {
      gridColumn: 2,
      gridRow: 1,
      alignSelf: 'center',
    },
    '& .torq-composer-body > :not(.torq-composer-avatar):not(.torq-composer-field-wrap)':
      {
        gridColumn: '1 / -1',
      },
    '&[data-compact="true"] .torq-composer-body': {
      alignItems: 'center',
      rowGap: 0,
    },
    '&[data-compact="true"] .torq-composer-field': {
      minHeight: '36px',
      padding: 0,
      lineHeight: '36px',
    },
    '&[data-compact="true"] .torq-composer-actions': {
      display: 'none',
    },
    '&[data-compact="true"] .torq-composer-discard': {
      display: 'none',
    },
    '&:not([data-compact="true"]) .torq-composer-field': {
      paddingRight: 32,
    },
    '&[data-reply="true"]': {
      margin: '8px 4px 6px',
      padding: '10px 8px',
    },
    '&[data-reply="true"] .torq-composer-actions': {
      flexWrap: 'nowrap',
      gap: '4px',
    },
    '&[data-reply="true"] .torq-composer-tools': {
      flex: '1 1 auto',
      minWidth: 0,
      gap: '1px',
    },
    '&[data-reply="true"] .torq-composer-tools .MuiIconButton-root': {
      width: 36,
      height: 36,
      minWidth: 30,
      padding: 3,
      flexShrink: 1,
    },
    '&[data-reply="true"] .torq-composer-tools .MuiSvgIcon-root': {
      fontSize: 21,
    },
    '&[data-reply="true"] .torq-composer-tools [aria-label="Text formatting"] .MuiSvgIcon-root':
      {
        fontSize: 21,
        transform: 'translateY(1px) scale(1.02)',
      },
    '&[data-reply="true"] .torq-composer-post': {
      minHeight: 36,
      padding: '6px 12px',
      fontSize: '14px',
    },
  },
}));

const InputSection = styled('div')({
  flex: 1,
  minWidth: 0,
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
  flexWrap: 'nowrap',
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    paddingTop: theme.spacing(1),
    marginTop: theme.spacing(0.5),
    gap: theme.spacing(0.5),
    flexWrap: 'nowrap',
  },
}));

const MediaActions = styled('div')(() => ({
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  // Seven 34px buttons, 8px apart when there's room. In a narrower row, such
  // as the post window with its audience picker, the gaps close up.
  '@media (min-width: 1001px)': {
    flex: '0 100 286px',
    minWidth: 238,
    gap: 0,
    justifyContent: 'space-between',
  },
  '& .MuiSvgIcon-root': {
    fontSize: 24,
    display: 'block',
  },
  // TextFormat's "A" sits high in the viewBox; scale and drop it to the others.
  '& [aria-label="Text formatting"] .MuiSvgIcon-root': {
    fontSize: 24,
    transform: 'translateY(3px) scale(1.35)',
  },
  '& button': {
    transition: 'all 0.2s ease',
    '&:hover': {
      transform: 'scale(1.1) rotate(5deg)',
    },
  },
  // Mobile adjustments
  '@media (max-width: 1000px)': {
    gap: '2px',
    minWidth: 0,
    '& .MuiIconButton-root': {
      width: 30,
      height: 30,
      padding: 2,
    },
    '& .MuiSvgIcon-root': {
      fontSize: 18,
    },
    '& [aria-label="Text formatting"] .MuiSvgIcon-root': {
      fontSize: 18,
      transform: 'translateY(2px) scale(1.1)',
    },
    '& button:hover': {
      transform: 'none',
    },
  },
}));

const VisibilitySelector = styled(FormControl)(({ theme }) => ({
  minWidth: '120px',
  // A long group name gives way before the row runs out of room.
  '@media (min-width: 1001px)': {
    flexShrink: 1,
    maxWidth: 180,
    minWidth: 96,
  },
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
  // Mobile adjustments. Wide enough that the audience icon and the
  // expand chevron sit apart instead of stacking on each other.
  '@media (max-width: 1000px)': {
    minWidth: 64,
    width: 64,
    '& .MuiOutlinedInput-root': {
      fontSize: '13px',
      height: '34px',
    },
    '& .MuiSelect-select': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      minHeight: '0 !important',
      padding: '6px 28px 6px 8px !important',
    },
    '& .MuiSelect-icon': {
      right: 6,
      fontSize: 18,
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
      padding: '7px 12px',
      fontSize: '14px',
    },
  })
);

function GroupAudienceIcon({
  groupId,
  groupName,
  ownerName,
}: {
  groupId: number;
  groupName: string;
  ownerName?: string;
}) {
  return (
    <GroupAvatarImage
      ownerName={ownerName}
      groupId={groupId}
      alt={groupName || 'Encrypted group'}
      fallback={<LockIcon fontSize="small" />}
      sx={{
        borderRadius: '50%',
        display: 'block',
        flexShrink: 0,
        height: 20,
        objectFit: 'cover',
        width: 20,
      }}
    />
  );
}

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

// Tile labels and buttons sit above the media, whatever it layers inside.
const VideoMetadataOverlay = styled('div')(({ theme }) => ({
  position: 'absolute',
  zIndex: 1,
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

// Same box as a post photo (LazyImage), so the grid crops the same way.
const ComposerImageCell = styled('div', {
  shouldForwardProp: (prop) => prop !== '$dragging',
})<{ $dragging?: boolean }>(({ $dragging }) => ({
  position: 'relative',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
  backgroundColor: 'rgba(0, 0, 0, 0.05)',
  cursor: 'grab',
  opacity: $dragging ? 0.45 : 1,
}));

const ComposerImage = styled('img')({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const RemoveMediaButton = styled(IconButton)(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  top: theme.spacing(0.5),
  right: theme.spacing(0.5),
  backgroundColor: 'rgba(0, 0, 0, 0.75)',
  color: '#fff',
  padding: '6px',
}));

const ReorderBar = styled('div')(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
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

/** Which field a caret or a toolbar press belongs to: a number is a gap's id. */
type ComposerField = 'lead' | 'after' | number;

/**
 * Whether the caret in `editor` sits after an @name still being typed, such
 * as one pasted in after a link. Making the link a card now would redraw the
 * text, turning the unfinished name into a finished one or moving it under
 * the card, so the @ list could no longer swap it for the name picked. The
 * card waits for the pick instead.
 */
function typingMentionAtCaret(editor: HTMLElement | null): boolean {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!editor || !range || !editor.contains(range.startContainer)) {
    return false;
  }
  const query = mentionQueryAtCaret(editor);
  // A name typed without picking and then text running on past a link.
  return query !== null && !query.includes('qortal://');
}

/** The writing in every field at one moment: a step of undo and redo. */
interface ComposerWriting {
  text: string;
  html: string;
  afterText: string;
  afterHtml: string;
  cardGaps: CardGap[];
  /** Each field between cards as it stands, by the gap's id. */
  gapHtml: Record<number, string>;
  detachedEmbeds: string[];
  plainLinks: string[];
}

/** A field's HTML, without which @names the selection happens to cover. */
function fieldHtml(field: HTMLElement | null): string {
  return (field?.innerHTML ?? '').replace(/ data-in-selection=""/g, '');
}

function writingKey(writing: ComposerWriting): string {
  return JSON.stringify([
    writing.text,
    writing.html,
    writing.afterText,
    writing.afterHtml,
    writing.cardGaps.map((gap) => [gap.id, gap.text]),
    writing.gapHtml,
    writing.detachedEmbeds,
    writing.plainLinks,
  ]);
}

/** Ctrl+Enter or Cmd+Enter: post. */
function isPostShortcut(event: KeyboardEvent): boolean {
  return (
    event.key === 'Enter' &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.isComposing
  );
}

let lastCardGapId = 0;
function newCardGap(text = '', html?: string): CardGap {
  lastCardGapId += 1;
  return { id: lastCardGapId, text, ...(html ? { html } : {}) };
}

/** One piece of text and another, as one, keeping formatting if either has it. */
function joinGaps(first: CardGap, second: CardGap): CardGap {
  const text = [first.text.trim(), second.text.trim()]
    .filter(Boolean)
    .join('\n\n');
  if (!first.html && !second.html) return { ...first, text };
  const htmlOf = (gap: CardGap) => gap.html || plainTextToRichHtml(gap.text);
  const html = [first, second]
    .filter((gap) => gap.text.trim())
    .map(htmlOf)
    .join('<br><br>');
  return { ...first, text, html };
}

/**
 * The field for text between two cards. It keeps its own DOM, as the field
 * under the last card does, so formatting survives cards moving around it.
 */
function CardGapField({
  gap,
  formatText,
  register,
  onFocus,
  onInput,
  onPaste,
  onCaretMove,
  onKeyDown,
}: {
  gap: CardGap;
  formatText: (text: string) => string;
  register: (id: number, element: HTMLDivElement | null) => void;
  onFocus: () => void;
  onInput: (element: HTMLDivElement) => void;
  /** Keys for the @ list while it is open for this field. */
  onKeyDown: (event: React.KeyboardEvent) => void;
  onPaste: (event: React.ClipboardEvent<HTMLDivElement>) => void;
  onCaretMove: () => void;
}) {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  useComposerChips(fieldRef);
  useLayoutEffect(() => {
    if (fieldRef.current) {
      fieldRef.current.innerHTML = gap.html || formatText(gap.text);
    }
    // Only as it opens: from then on the field holds its own text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Text put in from outside, such as a card removed from next to it.
  useEffect(() => {
    const element = fieldRef.current;
    if (!element || document.activeElement === element) return;
    if (elementToPlainText(element) === gap.text) return;
    element.innerHTML = gap.html || formatText(gap.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gap.text, gap.html]);
  return (
    <StyledContentEditable
      className="torq-composer-field"
      ref={(element: HTMLDivElement | null) => {
        fieldRef.current = element;
        register(gap.id, element);
      }}
      contentEditable
      data-continuation="true"
      data-testid="composer-text-between-cards"
      data-placeholder="Write between the cards"
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onKeyUp={onCaretMove}
      onMouseUp={onCaretMove}
      onInput={(event) => onInput(event.currentTarget)}
      onPaste={onPaste}
      suppressContentEditableWarning
    />
  );
}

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
  // The picker paints its own; this is for its spinner and fallback list.
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.text.primary,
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
  transition: 'font-size 150ms ease',
  // Mobile optimizations
  '@media (max-width: 1000px)': {
    fontSize: '16px', // iOS requires 16px to prevent auto-zoom
    minHeight: '40px',
    maxHeight: '200px', // Smaller max height on mobile
    padding: '12px 0',
    // Smooth scrolling on mobile
    WebkitOverflowScrolling: 'touch',
  },
  // Words that would be stored on the chain show a quarter larger, and ease
  // back once they no longer fit. See utils/onChainText.
  '&[data-on-chain="true"]': {
    fontSize: '25px',
    '@media (max-width: 1000px)': {
      fontSize: '20px',
    },
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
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
  '&[data-continuation="true"]': {
    fontSize: '18px',
    minHeight: '36px',
    paddingBottom: '8px',
    paddingTop: '8px',
  },
  '& > div + div': {
    marginTop: '0.75em',
  },
  '& b, & strong': {
    fontWeight: 700,
  },
  '& i, & em': {
    fontStyle: 'italic',
  },
  '& u': {
    textDecoration: 'underline',
  },
  '& ul, & ol': {
    margin: '0.35em 0',
    paddingLeft: '1.35em',
    whiteSpace: 'normal',
  },
  '& ul': {
    listStyleType: 'disc',
  },
  '& ul[data-list="dash"]': {
    listStyleType: 'none',
    paddingLeft: '1.15em',
  },
  '& ul[data-list="dash"] > li': {
    position: 'relative',
  },
  '& ul[data-list="dash"] > li::before': {
    content: '"–"',
    position: 'absolute',
    left: '-1em',
  },
  '& li': {
    margin: '0.15em 0',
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
  // @names and picked apps, drawn as the post will show them (see
  // composerChips): the real text is hidden inside, the picture and the
  // shown name come from data attributes.
  '& .mention': {
    color: theme.palette.primary.main,
    fontWeight: 600,
  },
  '& .mention[contenteditable="false"], & .app-mention[contenteditable="false"]':
    {
      cursor: 'default',
      userSelect: 'all',
      whiteSpace: 'nowrap',
    },
  '& .app-mention': {
    backgroundColor: alpha(theme.palette.primary.main, 0.09),
    borderRadius: 6,
    color: theme.palette.primary.main,
    fontWeight: 650,
    padding: '0.08em 0.38em 0.08em 0.16em',
  },
  '& .chip-text': {
    display: 'none',
  },
  '& .mention[contenteditable="false"]::after, & .app-mention[contenteditable="false"]::after':
    {
      content: 'attr(data-label)',
    },
  // The picture: sized in em of its letter (0.62em), so 1.15em of the text.
  // overflow: hidden puts its baseline at its bottom edge, not at the
  // letter, so it sits on the line exactly where the post puts it.
  '& .mention[contenteditable="false"]::before, & .app-mention[contenteditable="false"]::before':
    {
      overflow: 'hidden',
      background: 'var(--chip-pic) center / cover no-repeat',
      borderRadius: '50%',
      color: 'transparent',
      content: 'attr(data-initial)',
      display: 'inline-block',
      fontSize: '0.62em',
      fontWeight: 800,
      height: '1.85em',
      lineHeight: '1.85em',
      marginRight: '0.36em',
      textAlign: 'center',
      verticalAlign: '-0.32em',
      width: '1.85em',
    },
  '& .app-mention[contenteditable="false"]::before': {
    borderRadius: '0.48em',
    marginRight: '0.45em',
  },
  '& .mention[data-no-pic]::before': {
    background: theme.palette.mode === 'dark' ? '#5c6670' : '#bdbdbd',
    color: '#fff',
  },
  // Inside a selection, as the text around them shows selected.
  '& [data-in-selection]': {
    backgroundColor: 'Highlight',
    color: 'HighlightText',
  },
  '& .app-mention[data-no-pic]::before': {
    background: alpha(theme.palette.primary.main, 0.28),
    color: theme.palette.primary.main,
  },
}));

interface NewPostInputProps {
  onPost?: (content: PostContent) => void | Promise<void>;
  placeholder?: string;
  userAvatar?: string;
  userName?: string;
  /** Leave out the avatar (Home's Rev row already shows it). */
  hideAvatar?: boolean;
  /**
   * A + on your avatar for a new Rev: Home's, while the Rev heads are off in
   * Settings and the Revs row isn't there to start one.
   */
  newRevPlus?: boolean;
  isPublishing?: boolean;
  initialText?: string;
  initialRichText?: string;
  initialRichTextAfter?: string;
  initialMedia?: MediaAttachment[];
  initialPoll?: PostPoll;
  initialPlainLinks?: string[];
  /** The saved order of a post opened to edit. */
  initialLayout?: string[];
  /**
   * Cards a new post starts with and no text, such as a Rev shared to the
   * feed. Each is a link the post carries, shown as its card.
   */
  initialCards?: string[];
  /** A post a new post starts by quoting, as Repost's Quote opens it. */
  initialQuotedPost?: TorqPostLink | null;
  /**
   * Your own Revs a new post shares, or the Revs of a Rev post opened to
   * edit (which stay as they are). The post is then a Rev post: words only.
   */
  initialRevs?: RevPostItem[];
  isEditing?: boolean;
  editingPostGroupId?: number; // Group ID of the post being edited (for encrypted posts)
  replyingToGroupId?: number; // Group ID of the post being replied to (for encrypted replies)
  /** A new post starts encrypted to this private group, as its page opens it. */
  initialGroupId?: number;
  isReplying?: boolean; // Whether this is a reply to any post (public or encrypted)
  onFocusChange?: (isFocused: boolean) => void; // Callback when input focus changes
  /** Phone create-post screen: show the image, GIF, and video actions immediately. */
  expanded?: boolean;
  /**
   * Where this composer keeps its draft, so closing it (often by mistake)
   * keeps what was written for the next time it opens. Not for edits, or a
   * composer opened with content of its own.
   */
  draftKey?: string;
  /**
   * The post a reply answers. A reply's body names it, so without it a
   * reply's words never show the larger size for the chain.
   */
  replyTo?: ReplyTarget;
}

/**
 * Links that stay without a card in the post box: those kept as text, and an
 * album's, which is replaced by its songs once they are found.
 */
function linksWithoutCard(text: string, plainLinks: string[]): string[] {
  return [...plainLinks, ...findQTubeAlbumRefs(text).map((ref) => ref.url)];
}

export function NewPostInput({
  onPost = () => {},
  placeholder = "What's happening?",
  userAvatar,
  userName = 'User',
  hideAvatar = false,
  newRevPlus = false,
  isPublishing = false,
  initialText = '',
  initialRichText,
  initialRichTextAfter,
  initialMedia = [],
  initialPoll,
  initialPlainLinks = [],
  initialLayout,
  initialCards,
  initialQuotedPost = null,
  initialRevs,
  isEditing = false,
  editingPostGroupId,
  replyingToGroupId,
  initialGroupId,
  isReplying = false,
  onFocusChange,
  expanded = false,
  draftKey,
  replyTo,
}: NewPostInputProps) {
  const theme = useTheme();
  // Read once: a composer opened with text, media or a poll of its own (an
  // edit, a quote, a shared photo) starts from that, not from a draft.
  const [draftSlot] = useState(() =>
    draftKey &&
    !isEditing &&
    !initialText &&
    !initialRichText &&
    !initialMedia.length &&
    !initialPoll &&
    !initialPlainLinks.length &&
    !initialCards?.length &&
    !initialQuotedPost &&
    !initialRevs?.length
      ? draftKey
      : null
  );
  const [restored] = useState<ComposerDraft | null>(() =>
    draftSlot ? readComposerDraft(draftSlot) : null
  );
  const { getMediaInfo } = useMediaInfo();
  const privateGroups = useAtomValue(privateGroupsAtom);
  const subscriptionGroupIds = useAtomValue(subscriptionGroupIdsAtom);
  const postableGroupIds = useAtomValue(postableGroupIdsAtom);
  const followedUsers = useAtomValue(followedUsersAtom);
  const followedNames = useMemo(
    () => followedUsers.map((user) => user.userName).filter(Boolean),
    [followedUsers]
  );
  const {
    suggestions: mentionSuggestions,
    isSearching: isMentionSearching,
    search: searchMentionNames,
    reset: resetMentionNames,
  } = useMentionSearch(followedNames);
  const {
    apps: mentionApps,
    search: searchMentionApps,
    reset: resetMentionApps,
  } = useAppMentionSearch();
  const searchMentionUsers = useCallback(
    (query: string) => {
      searchMentionNames(query);
      searchMentionApps(query);
    },
    [searchMentionApps, searchMentionNames]
  );
  const resetMentionSearch = useCallback(() => {
    resetMentionNames();
    resetMentionApps();
  }, [resetMentionApps, resetMentionNames]);
  // One row per name; what else it is published as is chosen on its row.
  const mentionRowList = useMemo(
    () => mentionRows(mentionSuggestions, mentionApps),
    [mentionApps, mentionSuggestions]
  );
  const mentionRowNames = useMemo(
    () => mentionRowList.map((row) => row.name),
    [mentionRowList]
  );
  const mentionServices = useMemo(() => {
    const byName: Record<string, AppMentionSuggestion[]> = {};
    for (const row of mentionRowList) {
      if (row.services.length) byName[row.name.toLowerCase()] = row.services;
    }
    return byName;
  }, [mentionRowList]);
  const mentionOptionCount = mentionRowList.length;
  const [text, setText] = useState(restored?.text ?? initialText);
  const [media, setMedia] = useState<MediaAttachment[]>(
    restored?.media ?? initialMedia
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [isAttachingQTube, setIsAttachingQTube] = useState(false);
  const [quotedPost, setQuotedPost] = useState<TorqPostLink | null>(
    restored?.quotedPost ?? initialQuotedPost
  );
  // A Rev post's Revs, and which of a set are going in it.
  const [revPost, setRevPost] = useState<RevPostItem[]>(
    () => initialRevs ?? []
  );
  const [revChosen, setRevChosen] = useState<ReadonlySet<string>>(
    () => new Set((initialRevs ?? []).map((item) => item.identifier))
  );
  const hasRevs = revPost.length > 0;
  const chosenRevs = useMemo(
    () => revPost.filter((item) => revChosen.has(item.identifier)),
    [revChosen, revPost]
  );
  // The gold line's date, as the post will have it.
  const [revSharedAt] = useState(() => Date.now());
  const toggleRev = useCallback((identifier: string) => {
    setRevChosen((current) => {
      const next = new Set(current);
      if (next.has(identifier)) {
        // One always stays: × takes them all off.
        if (next.size > 1) next.delete(identifier);
      } else {
        next.add(identifier);
      }
      return next;
    });
  }, []);
  const [plainLinks, setPlainLinks] = useState<string[]>(
    restored?.plainLinks ?? initialPlainLinks
  );
  const [detachedEmbeds, setDetachedEmbeds] = useState<string[]>(
    () => restored?.detachedEmbeds ?? [...(initialCards ?? [])]
  );
  const [afterText, setAfterText] = useState(restored?.afterText ?? '');
  // The text under each card but the last, which has the field below them.
  const [cardGaps, setCardGaps] = useState<CardGap[]>(restored?.cardGaps ?? []);
  // The order of the cards, photos and the rest, as the author has put them.
  // A post opened to edit has `card` for each card, in its text's order.
  const [blockOrder, setBlockOrder] = useState<readonly string[]>(
    () =>
      restored?.blockOrder ??
      composerBlocksFromLayout(
        initialLayout,
        cardEmbedUrls(initialText, { plainLinks: initialPlainLinks })
      )
  );
  const [quotedPreview, setQuotedPreview] = useState<QuotedPostPreview | null>(
    restored?.quotedPreview ?? null
  );
  const [isAttachingQuotedPost, setIsAttachingQuotedPost] = useState(false);
  // A quote the composer opened with reads the post for its card once.
  const [isLoadingQuotedPreview, setIsLoadingQuotedPreview] = useState(
    () => !restored && !!initialQuotedPost
  );
  const [seededQuote] = useState(() => (restored ? null : initialQuotedPost));
  const quotedUrlRef = useRef<string | null>(null);
  quotedUrlRef.current = quotedPost?.url ?? null;
  useEffect(() => {
    const link = seededQuote;
    if (!link) return;
    let cancelled = false;
    void fetchPost(link.name, link.identifier)
      .then((post) => {
        // Removed before it loaded: the link went back into the text.
        if (cancelled || quotedUrlRef.current !== link.url) return;
        setQuotedPreview(previewFromQuotedPost(post, link));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoadingQuotedPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seededQuote]);
  const [pollOptions, setPollOptions] = useState<PollDraftOption[] | null>(
    () =>
      restored
        ? restored.pollOptions
        : initialPoll && isValidPoll(initialPoll)
          ? draftFromPoll(initialPoll)
          : null
  );
  const [pollAnonymous, setPollAnonymous] = useState(() =>
    restored ? restored.pollAnonymous : isAnonymousPoll(initialPoll)
  );
  const [pollVoteKey, setPollVoteKey] = useState<string | null>(() =>
    restored
      ? restored.pollVoteKey
      : isAnonymousPoll(initialPoll)
        ? initialPoll.voteKey
        : null
  );
  const [pollEndsAtValue, setPollEndsAt] = useState<number | null>(() =>
    restored ? restored.pollEndsAt : pollEndsAt(initialPoll)
  );
  const [pollRules, setPollRules] = useState<PollVoterRules | null>(() =>
    restored ? restored.pollRules : pollVoterRules(initialPoll)
  );
  const [pollWeighs, setPollWeighs] = useState<PollWeighting>(() =>
    restored ? restored.pollWeighs : pollWeighting(initialPoll)
  );
  const poll = pollOptions
    ? normalizePoll(pollOptions, {
        anonymous: pollAnonymous,
        voteKey: pollVoteKey,
        endsAt: pollEndsAtValue,
        voterRules: pollRules,
        weighting: pollWeighs,
      })
    : null;
  // Why the open poll can't go out yet. Posting is held back with this
  // reason: going out without the poll would leave the question bare.
  const pollProblem = pollOptions
    ? pollDraftProblem(pollOptions, {
        anonymous: pollAnonymous,
        voteKey: pollVoteKey,
      })
    : '';
  const pollModeLocked = Boolean(initialPoll && isValidPoll(initialPoll));
  // An Anon Poll needs its key. The switch makes one, but the switch can
  // also come on another way (a kept draft, a reset), and without a key
  // the poll would not be valid.
  useEffect(() => {
    if (pollOptions && pollAnonymous && !isAnonVoteKey(pollVoteKey)) {
      setPollVoteKey(createAnonVoteKey());
    }
  }, [pollAnonymous, pollOptions, pollVoteKey]);
  const pollOpen = pollOptions !== null;
  const pollOpenRef = useRef(pollOpen);
  pollOpenRef.current = pollOpen;
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showFormatToolbar, setShowFormatToolbar] = useState(() =>
    restored
      ? restored.showFormatToolbar
      : hasRichFormatting(initialRichText || '')
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileDismissed, setMobileDismissed] = useState(false);
  const mobileOpenRef = useRef(false);
  mobileOpenRef.current = mobileOpen;
  const keepComposerRef = useRef(false);
  const [formatState, setFormatState] = useState<EditorFormatState>({
    bold: false,
    italic: false,
    underline: false,
    disc: false,
    dash: false,
    ol: false,
  });
  const phoneLayout = usePhoneLayout();
  // Set initial visibility based on replyingToGroupId (for encrypted replies) or editingPostGroupId (for editing)
  const [visibility, setVisibility] = useState<string>(
    replyingToGroupId?.toString() ||
      editingPostGroupId?.toString() ||
      initialGroupId?.toString() ||
      restored?.visibility ||
      'public'
  );
  // A group's videos are encrypted: never on Q-Tube, so never a card.
  const isGroupPost = visibility !== 'public' || Boolean(editingPostGroupId);
  // A card's conversation the post brings in (utils/postConversation). Only
  // a new public post can: its replies are the item's comments. The first
  // card with a thread brings it in by itself, as a link does in a post
  // (utils/linkConversation); its pill is the switch to leave it out or to
  // pick another card's. Undefined until the writer chooses.
  const [carriedChoice, setCarriedChoice] = useState<
    CarriedConversation | null | undefined
  >(undefined);
  // The cards with a thread in the post, first shown first. A carried one
  // is a Q-Tube video card, whose comments come with the post already.
  const [shownThreads, setShownThreads] = useState<
    {
      subject: string;
      publisher: string | null;
      carried: boolean;
      cards: number;
    }[]
  >([]);
  const showThread = useCallback(
    (subject: string, publisher?: string | null, carried = false) => {
      const same = (item: { subject: string; carried: boolean }) =>
        item.subject === subject && item.carried === carried;
      setShownThreads((list) =>
        list.some(same)
          ? list.map((item) =>
              same(item) ? { ...item, cards: item.cards + 1 } : item
            )
          : [
              ...list,
              { subject, publisher: publisher ?? null, carried, cards: 1 },
            ]
      );
      return () =>
        setShownThreads((list) =>
          list
            .map((item) =>
              same(item) ? { ...item, cards: item.cards - 1 } : item
            )
            .filter((item) => item.cards > 0)
        );
    },
    []
  );
  const choosableThreads = useMemo(
    () => shownThreads.filter((item) => !item.carried),
    [shownThreads]
  );
  const videoCarries = shownThreads.some((item) => item.carried);
  // With no card left, the next one starts from its default again.
  useEffect(() => {
    if (!choosableThreads.length) setCarriedChoice(undefined);
  }, [choosableThreads.length]);
  // What the post brings in: the writer's pick while its card is in the
  // post, else the first card's thread, unless the writer left them out or
  // a Q-Tube video card brings its own.
  const carriedThread = useMemo<CarriedConversation | null>(() => {
    if (!choosableThreads.length || carriedChoice === null) return null;
    if (
      carriedChoice &&
      choosableThreads.some((item) => item.subject === carriedChoice.subject)
    ) {
      return carriedChoice;
    }
    if (videoCarries) return null;
    const first = choosableThreads[0];
    return { subject: first.subject, publisher: first.publisher };
  }, [carriedChoice, choosableThreads, videoCarries]);
  const conversationChoice = useMemo<ComposerConversationChoice | null>(
    () =>
      isReplying || isEditing || isGroupPost
        ? null
        : {
            chosen: carriedThread?.subject ?? null,
            choose: setCarriedChoice,
            shown: showThread,
          },
    [carriedThread, isEditing, isGroupPost, isReplying, showThread]
  );

  // The private groups this account may post to: any it is in, except a
  // creator's subscription group, where only the owner posts. Waits for the
  // subscription check, so a group never shows and then goes.
  const postableGroups = useMemo((): PrivateGroup[] => {
    if (!privateGroups || !postableGroupIds) return [];
    return privateGroups.filter((group) =>
      postableGroupIds.includes(group.groupId)
    );
  }, [postableGroupIds, privateGroups]);

  const audienceGroup = (id: string) =>
    privateGroups?.find((group) => String(group.groupId) === id);

  // Hub must be able to open the group's key for this account, or the post
  // fails at Publish. Checked as soon as the group is chosen.
  const groupKeyProblem = useGroupKeyCheck(
    visibility !== 'public' && !hasRevs ? Number(visibility) : undefined
  );

  // A kept draft's group may since be one this account can't post to.
  useEffect(() => {
    if (visibility === 'public' || isEditing || isReplying) return;
    if (!privateGroups || !postableGroupIds) return;
    if (postableGroups.some((group) => String(group.groupId) === visibility)) {
      return;
    }
    setVisibility('public');
  }, [
    isEditing,
    isReplying,
    postableGroupIds,
    postableGroups,
    privateGroups,
    visibility,
  ]);

  const [hasInitialized, setHasInitialized] = useState(false);
  const [pendingVideo, setPendingVideo] = useState<{
    file: File;
    preview: string;
  } | null>(null);
  const [showVideoMetadataDialog, setShowVideoMetadataDialog] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const composerRootRef = useRef<HTMLDivElement>(null);
  const handleFormatRef = useRef<(command: FormatCommand) => void>(() => {});
  const handleListRef = useRef<(command: ListCommand) => void>(() => {});
  /** Ctrl+Enter: posts when the Post button could. */
  const postShortcutRef = useRef<() => void>(() => {});
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const emojiCaretRef = useRef<{
    field: ComposerField;
    start: number;
    end: number;
  } | null>(null);
  const emojiToggleAtRef = useRef(0);
  const mentionPopoverRef = useRef<HTMLDivElement>(null);
  const mentionPopoverPositionSetRef = useRef(false);
  const isComposingRef = useRef(false);
  const highlightingComposerRef = useRef(false);
  const skipDomSyncRef = useRef(false);
  const skipAfterDomSyncRef = useRef(false);
  const afterEditorRef = useRef<HTMLDivElement>(null);
  useComposerChips(contentEditableRef);
  useComposerChips(afterEditorRef);
  const seededAfterRichRef = useRef(false);
  /** Clicking a toolbar button blurs the field, so remember which one it was. */
  const lastFocusedFieldRef = useRef<ComposerField>('lead');
  /** The field the @ list is open for: any field can mention, not only the lead. */
  const mentionFieldRef = useRef<ComposerField>('lead');
  const gapEditorsRef = useRef(new Map<number, HTMLDivElement>());
  const editorOfField = (field: ComposerField) =>
    field === 'lead'
      ? contentEditableRef.current
      : field === 'after'
        ? afterEditorRef.current
        : gapEditorsRef.current.get(field) || null;
  const fieldHolding = (node: Node | null): ComposerField | null => {
    if (!node) return null;
    if (contentEditableRef.current?.contains(node)) return 'lead';
    if (afterEditorRef.current?.contains(node)) return 'after';
    for (const [id, editor] of gapEditorsRef.current) {
      if (editor.contains(node)) return id;
    }
    return null;
  };
  /** Set by Add poll, so the field comes back into view once the poll is in. */
  const revealFieldForPollRef = useRef(false);
  /** Holds the focused field above the phone keyboard again. */
  const reholdKeyboardRef = useRef<() => void>(() => {});
  const paragraphHandledRef = useRef(false);
  const attachingQTubeRef = useRef(false);
  const attachingQuotedRef = useRef(false);
  const attachingGifRef = useRef(false);
  const attachingFileRef = useRef(false);
  const postingRef = useRef(false);
  const attachedQTubeKeysRef = useRef<Set<string>>(new Set());
  const dismissedVideoKeysRef = useRef<Set<string>>(new Set());
  const dismissedGifKeysRef = useRef<Set<string>>(new Set());
  const dismissedAttachmentKeysRef = useRef<Set<string>>(new Set());
  const attemptedFileRefsRef = useRef<Set<string>>(new Set());
  const [attachMenuEl, setAttachMenuEl] = useState<null | HTMLElement>(null);
  const [editingFileIndex, setEditingFileIndex] = useState<number | null>(null);
  const [showPublishFiles, setShowPublishFiles] = useState(false);
  const [showQdnAttach, setShowQdnAttach] = useState(false);
  const [isAttachingFile, setIsAttachingFile] = useState(false);
  const [attachProgress, setAttachProgress] = useState<string | null>(null);
  const mediaRef = useRef(media);
  mediaRef.current = media;

  // A reopened composer puts the draft's formatting back in its fields.
  useLayoutEffect(() => {
    if (!restored) return;
    if (contentEditableRef.current) {
      contentEditableRef.current.innerHTML = restored.html;
    }
    if (afterEditorRef.current && restored.afterHtml) {
      afterEditorRef.current.innerHTML = restored.afterHtml;
    }
  }, [restored]);

  // Ctrl+Z and redo, kept by the composer: see utils/composerHistory.
  const composerUndo = useComposerUndo<ComposerWriting, ComposerField>({
    rootRef: composerRootRef,
    fieldOf: fieldHolding,
    editorOf: editorOfField,
    keyOf: writingKey,
    isComposing: () => isComposingRef.current,
    read: () => {
      const gapHtml: Record<number, string> = {};
      for (const gap of cardGaps) {
        const editor = gapEditorsRef.current.get(gap.id);
        if (editor) gapHtml[gap.id] = fieldHtml(editor);
      }
      return {
        text,
        html: fieldHtml(contentEditableRef.current),
        afterText,
        afterHtml: fieldHtml(afterEditorRef.current),
        cardGaps,
        gapHtml,
        detachedEmbeds,
        plainLinks,
      };
    },
    apply: (writing) => {
      // The fields there are now, then again once the cards it had are back,
      // over what their own effects write in as they open.
      const writeFields = () => {
        if (contentEditableRef.current) {
          contentEditableRef.current.innerHTML = writing.html;
        }
        if (afterEditorRef.current) {
          afterEditorRef.current.innerHTML = writing.afterHtml;
        }
        for (const gap of writing.cardGaps) {
          const editor = gapEditorsRef.current.get(gap.id);
          const html = writing.gapHtml[gap.id];
          if (editor && html !== undefined) editor.innerHTML = html;
        }
      };
      writeFields();
      flushSync(() => {
        setText(writing.text);
        setAfterText(writing.afterText);
        setCardGaps(writing.cardGaps);
        setDetachedEmbeds(writing.detachedEmbeds);
        setPlainLinks(writing.plainLinks);
        setShowMentionPopover(false);
        setMentionSearchQuery('');
      });
      writeFields();
      mentionPopoverPositionSetRef.current = false;
      resetMentionSearch();
      refreshFormatState();
    },
  });

  // Everything in the composer, read from the fields as they are now.
  const readDraftRef = useRef<() => ComposerDraft | null>(() => null);
  readDraftRef.current = () => ({
    text,
    html: contentEditableRef.current?.innerHTML ?? '',
    afterText,
    afterHtml: afterEditorRef.current?.innerHTML ?? '',
    cardGaps: cardGaps.map((gap) => {
      const editor = gapEditorsRef.current.get(gap.id);
      return editor ? { ...gap, html: editor.innerHTML } : gap;
    }),
    detachedEmbeds,
    blockOrder,
    media,
    plainLinks,
    quotedPost,
    quotedPreview,
    pollOptions,
    pollAnonymous,
    pollVoteKey,
    pollEndsAt: pollEndsAtValue,
    pollRules,
    pollWeighs,
    visibility,
    showFormatToolbar,
  });
  // Only a composer that held something clears the draft. An empty one left
  // open (the post page's reply box) would wipe the draft another wrote.
  const heldDraftRef = useRef(Boolean(restored));
  const keepDraft = useCallback(() => {
    const draft = readDraftRef.current();
    if (!draftSlot || !draft) return;
    if (hasComposerDraftContent(draft)) heldDraftRef.current = true;
    else if (!heldDraftRef.current) return;
    saveComposerDraft(draftSlot, draft);
  }, [draftSlot]);
  useEffect(() => {
    if (!postingRef.current) keepDraft();
  }, [
    keepDraft,
    text,
    afterText,
    cardGaps,
    detachedEmbeds,
    blockOrder,
    media,
    plainLinks,
    quotedPost,
    quotedPreview,
    pollOptions,
    pollAnonymous,
    pollVoteKey,
    pollEndsAtValue,
    pollRules,
    pollWeighs,
    visibility,
    showFormatToolbar,
  ]);
  // Closing keeps the draft as it stands, formatting typed since included.
  // A layout cleanup, so the fields are still there to read. One that closes
  // because its post went out has nothing left to keep.
  useLayoutEffect(
    () => () => {
      if (!draftSlot) return;
      if (postingRef.current) clearComposerDraft(draftSlot);
      else keepDraft();
    },
    [draftSlot, keepDraft]
  );
  // Open on its draft, so the draft's button shows no Draft tab meanwhile.
  // A draft sent or thrown away from another composer empties this one too.
  const emptyComposerRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!draftSlot) return;
    return openComposerDraft(draftSlot, () => emptyComposerRef.current());
  }, [draftSlot]);

  // Mention autocomplete state
  const [showMentionPopover, setShowMentionPopover] = useState(false);
  const [mentionPopoverPosition, setMentionPopoverPosition] = useState({
    top: 0,
    left: 0,
  });
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  // Links picked after "@" in this post: always text, never cards.
  const pickedAppLinksRef = useRef(new Set<string>());
  // On the selected row: 0 the person, then its Q-App, website and widgets.
  const [selectedMentionChoice, setSelectedMentionChoice] = useState(0);
  const [mentionSearchQuery, setMentionSearchQuery] = useState('');
  // The # list: tags people use, for the one at the caret.
  const [hashtagMenu, setHashtagMenu] = useState<{
    field: ComposerField;
    query: string;
    top: number;
    left: number;
  } | null>(null);
  const [hashtagOptions, setHashtagOptions] = useState<HashtagTrend[]>([]);
  const [selectedHashtagIndex, setSelectedHashtagIndex] = useState(0);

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
        const rich = sanitizePostRichText(initialRichText || '');
        if (hasRichFormatting(rich)) {
          contentEditableRef.current.innerHTML = rich;
          setShowFormatToolbar(true);
        } else {
          contentEditableRef.current.innerHTML =
            formatTextWithHashtags(initialText);
        }
      }
      setMedia(initialMedia);
      setPollOptions(
        initialPoll && isValidPoll(initialPoll)
          ? draftFromPoll(initialPoll)
          : null
      );
      setPollAnonymous(isAnonymousPoll(initialPoll));
      setPollVoteKey(isAnonymousPoll(initialPoll) ? initialPoll.voteKey : null);
      setPollEndsAt(pollEndsAt(initialPoll));
      setPollRules(pollVoterRules(initialPoll));
      setPollWeighs(pollWeighting(initialPoll));
      // An edit stays in the post's group; publishing reads it from the post.
      setVisibility(editingPostGroupId ? editingPostGroupId.toString() : 'public');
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
    initialRichText,
    initialMedia,
    initialPoll,
    editingPostGroupId,
  ]);

  // The field under a card embed has its own caret, so remember which field
  // held it. Otherwise an emoji picked there lands in the field above.
  const rememberEmojiCaret = () => {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    const field = fieldHolding(range.commonAncestorContainer);
    const editor = field === null ? null : editorOfField(field);
    if (field === null || !editor) return;
    const start = getPlainTextOffset(editor, range);
    let end = start;
    if (!range.collapsed) {
      const endRange = document.createRange();
      endRange.setStart(range.endContainer, range.endOffset);
      endRange.collapse(true);
      end = getPlainTextOffset(editor, endRange);
    }
    emojiCaretRef.current = { field, start, end };
  };

  // On a phone, close the keyboard once the picker is open and keep the
  // picker's search field from focusing, which would bring the keyboard back.
  useEffect(() => {
    if (!showEmojiPicker || window.innerWidth > 1000) return;
    contentEditableRef.current?.blur();
    const blurSearch = () => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        emojiPickerRef.current?.contains(active)
      ) {
        active.blur();
      }
    };
    blurSearch();
    const soon = window.setTimeout(blurSearch, 0);
    const later = window.setTimeout(blurSearch, 300);
    return () => {
      window.clearTimeout(soon);
      window.clearTimeout(later);
    };
  }, [showEmojiPicker]);

  // The emoji button and picker take focus, which drops the caret to the start.
  useEffect(() => {
    const onSelectionChange = () => {
      if (fieldHolding(document.activeElement) === null) return;
      rememberEmojiCaret();
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () =>
      document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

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
      const field = editorOfField(mentionFieldRef.current);
      if (
        mentionPopoverRef.current &&
        !mentionPopoverRef.current.contains(event.target as Node) &&
        field &&
        !field.contains(event.target as Node)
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

  // A tap or click anywhere but the # list closes it. In the field it moves
  // the caret, and the next letter typed opens it again where it belongs.
  const hashtagMenuOpen = hashtagMenu !== null;
  useEffect(() => {
    if (!hashtagMenuOpen) return;
    const onDown = (event: MouseEvent) => {
      const menu = document.getElementById(COMPOSER_HASHTAG_MENU_ID);
      if (menu?.contains(event.target as Node)) return;
      setHashtagMenu(null);
      setHashtagOptions([]);
    };
    document.addEventListener('mousedown', onDown, true);
    return () => document.removeEventListener('mousedown', onDown, true);
  }, [hashtagMenuOpen]);

  // On a phone, keep the whole composer in the open band above the keyboard.
  // A single scroll when the field focuses often runs before the keyboard
  // finishes opening, so follow the visual viewport until the field blurs.
  useEffect(() => {
    let releaseKeyboardHold = () => {};
    let replyNoted = false;
    const noteReply = (active: boolean) => {
      const next = active && isReplying && window.innerWidth <= 1000;
      if (replyNoted === next) return;
      replyNoted = next;
      if (next) pushReplyComposer();
      else popReplyComposer();
    };
    // A poll makes the composer taller than the room above the keyboard, and
    // holding all of it pushes the field, where the question goes, off the
    // top. Hold just the field then.
    const holdAboveKeyboard = () => {
      if (window.innerWidth > 1000) return;
      releaseKeyboardHold();
      const field = contentEditableRef.current;
      const held = pollOpenRef.current
        ? field
        : composerRootRef.current || field;
      if (held) releaseKeyboardHold = holdElementAboveKeyboard(held);
    };
    const handleFocus = () => {
      onFocusChange?.(true);
      setMobileDismissed(false);
      setMobileOpen(true);
      noteReply(true);
      holdAboveKeyboard();
    };

    const handleBlur = () => {
      onFocusChange?.(false);
      noteReply(false);
      releaseKeyboardHold();
      releaseKeyboardHold = () => {};
    };

    const element = contentEditableRef.current;
    if (element) {
      element.addEventListener('focus', handleFocus);
      element.addEventListener('blur', handleBlur);
      if (document.activeElement === element) noteReply(true);
      reholdKeyboardRef.current = () => {
        if (document.activeElement === element) holdAboveKeyboard();
      };
      return () => {
        reholdKeyboardRef.current = () => {};
        noteReply(false);
        releaseKeyboardHold();
        element.removeEventListener('focus', handleFocus);
        element.removeEventListener('blur', handleBlur);
      };
    }
  }, [isReplying, onFocusChange]);

  keepComposerRef.current =
    showEmojiPicker ||
    showGifPicker ||
    showVideoMetadataDialog ||
    showPublishFiles ||
    showQdnAttach ||
    editingFileIndex !== null ||
    Boolean(attachMenuEl);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (composerRootRef.current?.contains(target)) return;
      if (emojiPickerRef.current?.contains(target)) return;
      if (keepComposerRef.current) return;
      if (
        target instanceof Element &&
        target.closest(
          '[role="dialog"], [role="presentation"], .MuiMenu-root, .MuiPopover-root, .MuiModal-root'
        )
      ) {
        return;
      }
      const field = contentEditableRef.current;
      const composerWasOpen =
        mobileOpenRef.current || document.activeElement === field;
      const phone = window.innerWidth <= 1000;
      if (phone && composerWasOpen && !expanded && !isEditing && !isReplying) {
        // The same tap would otherwise open the post under the finger.
        suppressPostNavigation();
        setMobileDismissed(true);
        field?.blur();
      }
      setMobileOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [expanded, isEditing, isReplying]);

  // Additional mechanism to detect when input loses focus on mobile
  // This handles cases where blur event doesn't fire reliably
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth > 1000) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (contentEditableRef.current?.contains(target)) return;
      // Toolbar taps (emoji, GIF, poll) stay inside the composer. Blurring
      // here dismisses the keyboard before click, so the first tap is lost.
      if (composerRootRef.current?.contains(target)) return;
      if (emojiPickerRef.current?.contains(target)) return;
      if (keepComposerRef.current) return;
      contentEditableRef.current?.blur();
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

  /** Empties the fields once the post went out or its draft was thrown away. */
  const emptyComposer = () => {
    // Nothing to undo back into: the post went out, or was thrown away.
    composerUndo.reset();
    setCarriedChoice(undefined);
    // The fields read back as they were until they render empty. A composer
    // that closes before then (a reply's dialog does, once it is published)
    // must not keep that as its draft again.
    readDraftRef.current = () => null;
    heldDraftRef.current = false;
    skipDomSyncRef.current = true;
    setText('');
    setShowFormatToolbar(false);
    setFormatState({
      bold: false,
      italic: false,
      underline: false,
      disc: false,
      dash: false,
      ol: false,
    });
    if (contentEditableRef.current) {
      contentEditableRef.current.innerHTML = '';
    }
    setMedia([]);
    setPollOptions(null);
    setPollAnonymous(false);
    setPollVoteKey(null);
    setPollEndsAt(null);
    setPollRules(null);
    setPollWeighs('votes');
    setQuotedPost(null);
    setQuotedPreview(null);
    setRevPost([]);
    setRevChosen(new Set());
    setPlainLinks([]);
    setDetachedEmbeds([]);
    setBlockOrder([]);
    setCardGaps([]);
    setAfterText('');
    if (afterEditorRef.current) afterEditorRef.current.innerHTML = '';
    setVisibility('public');
  };
  emptyComposerRef.current = emptyComposer;

  const handlePost = async () => {
    const lead = quotedPost ? appendLinkIfMissing(text, quotedPost.url) : text;
    const publishText = composeAroundCardEmbeds(
      lead,
      detachedEmbeds,
      afterText,
      cardGaps.map((gap) => gap.text)
    );
    if (pollProblem) {
      showError(pollProblem);
      return;
    }
    if (
      publishText.trim() ||
      media.length > 0 ||
      poll ||
      quotedPost ||
      detachedEmbeds.length > 0 ||
      chosenRevs.length > 0
    ) {
      if (postingRef.current || isPublishing) return;
      // A Rev post holds its Revs and words, nothing else.
      if (hasRevs && (media.length > 0 || poll || quotedPost)) {
        showError(
          'A Rev post holds only its Revs and your words. Take off the other photos, videos, poll or quote first.'
        );
        return;
      }
      // A new end time must still be ahead. One kept from the published poll
      // may have passed: that poll has simply closed.
      const endsAt = pollEndsAt(poll);
      if (
        endsAt !== null &&
        endsAt !== pollEndsAt(initialPoll) &&
        endsAt <= Date.now()
      ) {
        showError('The poll end time has passed. Pick a later time.');
        return;
      }
      postingRef.current = true;
      try {
        // The card or the player was chosen on the video itself; a video
        // that cannot be a card (a group's) goes out as the player.
        const publishMedia = media.map((item) =>
          item.type === 'video' && !canShowVideoCard(item, isGroupPost)
            ? withVideoDisplay(item, 'video')
            : item
        );

        // Get groupId from visibility if it's not 'public'
        // Revs are public, so a Rev post is too.
        const selectedGroupId =
          visibility !== 'public' && !hasRevs ? parseInt(visibility) : undefined;

        const published = readComposerPublishPayload(
          contentEditableRef.current,
          lead
        );
        const afterPublished = readComposerPublishPayload(
          afterEditorRef.current,
          afterText
        );
        const publishedLead = quotedPost
          ? appendLinkIfMissing(published.text, quotedPost.url)
          : published.text;
        const gapsPublished = cardGaps.map((gap) =>
          readComposerPublishPayload(
            gapEditorsRef.current.get(gap.id) || null,
            gap.text
          )
        );
        const publishedText = composeAroundCardEmbeds(
          publishedLead,
          detachedEmbeds,
          afterPublished.text,
          gapsPublished.map((gap) => gap.text)
        );
        await onPost({
          text: publishedText,
          richText: published.richText,
          richTextAfter: [...gapsPublished, afterPublished].some(
            (part) => part.richText
          )
            ? joinRichCardGaps(
                [...gapsPublished, afterPublished].map(
                  (part) => part.richText || plainTextToRichHtml(part.text)
                )
              )
            : undefined,
          media: publishMedia,
          groupId: selectedGroupId,
          poll: poll || (isEditing ? null : undefined),
          quotedPost: quotedPost || undefined,
          plainLinks: prunePlainQortalLinks(plainLinks, publishedText),
          layout: postLayoutFromComposer(arrangedBlocks, {
            // A Q-MEME picture shows with the post's photos.
            gifs: [
              ...(gifEntries.some(({ item }) => !item.qdnImage)
                ? ['gifs']
                : []),
              ...(gifEntries.some(({ item }) => item.qdnImage) &&
              !imageEntries.length
                ? ['photos']
                : []),
            ],
          }),
          // An edited Rev post keeps its Revs as published.
          ...(hasRevs && !isEditing ? { revs: chosenRevs } : {}),
          // The conversation a card brings in, or none when the writer
          // left it out, so the post's links don't bring it in either.
          ...(conversationChoice &&
          !selectedGroupId &&
          (carriedThread || carriedChoice === null) &&
          choosableThreads.length
            ? { conversation: carriedThread }
            : {}),
        });
        // Clear the form only after successful post, with any other
        // composer open on the same draft
        emptyComposer();
        if (draftSlot) clearComposerDraft(draftSlot);
      } catch (error) {
        // Don't clear fields if there's an error
        console.error('Error posting:', error);
      } finally {
        postingRef.current = false;
      }
    }
  };

  // Picked, pasted, or put in by a phone keyboard: every picture lands here.
  const addImageFiles = (files: File[]) => {
    const pictures = files.filter((file) => isImageFile(file));
    if (!pictures.length) return;
    const stills = pictures.filter((file) => file.type !== 'image/gif');
    if (stills.length < pictures.length) {
      showError(
        'GIF images are not supported here. Use the GIF button, or JPEG, PNG, or WebP.'
      );
    }
    if (!stills.length) return;
    const remainingSlots =
      MAX_POST_IMAGES - media.filter((item) => item.type === 'image').length;
    if (remainingSlots <= 0) {
      showError(`Maximum ${MAX_POST_IMAGES} images allowed per post`);
      return;
    }
    if (stills.length > remainingSlots) {
      showError(
        `Only ${remainingSlots} more image(s) can be added. Maximum is ${MAX_POST_IMAGES} images per post.`
      );
    }
    setMedia((current) => {
      const room =
        MAX_POST_IMAGES -
        current.filter((item) => item.type === 'image').length;
      if (room <= 0) return current;
      const added: MediaAttachment[] = stills.slice(0, room).map((file) => ({
        type: 'image',
        file,
        preview: URL.createObjectURL(file),
      }));
      return [...current, ...added];
    });
  };

  const addImageSources = (sources: string[]) => {
    void Promise.all(
      sources.map((src, index) => imageFileFromSource(src, index))
    ).then((files) => {
      const found = files.filter((file): file is File => Boolean(file));
      if (found.length) addImageFiles(found);
      else showError("Couldn't attach that picture. Try again.");
    });
  };

  // Some phone keyboards put a picture straight into the text as an <img>.
  // Take it out of the text and attach it like a pasted image.
  const adoptInlineImages = (editor: HTMLElement | null) => {
    if (!editor) return false;
    const images = Array.from(editor.querySelectorAll('img'));
    if (!images.length) return false;
    const sources = imageSourcesIn(editor);
    images.forEach((img) => img.remove());
    if (sources.length) addImageSources(sources);
    return true;
  };

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) addImageFiles(Array.from(files));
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

    // Only take the first video file. Some systems report .mov with an empty type.
    const file = Array.from(files).find((item) => isVideoFile(item));
    if (!file) {
      showError('Choose an MP4, M4V, MOV, WebM, or 3GP video');
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
      return;
    }

    // Fetch the details dialog while the video is being checked.
    void loadVideoMetadataDialog().catch(() => undefined);
    const report = await getMediaInfo(file);
    const blocked = unsupportedHubVideoMessage(file.name, report);
    if (blocked) {
      showError(blocked);
      if (videoInputRef.current) {
        videoInputRef.current.value = '';
      }
      return;
    }

    // Label the file with the mime Hub's player can open.
    const playable = videoPublishFile(
      file,
      hubPlaybackMime(file.name, file.type, report)
    );
    const preview = URL.createObjectURL(playable);
    setPendingVideo({ file: playable, preview });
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
        ...(rememberedQTubeDisplay() === 'card'
          ? { videoDisplay: 'card' as const }
          : {}),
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
      const videoKey = qTubeAttachmentKey(mediaItem.existingVideo);
      attachedQTubeKeysRef.current.delete(videoKey);
      dismissedVideoKeysRef.current.add(videoKey);
    }
    if (mediaItem.libraryGif) {
      dismissedGifKeysRef.current.add(libraryGifKey(mediaItem.libraryGif));
    }
    if (mediaItem.qdnImage) {
      dismissedGifKeysRef.current.add(qdnImageEmbedKey(mediaItem.qdnImage));
    }
    if (mediaItem.existingAttachment) {
      dismissedAttachmentKeysRef.current.add(
        attachmentKey(mediaItem.existingAttachment)
      );
    }
    const sourceUrl =
      mediaItem.sourceUrl ||
      (mediaItem.existingAttachment
        ? buildAttachmentEmbed(mediaItem.existingAttachment)
        : '');
    if (mediaItem.type === 'video' && mediaItem.sourceUrl) {
      const url = mediaItem.sourceUrl;
      const subscreenRef = parseSubscreenLink(url);
      if (subscreenRef) {
        dismissedVideoKeysRef.current.add(qTubeAttachmentKey(subscreenRef));
      }
      setDetachedEmbeds((current) => current.filter((item) => item !== url));
      setPlainLinks((current) => rememberPlainQortalLink(current, url));
      const restored = appendLinkIfMissing(text, url);
      skipDomSyncRef.current = true;
      setText(restored);
      const editor = contentEditableRef.current;
      if (editor) {
        if (editorHasRichFormatting(editor)) {
          const current = editor.innerText || editor.textContent || '';
          if (!current.includes(url)) {
            editor.append(
              document.createTextNode(`${current.trim() ? '\n\n' : ''}${url}`)
            );
          }
        } else {
          editor.innerHTML = formatTextWithHashtags(restored);
        }
      }
    } else if (sourceUrl) {
      setDetachedEmbeds((current) =>
        current.filter((url) => url !== sourceUrl)
      );
      setPlainLinks((current) => current.filter((url) => url !== sourceUrl));
      const nextText = removeUrlFromText(text, sourceUrl);
      const nextAfter = removeUrlFromText(afterText, sourceUrl);
      if (nextText !== text) {
        skipDomSyncRef.current = true;
        setText(nextText);
        const editor = contentEditableRef.current;
        if (editor) {
          if (editorHasRichFormatting(editor)) {
            removeTextFromEditor(editor, sourceUrl);
          } else {
            editor.innerHTML = formatTextWithHashtags(nextText);
          }
        }
      }
      if (nextAfter !== afterText) {
        skipAfterDomSyncRef.current = true;
        setAfterText(nextAfter);
        const afterEditor = afterEditorRef.current;
        if (afterEditor) {
          if (editorHasRichFormatting(afterEditor)) {
            removeTextFromEditor(afterEditor, sourceUrl);
          } else {
            afterEditor.innerHTML = formatTextWithHashtags(nextAfter);
          }
        }
      }
    }
    newMedia.splice(index, 1);
    const stillUses = (url: string) =>
      newMedia.some(
        (item) => item.preview === url || item.thumbnailPreview === url
      );
    if (
      mediaItem.thumbnailPreview?.startsWith('blob:') &&
      !stillUses(mediaItem.thumbnailPreview)
    ) {
      URL.revokeObjectURL(mediaItem.thumbnailPreview);
    }
    if (
      mediaItem.preview.startsWith('blob:') &&
      mediaItem.preview !== mediaItem.thumbnailPreview &&
      !stillUses(mediaItem.preview)
    ) {
      URL.revokeObjectURL(mediaItem.preview);
    }
    setMedia(newMedia);
  };

  const gifCount = media.filter((item) => item.type === 'gif').length;
  const attachmentCount = media.filter((item) => item.type === 'file').length;

  const addResolvedAttachments = (
    resolved: ReturnType<typeof createLinkedAttachmentMedia>[],
    sourceText?: string
  ) => {
    const already = new Set(
      mediaRef.current
        .filter((item) => item.type === 'file' && item.existingAttachment)
        .map((item) => attachmentKey(item.existingAttachment!))
    );
    const incoming = resolved.filter(
      (item) =>
        item.existingAttachment &&
        !already.has(attachmentKey(item.existingAttachment))
    );
    if (incoming.length === 0) return incoming.length > 0;
    setMedia((current) => [...current, ...incoming]);
    if (sourceText) {
      const nextText = removeUrlFromText(text, sourceText);
      skipDomSyncRef.current = true;
      setText(nextText);
      if (contentEditableRef.current) {
        if (editorHasRichFormatting(contentEditableRef.current)) {
          removeTextFromEditor(contentEditableRef.current, sourceText);
        } else {
          contentEditableRef.current.innerHTML =
            formatTextWithHashtags(nextText);
        }
      }
    }
    return true;
  };

  const attachLocalFiles = (list: File[]) => {
    const { accepted, rejected } = filterPublishableFiles(list);
    for (const item of rejected) {
      if (item.reason === 'gif') {
        showError('Use the GIF picker for GIFs');
      } else if (item.reason === 'video') {
        showError('Use the video button for videos');
      } else {
        showError('File must be under 2GB');
      }
    }
    if (!accepted.length) return;
    setShowPublishFiles(false);
    setAttachMenuEl(null);
    setAttachProgress(
      accepted.length === 1
        ? `Adding ${accepted[0].name}…`
        : `Adding ${accepted.length} files…`
    );
    setMedia((current) => {
      const next = [
        ...current,
        ...accepted.map((file) => createUploadAttachmentMedia({ file })),
      ];
      setEditingFileIndex(current.length);
      return next;
    });
    setAttachProgress(null);
    showSuccess(accepted.length > 1 ? 'Files attached' : 'File attached');
  };

  const mediaFromFolderFile = async (file: WebBuilderFolderFile) => {
    const attachment = webBuilderFileToAttachment(file);
    const media = createLinkedAttachmentMedia(attachment);
    const hydrated = await hydrateWebBuilderThumbnail(file);
    if (!hydrated) return media;
    const existing = media.existingAttachment;
    return {
      ...media,
      preview: hydrated.preview || media.preview,
      thumbnailPreview: hydrated.preview || media.thumbnailPreview,
      ...(hydrated.thumbnailFile
        ? { thumbnailFile: hydrated.thumbnailFile }
        : {}),
      existingAttachment:
        hydrated.thumbnail && existing
          ? { ...existing, thumbnail: existing.thumbnail || hydrated.thumbnail }
          : existing,
    };
  };

  const handleWebBuilderAttach = async (files: WebBuilderFolderFile[]) => {
    const names = files
      .map((file) => file.filename || file.title)
      .filter(Boolean);
    setAttachProgress(
      names.length === 1
        ? `Attaching ${names[0]}…`
        : `Attaching ${files.length} files…`
    );
    const incoming = await Promise.all(files.map(mediaFromFolderFile));
    const added = addResolvedAttachments(incoming);
    if (!added) {
      showError('Those files are already attached');
      return;
    }
    setShowQdnAttach(false);
    showSuccess(files.length > 1 ? 'Files attached' : 'File attached');
  };

  const handleQdnAttach = async (value: string) => {
    setIsAttachingFile(true);
    setAttachProgress('Looking up file on QDN…');
    try {
      if (isWebBuilderFolderLink(value)) {
        const files = await resolveWebBuilderFolderFiles(value);
        if (!files.length) {
          showError("Couldn't find that file on QDN.");
          return;
        }
        await handleWebBuilderAttach(files);
        return;
      }
      const resolved = await resolveAttachmentInput(value);
      if (!resolved.length) {
        showError("Couldn't find that file on QDN.");
        return;
      }
      setAttachProgress(
        resolved.length === 1
          ? `Attaching ${resolved[0].filename || 'file'}…`
          : `Attaching ${resolved.length} files…`
      );
      const added = addResolvedAttachments(
        resolved.map((item) => createLinkedAttachmentMedia(item))
      );
      if (!added) {
        showError('That file is already attached');
        return;
      }
      setShowQdnAttach(false);
      showSuccess(resolved.length > 1 ? 'Files attached' : 'File attached');
    } catch (error) {
      console.error('Failed to attach QDN file:', error);
      showError("Couldn't attach that file. Try again.");
    } finally {
      setIsAttachingFile(false);
      setAttachProgress(null);
    }
  };

  const applyAttachmentEdit = (
    index: number,
    details: {
      title: string;
      filename: string;
      thumbnailFile?: File;
      thumbnailPreview?: string;
      applyToAll?: boolean;
    }
  ) => {
    const shareId = details.applyToAll ? createSharedThumbnailId() : undefined;
    setMedia((current) =>
      current.map((item, itemIndex) => {
        if (item.type !== 'file') return item;
        const isTarget = itemIndex === index;
        if (!details.applyToAll && !isTarget) return item;
        const nextFile = isTarget
          ? fileWithName(item.file, details.filename)
          : item.file;
        return {
          ...item,
          ...(isTarget
            ? {
                attachmentTitle: details.title,
                attachmentFilename: details.filename,
                file: nextFile,
                existingAttachment: item.existingAttachment
                  ? {
                      ...item.existingAttachment,
                      filename: details.filename,
                      title: details.title || item.existingAttachment.title,
                    }
                  : item.existingAttachment,
              }
            : {}),
          thumbnailFile: details.thumbnailFile ?? item.thumbnailFile,
          thumbnailPreview: details.thumbnailPreview || item.thumbnailPreview,
          preview: details.thumbnailPreview || item.preview,
          sharedThumbnailId: shareId,
        };
      })
    );
    setEditingFileIndex(null);
  };

  const applyAttachmentThumbnail = (
    index: number,
    thumbnailFile: File,
    thumbnailPreview: string
  ) => {
    const old = media[index]?.thumbnailPreview;
    if (
      old?.startsWith('blob:') &&
      !media.some(
        (item, itemIndex) =>
          itemIndex !== index &&
          (item.preview === old || item.thumbnailPreview === old)
      )
    ) {
      URL.revokeObjectURL(old);
    }
    setMedia((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              thumbnailFile,
              thumbnailPreview,
              preview: thumbnailPreview,
              sharedThumbnailId: undefined,
            }
          : item
      )
    );
  };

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

  // Only while a photo or GIF is dragged: a block dragged over one goes on
  // to the block it is in.
  const handleMediaDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (dragIndex === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const handleMediaDrop = (
    event: React.DragEvent<HTMLDivElement>,
    index: number
  ) => {
    if (dragIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    handleMoveMedia(dragIndex, index);
    setDragIndex(null);
  };

  const imageCount = media.filter((item) => item.type === 'image').length;
  const imageEntries = media
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.type === 'image');
  const gifEntries = media
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.type === 'gif');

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
    return escaped
      .replace(
        /(^|[\s])(@\{[^}]+\}|@[a-zA-Z0-9_\u2800-]+|#\w+)/g,
        (match, prefix, tag) => {
          if (tag.startsWith('#')) {
            return `${prefix}<span class="hashtag">${tag}</span>`;
          } else if (tag.startsWith('@')) {
            return `${prefix}${composerChipHtml(tag)}`;
          }
          return match;
        }
      )
      .replace(
        /(^|[\s])(qortal:\/\/(?:APP|WEBSITE)\/[^\s/?#]+(?:\?identifier=[^\s&#]+)?)(?=\s|$)/gi,
        (match, prefix, link) =>
          isPlainQortalLink(link, plainLinks)
            ? `${prefix}${composerChipHtml(link, { app: true })}`
            : match
      );
  };

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://')) return;
    if (typingMentionAtCaret(contentEditableRef.current)) return;

    const noCard = linksWithoutCard(text, plainLinks);
    const found = [
      ...findQortalAppOrWebsiteLinks(text),
      ...findQTubeChannelLinks(text),
      ...findGroupJoinLinks(text),
      ...findChainLinks(text),
      ...findSubwireArticleLinks(text),
    ].filter(
      (link) =>
        !isPlainQortalLink(link.url, noCard) &&
        !isEmbeddableVideoLink(link.url)
    );
    if (!found.length) return;

    const editor = contentEditableRef.current;
    const rich = Boolean(editor && editorHasRichFormatting(editor));
    // A post opened to edit has only its lead in a formatted field; the rest
    // of its text and its links are in `text`, still to be sorted out.
    const editorPlain = editor ? elementToPlainText(editor) : '';
    const linksInField = found.every((link) => editorPlain.includes(link.url));
    const split =
      rich && linksInField
        ? {
            before: found.reduce(
              (next, link) => removeUrlFromText(next, link.url),
              text
            ),
            between: [] as string[],
            after: '',
            urls: cardEmbedUrls(text, { plainLinks: noCard }),
          }
        : splitBetweenCardEmbeds(text, { plainLinks: noCard });
    if (!split.urls.length) return;
    setDetachedEmbeds((current) => {
      const next = [...current];
      for (const url of split.urls) {
        if (!next.includes(url)) next.push(url);
      }
      return next.length === current.length ? current : next;
    });
    const allNew = !split.urls.some((url) => detachedEmbeds.includes(url));
    if (allNew && detachedEmbeds.length > 0) {
      // Added under the cards there are: what was under the last one stays
      // with it, and this text comes after the new ones.
      const leftBehind = takeAfterField();
      setCardGaps((current) => [
        ...current,
        leftBehind,
        ...split.between.map((piece) => newCardGap(piece)),
      ]);
      setAfterField(split.after);
    } else {
      const tail = allNew
        ? split.after
        : [...split.between, split.after].filter(Boolean).join('\n\n');
      if (allNew && split.between.length) {
        const richGaps = richAfterOnEdit();
        setCardGaps(
          split.between.map((piece, index) =>
            newCardGap(
              piece,
              richGapHtml(
                richGaps[richGaps.length - 1 - (split.between.length - index)]
              )
            )
          )
        );
      }
      if (tail) {
        const afterEditor = afterEditorRef.current;
        if (afterEditor && editorHasRichFormatting(afterEditor)) {
          // The sync effect leaves a formatted field alone, so write the new
          // text straight into it. Otherwise it would sit in state only, and
          // publish reads a formatted field from the DOM, dropping it.
          skipAfterDomSyncRef.current = true;
          afterEditor.prepend(document.createTextNode(`${tail}\n\n`));
          setAfterText(elementToPlainText(afterEditor));
        } else {
          setAfterText((current) =>
            current.trim() ? `${tail}\n\n${current.trim()}` : tail
          );
        }
      }
    }
    if (split.before === text) return;

    skipDomSyncRef.current = true;
    setText(split.before);
    if (!editor) return;
    if (rich && linksInField) {
      for (const url of split.urls) removeTextFromEditor(editor, url);
    } else if (!rich) {
      editor.innerHTML = formatTextWithHashtags(split.before);
    }
  }, [plainLinks, text]);

  /** A field's text as it stands, with its HTML if it has formatting. */
  const liveGap = (gap: CardGap, editor?: HTMLElement | null): CardGap =>
    editor && editorHasRichFormatting(editor)
      ? { ...gap, html: editor.innerHTML }
      : { id: gap.id, text: gap.text };

  /** Empties the field under the last card, into a gap to keep where it was. */
  const takeAfterField = (): CardGap => {
    const gap = liveGap(newCardGap(afterText), afterEditorRef.current);
    if (afterEditorRef.current) afterEditorRef.current.innerHTML = '';
    return gap;
  };

  const setAfterField = (next: string, html?: string) => {
    skipAfterDomSyncRef.current = true;
    setAfterText(next);
    if (afterEditorRef.current) {
      afterEditorRef.current.innerHTML = html || formatTextWithHashtags(next);
    }
  };

  /** The formatted text under each card, of a post opened to edit. */
  const richAfterOnEdit = () =>
    isEditing && hasRichFormatting(initialRichTextAfter || '')
      ? splitRichCardGaps(initialRichTextAfter)
      : [];

  const richGapHtml = (html: string | undefined) =>
    html && hasRichFormatting(html) ? sanitizePostRichText(html) : undefined;

  // Each pair of cards has a field between them, however the cards came.
  const wantedCardGaps = Math.max(detachedEmbeds.length - 1, 0);
  useEffect(() => {
    if (cardGaps.length < wantedCardGaps) {
      setCardGaps((current) => [
        ...current,
        ...Array.from({ length: wantedCardGaps - current.length }, () =>
          newCardGap()
        ),
      ]);
    } else if (cardGaps.length > wantedCardGaps) {
      const spare = cardGaps
        .slice(wantedCardGaps)
        .map((gap) => gap.text.trim())
        .filter(Boolean);
      setCardGaps((current) => current.slice(0, wantedCardGaps));
      if (spare.length) {
        setAfterText((current) =>
          [...spare, current.trim()].filter(Boolean).join('\n\n')
        );
      }
    }
  }, [cardGaps, wantedCardGaps]);

  /**
   * A link kept as text stays text while it is edited (see
   * followEditedPlainLinks); returns the list the field's cards go by now.
   */
  const followPlainLinkEdit = (before: string, after: string): string[] => {
    const next = followEditedPlainLinks(plainLinks, before, after);
    if (next !== plainLinks) setPlainLinks(next);
    return next;
  };

  const handleGapInput = (id: number, element: HTMLDivElement) => {
    adoptInlineImages(element);
    const plain = elementToPlainText(element);
    const at = cardGaps.findIndex((gap) => gap.id === id);
    const keptAsText =
      at >= 0 ? followPlainLinkEdit(cardGaps[at].text, plain) : plainLinks;
    const split =
      at >= 0 &&
      plain.includes('qortal://') &&
      !isComposingRef.current &&
      !typingMentionAtCaret(element)
        ? splitBetweenCardEmbeds(plain, { plainLinks: keptAsText })
        : null;
    if (!split?.urls.length) {
      setCardGaps((current) =>
        current.map((gap) => (gap.id === id ? { id, text: plain } : gap))
      );
      return;
    }
    // A link here makes its card here, with the text after it under the card.
    const fresh = split.urls.filter((url) => !detachedEmbeds.includes(url));
    setDetachedEmbeds((current) => [
      ...current.slice(0, at + 1),
      ...fresh,
      ...current.slice(at + 1),
    ]);
    if (editorHasRichFormatting(element) || fresh.length < split.urls.length) {
      for (const url of split.urls) removeTextFromEditor(element, url);
      const left = elementToPlainText(element);
      setCardGaps((current) => [
        ...current.slice(0, at),
        { id, text: left },
        ...fresh.map(() => newCardGap()),
        ...current.slice(at + 1),
      ]);
      return;
    }
    element.innerHTML = formatTextWithHashtags(split.before);
    setCardGaps((current) => [
      ...current.slice(0, at),
      { id, text: split.before },
      ...split.between.map((piece) => newCardGap(piece)),
      newCardGap(split.after),
      ...current.slice(at + 1),
    ]);
  };

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://')) return;
    if (attachingQTubeRef.current) return;
    if (mediaRef.current.some((item) => item.type === 'video')) return;

    const found = findPastedVideoLink(text);
    if (!found || isPlainQortalLink(found.url, plainLinks)) return;

    const pendingKey = qTubeAttachmentKey(found.ref);
    if (attachedQTubeKeysRef.current.has(pendingKey)) return;
    if (dismissedVideoKeysRef.current.has(pendingKey)) return;

    const label = 'Q-Tube video';
    attachingQTubeRef.current = true;
    setIsAttachingQTube(true);

    void (async () => {
      try {
        const metadataRef =
          (await fetchPastedVideoMetadata(found)) || found.ref;

        if (mediaRef.current.some((item) => item.type === 'video')) {
          return;
        }

        attachedQTubeKeysRef.current.add(qTubeAttachmentKey(metadataRef));
        // Kept as pasted, ?t= and all: the post links and opens it so.
        const sourceUrl = qtubeVideoAppLink(found.url, found.ref);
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
              existingVideo:
                rememberedQTubeDisplay() === 'card'
                  ? { ...metadataRef, display: 'card' as const }
                  : metadataRef,
              sourceUrl,
            },
          ];
        });

        const nextText = removeUrlFromText(text, found.url);
        skipDomSyncRef.current = true;
        setText(nextText);
        if (contentEditableRef.current) {
          if (editorHasRichFormatting(contentEditableRef.current)) {
            removeTextFromEditor(contentEditableRef.current, found.url);
          } else {
            contentEditableRef.current.innerHTML =
              formatTextWithHashtags(nextText);
            setCursorPosition(contentEditableRef.current, nextText.length);
          }
        }
        showSuccess(`${label} attached`);
      } catch (error) {
        console.error(`Failed to attach ${label}:`, error);
        showError(`Couldn't attach that ${label}. Try again.`);
      } finally {
        attachingQTubeRef.current = false;
        setIsAttachingQTube(false);
      }
    })();
  }, [plainLinks, text]);

  useEffect(() => {
    const present = new Set([
      ...findQTubeLinks(text).map((item) => qTubeAttachmentKey(item.ref)),
      ...findSubscreenLinks(text).map((item) => qTubeAttachmentKey(item.ref)),
    ]);
    for (const key of [...dismissedVideoKeysRef.current]) {
      if (!present.has(key)) dismissedVideoKeysRef.current.delete(key);
    }
  }, [text]);

  // A closed GIF or meme tile takes its link with it (the link already left the
  // text when the tile attached). Only a link still in the text stays
  // dismissed; pasting it again later attaches a fresh tile.
  useEffect(() => {
    const present = new Set([
      ...findLibraryGifEmbeds(text).map((item) => libraryGifKey(item.gif)),
      ...findQdnImageEmbeds(text).map((item) => qdnImageEmbedKey(item)),
    ]);
    for (const key of [...dismissedGifKeysRef.current]) {
      if (!present.has(key)) dismissedGifKeysRef.current.delete(key);
    }
  }, [media, text]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://')) return;
    if (attachingQuotedRef.current) return;
    if (quotedPost) return;
    // A Rev post quotes nothing: a post link stays a link.
    if (hasRevs) return;

    const found = findTorqPostLinks(text).find(
      (link) => !isPlainQortalLink(link.url, plainLinks)
    );
    if (!found) return;

    attachingQuotedRef.current = true;
    setIsAttachingQuotedPost(true);

    void (async () => {
      try {
        const post = await fetchPost(found.name, found.identifier);
        if (!post) {
          showError("Couldn't find that post.");
          return;
        }

        setQuotedPost(found);
        setQuotedPreview(previewFromQuotedPost(post, found));

        const nextText = extraTextWithoutPostLinks(text);
        skipDomSyncRef.current = true;
        setText(nextText);
        if (contentEditableRef.current) {
          if (editorHasRichFormatting(contentEditableRef.current)) {
            removeTextFromEditor(contentEditableRef.current, found.url);
          } else {
            contentEditableRef.current.innerHTML =
              formatTextWithHashtags(nextText);
            setCursorPosition(contentEditableRef.current, nextText.length);
          }
        }
        showSuccess('Post attached');
      } catch (error) {
        console.error('Failed to attach post:', error);
        showError("Couldn't attach that post. Try again.");
      } finally {
        attachingQuotedRef.current = false;
        setIsAttachingQuotedPost(false);
      }
    })();
  }, [hasRevs, plainLinks, quotedPost, text]);

  useEffect(() => {
    setPlainLinks((current) => {
      // A link picked after "@" stays text even if deleted and brought back
      // (undo); publishing drops any no longer in the post anyway.
      const next = [
        ...prunePlainQortalLinks(current, text),
        ...current.filter(
          (url) => pickedAppLinksRef.current.has(url) && !text.includes(url)
        ),
      ];
      if (
        next.length === current.length &&
        next.every((url, index) => url === current[index])
      ) {
        return current;
      }
      return next;
    });
  }, [text]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!text.includes('qortal://use-embed/IMAGE')) return;
    if (attachingGifRef.current) return;

    const remainingSlots = MAX_POST_GIFS - gifCount;
    if (remainingSlots <= 0) return;

    const already = new Set(
      media.flatMap((item) => {
        if (item.type !== 'gif') return [];
        if (item.libraryGif) return [libraryGifKey(item.libraryGif)];
        if (item.qdnImage) return [qdnImageEmbedKey(item.qdnImage)];
        return [];
      })
    );
    const isNew = (key: string, url: string) =>
      !already.has(key) &&
      !dismissedGifKeysRef.current.has(key) &&
      !isPlainQortalLink(url, plainLinks);
    // Library GIFs, then pictures other Q-Apps link (Q-MEME memes).
    const libraryGif = findLibraryGifEmbeds(text).find((item) =>
      isNew(libraryGifKey(item.gif), item.url)
    );
    const qdnImage = libraryGif
      ? undefined
      : findQdnImageEmbeds(text).find((item) =>
          isNew(qdnImageEmbedKey(item), item.link)
        );
    const found = libraryGif
      ? {
          url: libraryGif.url,
          attachment: createLibraryGifAttachment(libraryGif.gif),
        }
      : qdnImage
        ? { url: qdnImage.link, attachment: createQdnImageAttachment(qdnImage) }
        : null;
    if (!found) return;

    attachingGifRef.current = true;
    setMedia((current) => [...current, found.attachment]);
    const nextText = removeUrlFromText(text, found.url);
    skipDomSyncRef.current = true;
    setText(nextText);
    if (contentEditableRef.current) {
      if (editorHasRichFormatting(contentEditableRef.current)) {
        removeTextFromEditor(contentEditableRef.current, found.url);
      } else {
        contentEditableRef.current.innerHTML = formatTextWithHashtags(nextText);
      }
    }
    attachingGifRef.current = false;
  }, [gifCount, media, plainLinks, text]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (attachingFileRef.current) return;

    const already = new Set(
      media
        .filter((item) => item.type === 'file' && item.existingAttachment)
        .map((item) => attachmentKey(item.existingAttachment!))
    );
    const found = [
      ...findAttachmentRefsInText(text),
      ...findQTubeAlbumRefs(text),
    ].find((ref) => {
      if (isPlainQortalLink(ref.url, plainLinks)) return false;
      if (attemptedFileRefsRef.current.has(ref.url)) return false;
      if (ref.name && ref.service) {
        const key =
          `${ref.name}:${ref.service}:${ref.identifier}`.toLowerCase();
        if (dismissedAttachmentKeysRef.current.has(key)) return false;
        return !already.has(key);
      }
      return true;
    });
    if (!found) return;
    attemptedFileRefsRef.current.add(found.url);

    attachingFileRef.current = true;
    setIsAttachingFile(true);
    void (async () => {
      try {
        const resolved = await resolveAttachmentInput(found.url);
        const incoming = resolved
          .filter((item) => !already.has(attachmentKey(item)))
          .map((item) => createLinkedAttachmentMedia(item));
        if (!incoming.length) return;
        addResolvedAttachments(incoming, found.url);
        showSuccess(incoming.length > 1 ? 'Files attached' : 'File attached');
      } catch (error) {
        recordError(error, 'Attach file link');
        showError(
          "Couldn't attach the file from that link. The link stays in your post."
        );
      } finally {
        attachingFileRef.current = false;
        setIsAttachingFile(false);
      }
    })();
  }, [attachmentCount, media, plainLinks, text]);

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

    const locked = targetNode ? lockedPieceOf(targetNode, element) : null;
    if (targetNode && locked) {
      // Never inside a locked @name or app piece: before it, or after it.
      const range = document.createRange();
      if (targetOffset === 0) range.setStartBefore(locked);
      else range.setStartAfter(locked);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else if (targetNode) {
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

  useEffect(() => {
    setSelectedMentionChoice(0);
  }, [selectedMentionIndex, mentionApps]);

  // Handle contentEditable input.
  // Never rebuild innerHTML while the user is typing. Android WebView / Gboard
  // keep a composing word and replace it on each prediction. If we rewrite the
  // DOM, the IME cannot replace that word and concatenates instead
  // ("notif" + "notificat" + "notification").
  const handleContentEditableInput = () => {
    if (!contentEditableRef.current || highlightingComposerRef.current) return;
    adoptInlineImages(contentEditableRef.current);

    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;

    const plainText = extractPlainText(contentEditableRef.current);
    followPlainLinkEdit(text, plainText);
    skipDomSyncRef.current = true;
    setText(plainText);

    const mentionQuery = mentionQueryAtCaret(contentEditableRef.current);

    if (!isComposingRef.current) {
      highlightingComposerRef.current = true;
      try {
        highlightCompletedHashtags(contentEditableRef.current);
      } finally {
        highlightingComposerRef.current = false;
      }
    }

    syncMentionPopover('lead', mentionQuery, range);
    syncHashtagMenu('lead', contentEditableRef.current, range);
  };

  const closeHashtagMenu = () => {
    setHashtagMenu(null);
    setHashtagOptions([]);
  };

  /** Opens, follows or closes the # list for the tag at the caret. */
  const syncHashtagMenu = (
    field: ComposerField,
    element: HTMLElement,
    range: Range | null
  ) => {
    const query = hashtagQueryAtCaret(element);
    // A bare "#" waits for a letter: Enter right after it is a new line.
    if (!query) {
      if (hashtagMenu) closeHashtagMenu();
      return;
    }
    if (hashtagMenu?.query !== query) setSelectedHashtagIndex(0);
    setHashtagMenu((current) => {
      if (current?.field === field) {
        return current.query === query ? current : { ...current, query };
      }
      const rect =
        typeof range?.getBoundingClientRect === 'function'
          ? range.getBoundingClientRect()
          : element.getBoundingClientRect();
      return { field, query, top: rect.bottom + 8, left: rect.left };
    });
  };

  const handleHashtagSelect = (topic: string) => {
    const field = hashtagMenu?.field ?? 'lead';
    const editor = editorOfField(field);
    closeHashtagMenu();
    if (!editor) return;
    const tag = topic.startsWith('#') ? topic : `#${topic}`;
    if (replaceHashtagAtCaret(editor, tag)) {
      fieldEdited(field, editor);
      editor.focus();
    }
  };

  /** Opens, follows or closes the @ list for what is typed in `field`. */
  const syncMentionPopover = (
    field: ComposerField,
    mentionQuery: string | null,
    range: Range | null
  ) => {
    if (mentionQuery !== null) {
      if (mentionFieldRef.current !== field) {
        mentionFieldRef.current = field;
        mentionPopoverPositionSetRef.current = false;
      }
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
    if (editorHasRichFormatting(element)) return;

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
    if (editorHasRichFormatting(element)) return;
    if (extractPlainText(element) === text) return;

    element.innerHTML = formatTextWithHashtags(text);
  }, [text]);

  useEffect(() => {
    if (skipAfterDomSyncRef.current) {
      skipAfterDomSyncRef.current = false;
      return;
    }
    const element = afterEditorRef.current;
    if (!element) return;
    if (document.activeElement === element) return;
    // Rewriting innerHTML from plain text would drop the author's formatting.
    if (editorHasRichFormatting(element)) return;
    if (elementToPlainText(element) === afterText) return;
    element.innerHTML = formatTextWithHashtags(afterText);
  }, [afterText, detachedEmbeds.length]);

  /**
   * The continuation editor only mounts once a card embed is detached, which
   * happens a tick after the edit text loads. Seed its HTML when it appears.
   */
  useEffect(() => {
    if (!isEditing) {
      seededAfterRichRef.current = false;
      return;
    }
    if (seededAfterRichRef.current) return;
    const element = afterEditorRef.current;
    if (!element) return;
    const rich = sanitizePostRichText(
      splitRichCardGaps(initialRichTextAfter).pop() || ''
    );
    if (!hasRichFormatting(rich)) return;
    seededAfterRichRef.current = true;
    skipAfterDomSyncRef.current = true;
    element.innerHTML = rich;
    setShowFormatToolbar(true);
  }, [isEditing, initialRichTextAfter, detachedEmbeds.length]);

  useEffect(() => {
    if (isComposingRef.current) return;
    if (!afterText.includes('qortal://')) return;
    if (typingMentionAtCaret(afterEditorRef.current)) return;
    const split = splitBetweenCardEmbeds(afterText, { plainLinks });
    if (!split.urls.length) return;
    setDetachedEmbeds((current) => {
      const next = [...current];
      for (const url of split.urls) {
        if (!next.includes(url)) next.push(url);
      }
      return next.length === current.length ? current : next;
    });
    const afterEditor = afterEditorRef.current;
    const allNew = !split.urls.some((url) => detachedEmbeds.includes(url));
    if (allNew && !(afterEditor && editorHasRichFormatting(afterEditor))) {
      // Text, then a link: the text stays under its card, the new card comes
      // below it, and the field moves on to under the new card.
      setCardGaps((current) => [
        ...current,
        newCardGap(split.before),
        ...split.between.map((piece) => newCardGap(piece)),
      ]);
      setAfterField(split.after);
      return;
    }
    const next = [split.before, ...split.between, split.after]
      .filter(Boolean)
      .join('\n\n');
    if (next === afterText) return;
    skipAfterDomSyncRef.current = true;
    setAfterText(next);
    if (!afterEditor) return;
    if (editorHasRichFormatting(afterEditor)) {
      for (const url of split.urls) removeTextFromEditor(afterEditor, url);
    } else {
      afterEditor.innerHTML = formatTextWithHashtags(next);
    }
  }, [afterText, plainLinks]);

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    const place = emojiCaretRef.current;
    const editor =
      (place && editorOfField(place.field)) || contentEditableRef.current;
    const emoji = emojiData.emoji;
    if (editor && emoji) {
      editor.focus({ preventScroll: true });
      if (place && place.end > place.start) {
        setPlainTextCaret(editor, place.end);
        const endRange = window.getSelection()?.getRangeAt(0)?.cloneRange();
        setPlainTextCaret(editor, place.start);
        const selection = window.getSelection();
        const startRange = selection?.rangeCount
          ? selection.getRangeAt(0)
          : null;
        if (startRange && endRange) {
          try {
            startRange.setEnd(endRange.endContainer, endRange.endOffset);
            selection?.removeAllRanges();
            selection?.addRange(startRange);
          } catch {
            setPlainTextCaret(editor, place.start);
          }
        }
      } else {
        setPlainTextCaret(
          editor,
          place ? place.start : Number.MAX_SAFE_INTEGER
        );
      }
      insertPlainTextAtCursor(emoji);
      rememberEmojiCaret();
      syncActiveEditor(editor);
    }
    setShowEmojiPicker(false);
  };

  // A Q-App or website picked after "@" is written as its link, kept out of
  // the cards so it reads as part of the sentence.
  const handleAppMentionSelect = (app: AppMentionSuggestion) => {
    const url = appMentionLink(app);
    pickedAppLinksRef.current.add(url);
    setPlainLinks((current) => rememberPlainQortalLink(current, url));
    handleMentionSelect(app.name, url, app.title);
  };

  // Handle mention selection from autocomplete
  const handleMentionSelect = (
    mentionName: string,
    asText?: string,
    title?: string
  ) => {
    const field = mentionFieldRef.current;
    const editor = editorOfField(field);
    if (editor) {
      const replaced = replaceMentionQueryAtCursor(
        editor,
        mentionName,
        asText,
        title
      );
      if (replaced) {
        fieldEdited(field, editor);
        editor.focus();
      } else if (field === 'lead' && !editorHasRichFormatting(editor)) {
        const selection = window.getSelection();
        if (selection?.rangeCount) {
          const plainText = extractPlainText(editor);
          const cursorPosition = getCursorPosition(
            editor,
            selection.getRangeAt(0)
          );

          const textBeforeCursor = plainText.substring(0, cursorPosition);
          const lastAtIndex = textBeforeCursor.lastIndexOf('@');
          // "@" put in front of a word already written: the pick replaces it.
          const tail = mentionWordAfterCaret(
            textBeforeCursor.slice(lastAtIndex + 1),
            plainText.substring(cursorPosition)
          ).length;

          if (lastAtIndex !== -1) {
            const formattedMention =
              asText ??
              (mentionName.includes(' ')
                ? `@{${mentionName}}`
                : `@${mentionName}`);

            const newText =
              plainText.substring(0, lastAtIndex) +
              formattedMention +
              ' ' +
              plainText.substring(cursorPosition + tail);

            skipDomSyncRef.current = true;
            setText(newText);
            editor.innerHTML = formatTextWithHashtags(newText);
            setCursorPosition(
              editor,
              lastAtIndex + formattedMention.length + 1
            );
            editor.focus();
          }
        }
      }
    }

    setShowMentionPopover(false);
    setMentionSearchQuery('');
    mentionPopoverPositionSetRef.current = false;
    resetMentionSearch();
  };

  /** Tells a field's own state that its text changed, as typing would. */
  const fieldEdited = (field: ComposerField, editor: HTMLDivElement) => {
    if (field === 'lead') {
      handleContentEditableInput();
    } else if (field === 'after') {
      skipAfterDomSyncRef.current = true;
      setAfterText(elementToPlainText(editor));
    } else {
      handleGapInput(field, editor);
    }
  };

  /** The @ list for a field under or between cards, as the lead has it. */
  const syncFieldMention = (field: ComposerField, element: HTMLElement) => {
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    syncMentionPopover(field, mentionQueryAtCaret(element), range);
    syncHashtagMenu(field, element, range);
  };

  const refreshFormatState = useCallback(() => {
    const field =
      fieldHolding(document.activeElement) ?? lastFocusedFieldRef.current;
    setFormatState(
      getEditorFormatState(editorOfField(field) || contentEditableRef.current)
    );
    // Reads refs only, which stay the same.
  }, []);

  const insertParagraphGap = (softBreak = false) => {
    if (paragraphHandledRef.current) return;
    paragraphHandledRef.current = true;
    const editor = contentEditableRef.current;
    if (editor && selectionIsInListItem(editor)) {
      insertNewListItem(editor);
    } else {
      if (editor) splitOutOfInlineFormats(editor);
      // The first break needs two newlines: one is the blank line, and one is
      // the line the caret sits on. Another Enter only needs one more newline,
      // or the gap grows by two lines.
      const gap = softBreak || charBeforeCaret() === '\n' ? '\n' : '\n\n';
      insertPlainTextAtCursor(gap);
    }
    handleContentEditableInput();
    refreshFormatState();
    queueMicrotask(() => {
      paragraphHandledRef.current = false;
    });
  };

  const exitListAtCaret = () => {
    const editor = contentEditableRef.current;
    if (!editor || !caretIsAtStartOfListItem(editor)) return false;
    unwrapListItemAtCaret(editor);
    handleContentEditableInput();
    refreshFormatState();
    return true;
  };

  /**
   * The field the toolbar and shortcuts act on. Formatting used to be hard
   * wired to the lead editor, so anything typed under a card embed could not
   * be styled at all.
   */
  const activeEditor = (): HTMLDivElement | null => {
    const field =
      fieldHolding(document.activeElement) ?? lastFocusedFieldRef.current;
    return editorOfField(field) || contentEditableRef.current;
  };

  const focusComposer = () => {
    const editor = activeEditor();
    if (editor && document.activeElement !== editor) {
      editor.focus();
    }
  };

  /** Push the edited field's DOM back into state after a format command. */
  const syncActiveEditor = (editor: HTMLDivElement | null) => {
    if (editor && editor === afterEditorRef.current) {
      skipAfterDomSyncRef.current = true;
      setAfterText(elementToPlainText(editor));
      return;
    }
    const field = editor ? fieldHolding(editor) : null;
    if (typeof field === 'number' && editor) {
      handleGapInput(field, editor);
      return;
    }
    handleContentEditableInput();
  };

  /**
   * Paste into either composer field. Both keep clipboard formatting and
   * attach pasted images; they differ only in which field gets the text.
   * The field under a card used to insert text/plain only, so anything
   * pasted there lost its bold, italic and lists.
   */
  const handleComposerPaste = (
    e: React.ClipboardEvent<HTMLDivElement>,
    field: ComposerField
  ) => {
    const pastedImages = clipboardImageFiles(e.clipboardData);
    if (pastedImages.length) {
      e.preventDefault();
      addImageFiles(pastedImages);
      return;
    }
    const pastedText = e.clipboardData.getData('text/plain').trim();
    // Some keyboards hand over a picture with no type or name at all.
    const untyped = pastedText ? [] : untypedClipboardFiles(e.clipboardData);
    if (untyped.length) {
      e.preventDefault();
      void sniffedImageFiles(untyped).then((found) => {
        if (found.length) addImageFiles(found);
        else showError('Only pictures can be pasted into a post');
      });
      return;
    }
    // A picture copied from a page or an app can arrive as HTML only.
    const pastedSources = clipboardImageSources(e.clipboardData);
    if (
      pastedSources.length &&
      (!pastedText || pastedSources.includes(pastedText))
    ) {
      e.preventDefault();
      addImageSources(pastedSources);
      return;
    }
    // Text: keep the formatting Torq posts can show.
    e.preventDefault();
    const editor = editorOfField(field);
    // A signature or a trade's address on its own becomes its chain card.
    const chainLink = chainLinkForPaste(pastedText);
    const plainText = chainLink ?? e.clipboardData.getData('text/plain');
    const htmlText = chainLink ? '' : e.clipboardData.getData('text/html');
    const converted = clipboardToPostRichHtml(plainText, htmlText);
    const selection = window.getSelection();
    if (selection?.rangeCount) {
      if (hasRichFormatting(converted)) {
        if (editor) splitOutOfInlineFormats(editor);
        insertPostRichHtmlAtCursor(converted);
      } else {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(plainText);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    syncActiveEditor(editor);
    refreshFormatState();
  };

  const handleFormat = (command: FormatCommand) => {
    setShowFormatToolbar(true);
    focusComposer();
    const editor = activeEditor();
    try {
      document.execCommand(command, false);
    } catch {
      // execCommand is unavailable in some test environments.
    }
    syncActiveEditor(editor);
    refreshFormatState();
  };

  const handleList = (command: ListCommand) => {
    setShowFormatToolbar(true);
    focusComposer();
    const editor = activeEditor();
    const current = getEditorFormatState(editor);
    try {
      if (command === 'ol') {
        document.execCommand('insertOrderedList', false);
      } else if (
        (command === 'disc' && current.disc) ||
        (command === 'dash' && current.dash)
      ) {
        document.execCommand('insertUnorderedList', false);
      } else if (current.disc || current.dash) {
        markNearestList(editor, command);
      } else {
        document.execCommand('insertUnorderedList', false);
        markNearestList(editor, command);
      }
    } catch {
      // execCommand is unavailable in some test environments.
    }
    syncActiveEditor(editor);
    refreshFormatState();
  };

  handleFormatRef.current = handleFormat;
  handleListRef.current = handleList;

  const applyFormatShortcut = (event: KeyboardEvent): boolean => {
    if (event.isComposing || isComposingRef.current) return false;
    const match = matchFormatShortcut(event);
    if (!match) return false;

    event.preventDefault();
    if (match === 'bold' || match === 'italic' || match === 'underline') {
      handleFormatRef.current(match);
    } else {
      handleListRef.current(match);
    }
    return true;
  };

  useEffect(() => {
    const root = composerRootRef.current;
    if (!root) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (applyFormatShortcut(event)) {
        event.stopPropagation();
        return;
      }
      if (isPostShortcut(event)) {
        // Not a new line, wherever in the composer it is pressed.
        event.preventDefault();
        event.stopPropagation();
        postShortcutRef.current();
      }
    };

    root.addEventListener('keydown', onKeyDown, true);
    return () => {
      root.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const handleBeforeInput = (e: React.FormEvent<HTMLDivElement>) => {
    const inputType = (e.nativeEvent as InputEvent).inputType;
    if (
      (inputType === 'deleteContentBackward' ||
        inputType === 'deleteSoftLineBackward') &&
      caretIsAtStartOfListItem(contentEditableRef.current)
    ) {
      e.preventDefault();
      exitListAtCaret();
      return;
    }

    const isParagraphInput =
      inputType === 'insertParagraph' || inputType === 'insertLineBreak';
    if (!isParagraphInput || isComposingRef.current) return;

    e.preventDefault();
    if (showMentionPopover) return;
    insertParagraphGap(inputType === 'insertLineBreak');
  };

  /**
   * The keys of the # list while it shows tags: true when the key was the
   * list's. Enter on the tag just as it is written is a new line, as it
   * would be without the list; Tab still takes it.
   */
  const handleHashtagKeys = (e: React.KeyboardEvent): boolean => {
    if (!hashtagMenu || !hashtagOptions.length) return false;
    const count = hashtagOptions.length;
    const index = Math.min(selectedHashtagIndex, count - 1);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedHashtagIndex(
        e.key === 'ArrowDown'
          ? Math.min(index + 1, count - 1)
          : Math.max(index - 1, 0)
      );
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
      const topic = hashtagOptions[index].topic;
      const asWritten =
        topic.replace(/^#/, '').toLowerCase() ===
        hashtagMenu.query.toLowerCase();
      if (e.key === 'Enter' && asWritten) {
        closeHashtagMenu();
        return false;
      }
      e.preventDefault();
      handleHashtagSelect(topic);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeHashtagMenu();
      return true;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      closeHashtagMenu();
    }
    return false;
  };

  /** The keys of whichever list is open, @ or #, for any field. */
  const handleListKeys = (e: React.KeyboardEvent): boolean =>
    handleHashtagKeys(e) || handleMentionKeys(e);

  /**
   * The keys of the @ list while it is open, in whichever field it is for:
   * true when the key was the list's (the field does nothing else with it).
   */
  const handleMentionKeys = (e: React.KeyboardEvent): boolean => {
    if (!showMentionPopover) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (mentionOptionCount === 0) return true;
      e.preventDefault();
      setSelectedMentionIndex((prev) =>
        e.key === 'ArrowDown'
          ? Math.min(prev + 1, mentionOptionCount - 1)
          : Math.max(prev - 1, 0)
      );
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const row = mentionRowList[selectedMentionIndex];
      const choices = row?.services.length ?? 0;
      const next =
        e.key === 'ArrowRight'
          ? Math.min(selectedMentionChoice + 1, choices)
          : Math.max(selectedMentionChoice - 1, 0);
      if (!choices || next === selectedMentionChoice) return true;
      e.preventDefault();
      setSelectedMentionChoice(next);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (mentionOptionCount === 0) return true;
      e.preventDefault();
      const row =
        mentionRowList[Math.min(selectedMentionIndex, mentionOptionCount - 1)];
      const app =
        selectedMentionChoice > 0
          ? row.services[selectedMentionChoice - 1]
          : undefined;
      if (app) handleAppMentionSelect(app);
      else handleMentionSelect(row.name);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowMentionPopover(false);
      setMentionSearchQuery('');
      mentionPopoverPositionSetRef.current = false;
      resetMentionSearch();
    }
    // Any other key types as usual, and the list follows on input.
    return true;
  };

  // Handle keyboard navigation in mention popover, and Enter as a paragraph gap
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.defaultPrevented) return;
    if (applyFormatShortcut(e.nativeEvent)) return;

    if (handleListKeys(e)) return;

    if (
      e.key === 'Backspace' &&
      !e.nativeEvent.isComposing &&
      !isComposingRef.current &&
      caretIsAtStartOfListItem(contentEditableRef.current)
    ) {
      e.preventDefault();
      exitListAtCaret();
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

  useEffect(() => {
    if (!showFormatToolbar) return;
    const handleSelectionChange = () => refreshFormatState();
    document.addEventListener('selectionchange', handleSelectionChange);
    refreshFormatState();
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [refreshFormatState, showFormatToolbar]);

  useEffect(() => {
    if (!expanded) return;
    contentEditableRef.current?.focus();
  }, [expanded]);

  // The poll's question is the post's text. On a phone the poll card left
  // the view scrolled down past the field, so bring the field back into
  // view, ready to type in.
  useEffect(() => {
    if (!pollOpen || !revealFieldForPollRef.current) return;
    revealFieldForPollRef.current = false;
    const field = contentEditableRef.current;
    if (!field) return;
    field.scrollIntoView?.({ block: 'nearest' });
    reholdKeyboardRef.current();
  }, [pollOpen]);

  const embedSource = useMemo(() => {
    const extra = detachedEmbeds.filter((url) => !text.includes(url));
    if (!extra.length) return text;
    return `${text}${text.trim() ? '\n\n' : ''}${extra.join('\n')}`;
  }, [detachedEmbeds, text]);

  // What is under the text, in the author's order. See utils/postBlocks.
  const composerCards = useMemo(
    () =>
      cardEmbedUrls(embedSource, {
        plainLinks: linksWithoutCard(embedSource, plainLinks),
      }),
    [embedSource, plainLinks]
  );
  const blockKindsKey = [
    quotedPost ? 'quote' : '',
    gifEntries.length ? 'gifs' : '',
    media.some(isComposerAudioFile) ? 'audio' : '',
    media.some((item) => item.type === 'file' && !isComposerAudioFile(item))
      ? 'files'
      : '',
    pollOptions ? 'poll' : '',
    imageEntries.length ? 'photos' : '',
    media.some((item) => item.type === 'video') ? 'video' : '',
  ]
    .filter(Boolean)
    .join(',');
  const arrangedBlocks = useMemo(
    () =>
      arrangeComposerBlocks(
        blockOrder,
        composerCards,
        blockKindsKey ? (blockKindsKey.split(',') as PostBlockKind[]) : []
      ),
    [blockKindsKey, blockOrder, composerCards]
  );
  // Whatever has just come in keeps the place it lands in.
  useEffect(() => {
    setBlockOrder((order) => rememberComposerBlocks(order, arrangedBlocks));
  }, [arrangedBlocks]);

  const handleMoveBlock = (from: number, to: number) => {
    const moved = moveComposerBlock(arrangedBlocks, from, to);
    setBlockOrder((order) => [
      ...moved.blocks,
      ...order.filter((block) => !moved.blocks.includes(block)),
    ]);
    // Cards move in the text too, which is what keeps their order.
    if (moved.cards.join('\n') !== composerCards.join('\n')) {
      setDetachedEmbeds(moved.cards);
    }
  };

  const keepEmbedAsLink = (url: string) => {
    const remaining = detachedEmbeds.filter((item) => item !== url);
    const place = detachedEmbeds.indexOf(url);
    setDetachedEmbeds(remaining);
    setPlainLinks((current) => rememberPlainQortalLink(current, url));
    const restored = appendLinkIfMissing(text, url);
    const trail =
      remaining.length === 0
        ? afterText.trim()
        : place === 0
          ? (cardGaps[0]?.text.trim() ?? '')
          : '';
    // The text under the removed card joins the text above it.
    if (remaining.length > 0 && place === 0) {
      setCardGaps((current) => current.slice(1));
    } else if (remaining.length > 0 && place > 0 && place <= cardGaps.length) {
      const liveAt = (at: number) =>
        liveGap(cardGaps[at], gapEditorsRef.current.get(cardGaps[at].id));
      const above = liveAt(place - 1);
      if (place < cardGaps.length) {
        const joined = joinGaps(above, liveAt(place));
        setCardGaps((current) =>
          current
            .map((gap, at) => (at === place - 1 ? joined : gap))
            .filter((_, at) => at !== place)
        );
      } else {
        const joined = joinGaps(
          above,
          liveGap({ id: 0, text: afterText }, afterEditorRef.current)
        );
        setCardGaps((current) => current.slice(0, -1));
        setAfterField(joined.text, joined.html);
      }
    }
    const nextText = trail
      ? `${restored}${restored.trim() ? '\n\n' : ''}${trail}`
      : restored;
    if (trail && remaining.length === 0) {
      skipAfterDomSyncRef.current = true;
      setAfterText('');
      if (afterEditorRef.current) afterEditorRef.current.innerHTML = '';
    }
    skipDomSyncRef.current = true;
    setText(nextText);
    const editor = contentEditableRef.current;
    if (!editor) return;
    if (editorHasRichFormatting(editor)) {
      const current = editor.innerText || editor.textContent || '';
      if (!current.includes(url)) {
        editor.append(
          document.createTextNode(`${current.trim() ? '\n\n' : ''}${url}`)
        );
      }
      if (trail && !current.includes(trail)) {
        editor.append(document.createTextNode(`\n\n${trail}`));
      }
    } else {
      editor.innerHTML = formatTextWithHashtags(nextText);
    }
  };

  // Words alone that would be stored on the chain show larger: see
  // utils/onChainText. Media goes to QDN anyway and a group's post is
  // encrypted. An edit keeps fields this composer doesn't see, and a reply's
  // body names the post it answers: without that, it can't be measured.
  const replyTarget = isReplying ? replyTo : undefined;
  const chainSizable =
    !isEditing &&
    !isGroupPost &&
    !replyingToGroupId &&
    (!isReplying || Boolean(replyTarget)) &&
    !media.length &&
    !pollOpen &&
    !quotedPost &&
    !hasRevs &&
    !detachedEmbeds.length &&
    !composerCards.length &&
    !isAttachingQTube &&
    !isAttachingQuotedPost &&
    !isAttachingFile &&
    !attachProgress;
  const [wordsOnChain, setWordsOnChain] = useState(false);
  const wordsOnChainRef = useRef(false);
  const [chainTipOpen, setChainTipOpen] = useState(false);
  const replyTargetName = replyTarget?.name;
  const replyTargetIdentifier = replyTarget?.identifier;
  // It comes after the effect that writes text from outside into the field,
  // so it reads the field as it is now.
  useEffect(() => {
    const hasWords = text.trim().length > 0;
    let fits = false;
    if (chainSizable && hasWords && textMayFitOnChain(text)) {
      // As handlePost reads it: formatting is in the field, not in `text`.
      const lead = readComposerPublishPayload(contentEditableRef.current, text);
      const publishText = composeAroundCardEmbeds(lead.text, [], afterText);
      fits = postBodyFitsOnChain({
        text: publishText,
        richText: lead.richText,
        plainLinks: prunePlainQortalLinks(plainLinks, publishText),
        name: userName,
        replyTo:
          replyTargetName && replyTargetIdentifier
            ? { name: replyTargetName, identifier: replyTargetIdentifier }
            : undefined,
      });
    }
    // The first time the words grow too long for the chain, say where they
    // go instead. Not when media or a poll takes them off it.
    if (
      wordsOnChainRef.current &&
      !fits &&
      chainSizable &&
      hasWords &&
      !chainTipSeen()
    ) {
      rememberChainTipSeen();
      setChainTipOpen(true);
    }
    if (!hasWords) setChainTipOpen(false);
    wordsOnChainRef.current = fits;
    setWordsOnChain(fits);
    // formatState: bold or a list changes the published HTML, not `text`.
  }, [
    afterText,
    chainSizable,
    formatState,
    plainLinks,
    replyTargetIdentifier,
    replyTargetName,
    text,
    userName,
  ]);

  const hasComposerDraft = Boolean(
    text.trim() ||
      afterText.trim() ||
      detachedEmbeds.length ||
      media.length ||
      pollOptions ||
      quotedPost ||
      isAttachingQTube ||
      isAttachingQuotedPost ||
      isAttachingFile ||
      attachProgress ||
      showEmojiPicker ||
      showGifPicker ||
      showVideoMetadataDialog ||
      showFormatToolbar
  );
  const discardDraft = () => {
    if (draftSlot) clearComposerDraft(draftSlot);
    for (const item of mediaRef.current) {
      if (item.thumbnailPreview?.startsWith('blob:')) {
        URL.revokeObjectURL(item.thumbnailPreview);
      }
      if (
        item.preview.startsWith('blob:') &&
        item.preview !== item.thumbnailPreview
      ) {
        URL.revokeObjectURL(item.preview);
      }
    }
    if (pendingVideo?.preview.startsWith('blob:')) {
      URL.revokeObjectURL(pendingVideo.preview);
    }
    emptyComposer();
    setShowEmojiPicker(false);
    setShowGifPicker(false);
    setShowVideoMetadataDialog(false);
    setPendingVideo(null);
    setAttachMenuEl(null);
    setMobileOpen(false);
    setMobileDismissed(true);
    contentEditableRef.current?.blur();
  };

  const mobileCompact =
    !expanded &&
    !isEditing &&
    !isReplying &&
    !mobileOpen &&
    (mobileDismissed || !hasComposerDraft);

  // The field under the last card. It keeps its own DOM, like the fields
  // between cards, so it is moved with the blocks, never remade.
  const afterField = (
    <StyledContentEditable
      key="after-field"
      className="torq-composer-field"
      ref={afterEditorRef}
      contentEditable
      data-continuation="true"
      data-testid="composer-text-after-embed"
      data-placeholder="Write under the card"
      onFocus={() => {
        lastFocusedFieldRef.current = 'after';
        refreshFormatState();
      }}
      onKeyUp={refreshFormatState}
      onMouseUp={refreshFormatState}
      onInput={() => {
        const element = afterEditorRef.current;
        if (!element) return;
        adoptInlineImages(element);
        const plain = elementToPlainText(element);
        followPlainLinkEdit(afterText, plain);
        skipAfterDomSyncRef.current = true;
        setAfterText(plain);
        syncFieldMention('after', element);
      }}
      onKeyDown={handleListKeys}
      onPaste={(event) => handleComposerPaste(event, 'after')}
      suppressContentEditableWarning
    />
  );
  const cardGapField = (cardIndex: number) => {
    const gap = cardGaps[cardIndex];
    if (!gap) return null;
    return (
      <CardGapField
        key={`gap-${gap.id}`}
        gap={gap}
        formatText={formatTextWithHashtags}
        register={(id, element) => {
          if (element) gapEditorsRef.current.set(id, element);
          else gapEditorsRef.current.delete(id);
        }}
        onFocus={() => {
          lastFocusedFieldRef.current = gap.id;
          refreshFormatState();
        }}
        onCaretMove={refreshFormatState}
        onInput={(element) => {
          handleGapInput(gap.id, element);
          syncFieldMention(gap.id, element);
        }}
        onKeyDown={handleListKeys}
        onPaste={(event) => handleComposerPaste(event, gap.id)}
      />
    );
  };
  const composerBlockContent = (block: string): ReactNode => {
    const url = cardOfBlock(block);
    if (url !== null) {
      return (
        <ComposerConversationContext.Provider value={conversationChoice}>
          <CardEmbed
            url={url}
            plainLinks={plainLinks}
            onDismiss={keepEmbedAsLink}
          />
        </ComposerConversationContext.Provider>
      );
    }
    switch (block as PostBlockKind) {
      case 'quote':
        return quotedPost ? (
          <QuotedPostCard
            link={quotedPost}
            preview={quotedPreview}
            loading={isLoadingQuotedPreview && !quotedPreview}
            onRemove={() => {
              const url = quotedPost.url;
              setPlainLinks((current) => rememberPlainQortalLink(current, url));
              setQuotedPost(null);
              setQuotedPreview(null);
              const nextText = appendLinkIfMissing(text, url);
              skipDomSyncRef.current = true;
              setText(nextText);
              const editor = contentEditableRef.current;
              if (editor) {
                if (editorHasRichFormatting(editor)) {
                  const current = editor.innerText || editor.textContent || '';
                  if (!current.includes(url)) {
                    editor.append(
                      document.createTextNode(
                        `${current.trim() ? '\n\n' : ''}${url}`
                      )
                    );
                  }
                } else {
                  editor.innerHTML = formatTextWithHashtags(nextText);
                }
              }
            }}
          />
        ) : null;
      case 'gifs':
        return (
          <MediaPreviewContainer>
            {gifEntries.map(({ item, index }, position) => {
              // Pictures, files and videos show as the post will show
              // them; GIFs are tiles, moved among themselves.
              const prevGif = gifEntries[position - 1];
              const nextGif = gifEntries[position + 1];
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
                  {item.type === 'gif' && item.libraryGif ? (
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
                  ) : item.type === 'gif' && item.qdnImage ? (
                    <>
                      <MediaPreview
                        src={item.preview}
                        alt={qdnImageLabel(item.qdnImage)}
                      />
                      <VideoMetadataOverlay>
                        {qdnImageLabel(item.qdnImage)}
                      </VideoMetadataOverlay>
                    </>
                  ) : null}
                  <RemoveMediaButton
                    size="small"
                    aria-label={`Remove ${item.type} ${index + 1}`}
                    data-close-x="solid"
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={() => handleRemoveMedia(index)}
                  >
                    <CloseIcon fontSize="small" />
                  </RemoveMediaButton>
                  {gifEntries.length > 1 && (
                    <ReorderBar>
                      <ReorderButton
                        size="small"
                        aria-label={`Move ${item.type} left`}
                        disabled={!prevGif}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() =>
                          prevGif && handleMoveMedia(index, prevGif.index)
                        }
                      >
                        <ChevronLeftIcon fontSize="small" />
                      </ReorderButton>
                      <ReorderButton
                        size="small"
                        aria-label={`Move ${item.type} right`}
                        disabled={!nextGif}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={() =>
                          nextGif && handleMoveMedia(index, nextGif.index)
                        }
                      >
                        <ChevronRightIcon fontSize="small" />
                      </ReorderButton>
                    </ReorderBar>
                  )}
                </MediaPreviewItem>
              );
            })}
          </MediaPreviewContainer>
        );
      case 'audio':
      case 'files':
        return (
          <ComposerAttachments
            media={media}
            userName={userName}
            onEdit={setEditingFileIndex}
            onRemove={handleRemoveMedia}
            onMove={handleMoveMedia}
            onThumbnail={applyAttachmentThumbnail}
            only={block as 'audio' | 'files'}
          />
        );
      case 'poll':
        return pollOptions ? (
          <PollComposer
            anonymous={pollAnonymous}
            anonymousLocked={pollModeLocked}
            onAnonymousChange={(next) => {
              setPollAnonymous(next);
              if (next) {
                setPollVoteKey((current) => current || createAnonVoteKey());
              }
            }}
            options={pollOptions}
            onChange={setPollOptions}
            endsAt={pollEndsAtValue}
            onEndsAtChange={setPollEndsAt}
            voterRules={pollRules}
            onVoterRulesChange={setPollRules}
            weighting={pollWeighs}
            onWeightingChange={setPollWeighs}
            rulesLocked={pollModeLocked}
          />
        ) : null;
      case 'photos':
        return (
          <MediaContainer
            data-testid="composer-image-grid"
            sx={{ mt: 1, mb: 0, '&:hover': { transform: 'none' } }}
          >
            <MediaGrid count={imageEntries.length}>
              {imageEntries.map(({ item, index }, position) => {
                const prev = imageEntries[position - 1];
                const next = imageEntries[position + 1];
                return (
                  <ComposerImageCell
                    key={`${item.preview}-${index}`}
                    $dragging={dragIndex === index}
                    draggable
                    onDragStart={(event) => handleMediaDragStart(event, index)}
                    onDragOver={handleMediaDragOver}
                    onDrop={(event) => handleMediaDrop(event, index)}
                    onDragEnd={() => setDragIndex(null)}
                    sx={{
                      minHeight: mediaCellMinHeight(imageEntries.length),
                    }}
                  >
                    <ComposerImage
                      src={item.preview}
                      alt={item.file.name || `Image ${position + 1}`}
                    />
                    <RemoveMediaButton
                      size="small"
                      aria-label={`Remove image ${index + 1}`}
                      data-close-x="solid"
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={() => handleRemoveMedia(index)}
                    >
                      <CloseIcon fontSize="small" />
                    </RemoveMediaButton>
                    {imageEntries.length > 1 && (
                      <ReorderBar>
                        <ReorderButton
                          size="small"
                          aria-label="Move image left"
                          disabled={!prev}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={() =>
                            prev && handleMoveMedia(index, prev.index)
                          }
                        >
                          <ChevronLeftIcon fontSize="small" />
                        </ReorderButton>
                        <ReorderButton
                          size="small"
                          aria-label="Move image right"
                          disabled={!next}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={() =>
                            next && handleMoveMedia(index, next.index)
                          }
                        >
                          <ChevronRightIcon fontSize="small" />
                        </ReorderButton>
                      </ReorderBar>
                    )}
                  </ComposerImageCell>
                );
              })}
            </MediaGrid>
          </MediaContainer>
        );
      case 'video':
        return (
          <>
            {media.map((item, index) => {
              if (
                item.type !== 'video' ||
                (item.sourceUrl && parseSubscreenLink(item.sourceUrl))
              ) {
                return null;
              }
              const linked = item.existingVideo
                ? videosWithMetadata.find(
                    (video) =>
                      video.metadataIdentifier ===
                        item.existingVideo!.identifier &&
                      video.metadataName === item.existingVideo!.name
                  )
                : null;
              const metadata = item.existingVideo
                ? (linked?.metadata ?? null)
                : item.videoMetadata
                  ? uploadPreviewMetadata(
                      item.videoMetadata,
                      userName,
                      item.file
                    )
                  : null;
              return (
                <ComposerVideoEmbed
                  key={`video-${item.existingVideo?.identifier || item.preview}-${index}`}
                  display={videoDisplayOf(item)}
                  canShowCard={canShowVideoCard(item, isGroupPost)}
                  onDisplayChange={(display) => {
                    rememberQTubeDisplay(display);
                    setMedia((current) =>
                      current.map((entry, at) =>
                        at === index ? withVideoDisplay(entry, display) : entry
                      )
                    );
                  }}
                  onRemove={() => handleRemoveMedia(index)}
                  channel={item.existingVideo?.name || userName}
                  metadataIdentifier={item.existingVideo?.identifier || ''}
                  metadata={metadata}
                  localVideoSrc={item.existingVideo ? undefined : item.preview}
                  link={
                    item.sourceUrl && parseQTubeLink(item.sourceUrl)
                      ? item.sourceUrl
                      : undefined
                  }
                />
              );
            })}
            {media.map((item, index) => {
              if (!item.sourceUrl || !parseSubscreenLink(item.sourceUrl)) {
                return null;
              }
              const existingVideoMetadata =
                item.type === 'video' && item.existingVideo
                  ? videosWithMetadata.find(
                      (video) =>
                        video.metadataIdentifier ===
                        item.existingVideo!.identifier
                    )
                  : null;
              const metadata = existingVideoMetadata?.metadata;
              const titleLink = subscreenTitleLink(item.sourceUrl);
              if (!titleLink) return null;
              return (
                <QTubeTitleCard
                  key={`subscreen-${item.sourceUrl}-${index}`}
                  link={titleLink}
                  onDismiss={() => handleRemoveMedia(index)}
                  playback={
                    metadata?.videoReference
                      ? {
                          resource: metadata.videoReference,
                          poster: metadata.videoImage,
                          filename: metadata.filename,
                        }
                      : undefined
                  }
                />
              );
            })}
          </>
        );
      default:
        return null;
    }
  };
  const composerBlockLabel = (block: string): string => {
    if (cardOfBlock(block) !== null) return 'card';
    switch (block as PostBlockKind) {
      case 'quote':
        return 'quoted post';
      case 'gifs':
        return gifEntries.length === 1 ? 'GIF' : 'GIFs';
      case 'photos':
        return imageEntries.length === 1 ? 'photo' : 'photos';
      case 'files':
        return media.filter(
          (item) => item.type === 'file' && !isComposerAudioFile(item)
        ).length === 1
          ? 'file'
          : 'files';
      default:
        return block;
    }
  };
  let cardSlot = 0;
  const composerBlockItems: ComposerBlockItem[] = arrangedBlocks.map(
    (block) => {
      const isCard = cardOfBlock(block) !== null;
      const cardIndex = isCard ? cardSlot++ : -1;
      return {
        key: block,
        label: composerBlockLabel(block),
        content: composerBlockContent(block),
        // Text keeps its place when cards move: only the card goes.
        below: !isCard
          ? null
          : cardIndex < composerCards.length - 1
            ? cardGapField(cardIndex)
            : detachedEmbeds.length > 0
              ? afterField
              : null,
        ...(isCard
          ? {
              testId: 'composer-card-embed',
              handleTestId: 'composer-card-handle',
            }
          : {}),
      };
    }
  );

  // Shown once for a phone and once for a wider screen, one at a time. A
  // ringed avatar plays your Revs; the + starts a new one.
  const avatarImage = (
    <StyledAvatar name={userName} src={userAvatar} alt={userName} revRingTap>
      {userName[0]}
    </StyledAvatar>
  );
  const composerAvatar = newRevPlus ? (
    <AvatarSpot>
      {avatarImage}
      <NewRevPlus name={userName} />
    </AvatarSpot>
  ) : (
    avatarImage
  );

  const postDisabled =
    (!text.trim() &&
      !afterText.trim() &&
      media.length === 0 &&
      !poll &&
      !quotedPost &&
      detachedEmbeds.length === 0 &&
      chosenRevs.length === 0) ||
    isPublishing ||
    Boolean(groupKeyProblem);
  postShortcutRef.current = () => {
    if (!postDisabled && !postingRef.current) void handlePost();
  };

  return (
    <>
      <NewPostContainer
        ref={composerRootRef}
        data-compact={mobileCompact ? 'true' : 'false'}
        data-expanded={expanded ? 'true' : 'false'}
        data-reply={isReplying ? 'true' : 'false'}
        onPointerDown={() => {
          setMobileDismissed(false);
          setMobileOpen(true);
        }}
      >
        {!expanded && !isEditing && !isReplying && (
          <DiscardDraftButton
            className="torq-composer-discard"
            aria-label="Discard post"
            data-close-x="plain"
            data-has-draft={hasComposerDraft ? 'true' : 'false'}
            data-testid="discard-post"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={discardDraft}
          >
            <CloseIcon sx={{ fontSize: 18 }} />
          </DiscardDraftButton>
        )}
        {/* Desktop Avatar */}
        {hideAvatar ? null : <DesktopAvatar>{composerAvatar}</DesktopAvatar>}

        <InputSection className="torq-composer-body">
          {/* Mobile Header - Avatar inline with placeholder */}
          {hideAvatar ? null : (
            <MobileHeader
              className="torq-composer-avatar"
              onClick={() => contentEditableRef.current?.focus()}
            >
              {composerAvatar}
            </MobileHeader>
          )}

          <TextFieldWrapper className="torq-composer-field-wrap">
            <StyledContentEditable
              className="torq-composer-field"
              ref={contentEditableRef}
              contentEditable
              data-testid="new-post-composer"
              data-on-chain={wordsOnChain ? 'true' : undefined}
              data-placeholder={
                hasRevs
                  ? chosenRevs.length > 1
                    ? 'Say something about your Revs…'
                    : 'Say something about your Rev…'
                  : placeholder
              }
              onFocus={() => {
                lastFocusedFieldRef.current = 'lead';
                preloadEmojiPicker();
              }}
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
              onPaste={(e) => handleComposerPaste(e, 'lead')}
              suppressContentEditableWarning
            />
          </TextFieldWrapper>
          {chainTipOpen ? (
            <Box
              role="status"
              data-testid="composer-chain-tip"
              sx={{ fontSize: 12, color: 'text.secondary' }}
            >
              Longer posts are saved to QDN instead of the chain.
            </Box>
          ) : null}
          {showFormatToolbar && (
            <FormatToolbar
              active={formatState}
              onFormat={handleFormat}
              onList={handleList}
            />
          )}
          {hasRevs ? (
            <RevPostBlock
              items={revPost}
              select={
                isEditing
                  ? undefined
                  : { chosen: revChosen, onToggle: toggleRev }
              }
              ribbon={
                <RevPostRibbon
                  items={chosenRevs}
                  sharedAt={revSharedAt}
                  place="composer"
                />
              }
              onRemove={
                isEditing
                  ? undefined
                  : () => {
                      setRevPost([]);
                      setRevChosen(new Set());
                    }
              }
            />
          ) : null}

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
          {(isAttachingFile || attachProgress) && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
                {attachProgress || 'Attaching file…'}
              </Box>
              <LinearProgress />
            </Box>
          )}
          <ComposerBlocks
            blocks={composerBlockItems}
            leading={
              composerCards.length === 0 && detachedEmbeds.length > 0
                ? afterField
                : null
            }
            onMove={handleMoveBlock}
          />
          {(composerBlockItems.length > 1 ||
            imageEntries.length > 1 ||
            gifEntries.length > 1) && (
            <Box sx={{ fontSize: 12, color: 'text.secondary', mt: 0.5 }}>
              Drag or use the arrows to rearrange
            </Box>
          )}

          {groupKeyProblem && (
            <Box
              role="alert"
              data-testid="group-key-problem"
              sx={{ fontSize: 13, color: 'warning.main', mt: 0.75 }}
            >
              {groupKeyProblem}
            </Box>
          )}

          <ActionsBar className="torq-composer-actions">
            <MediaActions className="torq-composer-tools">
              {/* A Rev post is its Revs and your words. */}
              {!hasRevs ? (
                <>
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
                    accept={HUB_VIDEO_ACCEPT}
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
                    onClick={(event) => setAttachMenuEl(event.currentTarget)}
                    title="Add attachment"
                    aria-label="Add attachment"
                  >
                    <AttachFileIcon />
                  </IconButton>
                  <Menu
                    anchorEl={attachMenuEl}
                    open={Boolean(attachMenuEl)}
                    onClose={() => setAttachMenuEl(null)}
                  >
                    <MenuItem
                      onClick={() => {
                        setAttachMenuEl(null);
                        setShowPublishFiles(true);
                      }}
                    >
                      Publish Files
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        setAttachMenuEl(null);
                        setShowQdnAttach(true);
                      }}
                    >
                      Add from QDN
                    </MenuItem>
                  </Menu>

                  <IconButton
                    size="small"
                    color="primary"
                    onClick={() => {
                      if (pollOptions) {
                        setPollOptions(null);
                        setPollAnonymous(false);
                        setPollVoteKey(null);
                        setPollEndsAt(null);
                        setPollRules(null);
                        setPollWeighs('votes');
                        return;
                      }
                      setPollOptions(createEmptyPollDraft());
                      revealFieldForPollRef.current = true;
                      // Focus while the tap still counts, or a phone may not open
                      // the keyboard for the question.
                      const field = contentEditableRef.current;
                      if (field && document.activeElement !== field) {
                        field.focus({ preventScroll: true });
                        setPlainTextCaret(field, Number.MAX_SAFE_INTEGER);
                      }
                    }}
                    title={pollOptions ? 'Remove poll' : 'Add poll'}
                    aria-label={pollOptions ? 'Remove poll' : 'Add poll'}
                    sx={
                      pollOptions ? { bgcolor: 'action.selected' } : undefined
                    }
                  >
                    <PollIcon />
                  </IconButton>
                </>
              ) : null}

              <IconButton
                size="small"
                color="primary"
                onPointerEnter={preloadEmojiPicker}
                onPointerDown={(event) => {
                  // Keep the caret. preventDefault stops this tap from blurring
                  // the field, which on a phone closes the keyboard and drops
                  // the click.
                  event.preventDefault();
                  rememberEmojiCaret();
                  const now = Date.now();
                  if (now - emojiToggleAtRef.current < 400) return;
                  emojiToggleAtRef.current = now;
                  setShowEmojiPicker((open) => !open);
                }}
                onClick={() => {
                  const now = Date.now();
                  if (now - emojiToggleAtRef.current < 400) return;
                  emojiToggleAtRef.current = now;
                  rememberEmojiCaret();
                  setShowEmojiPicker((open) => !open);
                }}
                title="Add emoji"
              >
                <EmojiEmotionsIcon />
              </IconButton>

              <IconButton
                size="small"
                color="primary"
                onClick={() => {
                  focusComposer();
                  setShowEmojiPicker(false);
                  setShowFormatToolbar((open) => !open);
                }}
                title={
                  showFormatToolbar ? 'Hide text formatting' : 'Text formatting'
                }
                aria-label="Text formatting"
                aria-pressed={showFormatToolbar}
                sx={
                  showFormatToolbar ? { bgcolor: 'action.selected' } : undefined
                }
              >
                <TextFormatIcon />
              </IconButton>
            </MediaActions>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                minWidth: 0,
              }}
            >
              {/* Only show visibility selector when creating a new post (not editing or replying) */}
              {!isEditing &&
                !isReplying &&
                !hasRevs &&
                (postableGroups.length > 0 || visibility !== 'public') && (
                  <VisibilitySelector
                    size="small"
                    sx={phoneLayout ? { width: 64, minWidth: 64 } : undefined}
                  >
                    <Select
                      value={visibility}
                      onChange={(e) => setVisibility(String(e.target.value))}
                      displayEmpty
                      MenuProps={{
                        PaperProps: { sx: { maxHeight: 360, maxWidth: 320 } },
                      }}
                      inputProps={{
                        'aria-label':
                          visibility === 'public'
                            ? 'Public'
                            : `Only members of ${
                                audienceGroup(visibility)?.groupName ||
                                'the group'
                              }`,
                      }}
                      renderValue={(selected) => {
                        const id = String(selected);
                        if (id === 'public') {
                          return phoneLayout ? (
                            <PublicIcon fontSize="small" />
                          ) : (
                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                              }}
                            >
                              <PublicIcon fontSize="small" />
                              <span>Public</span>
                            </Box>
                          );
                        }
                        const group = audienceGroup(id);
                        const mark = (
                          <GroupAudienceIcon
                            groupId={Number(id)}
                            groupName={group?.groupName || ''}
                            ownerName={group?.ownerName}
                          />
                        );
                        if (phoneLayout) return mark;
                        return (
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1,
                              minWidth: 0,
                            }}
                          >
                            {mark}
                            <Box
                              component="span"
                              sx={{
                                minWidth: 0,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {group?.groupName || 'Encrypted'}
                            </Box>
                          </Box>
                        );
                      }}
                      sx={{
                        fontSize: '14px',
                        height: '36px',
                        '& .MuiSelect-select': {
                          padding: phoneLayout
                            ? '6px 28px 6px 8px'
                            : '8px 14px',
                        },
                        ...(phoneLayout
                          ? { '& .MuiSelect-icon': { right: 6, fontSize: 18 } }
                          : {}),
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
                      {postableGroups.length > 0 ? (
                        <ListSubheader
                          disableSticky
                          sx={{
                            lineHeight: 1.4,
                            pt: 1,
                            pb: 0.5,
                            fontSize: 12,
                          }}
                        >
                          Private groups: only members can read
                        </ListSubheader>
                      ) : null}
                      {postableGroups.map((group) => (
                        <MenuItem
                          key={group.groupId}
                          value={String(group.groupId)}
                        >
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1,
                              minWidth: 0,
                            }}
                          >
                            <GroupAudienceIcon
                              groupId={group.groupId}
                              groupName={group.groupName}
                              ownerName={group.ownerName}
                            />
                            <Box
                              component="span"
                              sx={{
                                minWidth: 0,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {group.groupName}
                            </Box>
                            {subscriptionGroupIds?.includes(group.groupId) ? (
                              <Box
                                component="span"
                                sx={{
                                  color: 'text.secondary',
                                  flexShrink: 0,
                                  fontSize: 12,
                                }}
                              >
                                Subscribers
                              </Box>
                            ) : null}
                          </Box>
                        </MenuItem>
                      ))}
                    </Select>
                  </VisibilitySelector>
                )}
              <PostButton
                className="torq-composer-post"
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title={`Post (${shortcutMod}Enter)`}
                disabled={postDisabled}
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
                        plainLinks,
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
              {/* Loads on first use; common emoji stay on offer if it can't. */}
              <EmojiPickerLoader
                onEmojiClick={handleEmojiClick}
                autoFocusSearch={false}
                emojiStyle={'native' as EmojiStyle}
                theme={
                  (theme.palette.mode === 'dark' ? 'dark' : 'light') as Theme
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
        <Suspense fallback={null}>
          <VideoMetadataDialog
            open={showVideoMetadataDialog}
            videoFile={pendingVideo?.file || null}
            videoPreview={pendingVideo?.preview || null}
            onConfirm={handleVideoMetadataConfirm}
            onCancel={handleVideoMetadataCancel}
            isEncrypted={visibility !== 'public'}
          />
        </Suspense>
      )}

      <AttachmentDetailsDialog
        open={editingFileIndex !== null}
        mode="edit"
        fileCount={attachmentCount}
        file={editingFileIndex !== null ? media[editingFileIndex]?.file : null}
        title={
          editingFileIndex !== null
            ? media[editingFileIndex]?.attachmentTitle ||
              media[editingFileIndex]?.existingAttachment?.title ||
              media[editingFileIndex]?.file.name
            : undefined
        }
        filename={
          editingFileIndex !== null
            ? media[editingFileIndex]?.attachmentFilename ||
              media[editingFileIndex]?.existingAttachment?.filename ||
              media[editingFileIndex]?.file.name
            : undefined
        }
        size={
          editingFileIndex !== null
            ? media[editingFileIndex]?.file.size ||
              media[editingFileIndex]?.existingAttachment?.size
            : undefined
        }
        mimeType={
          editingFileIndex !== null
            ? media[editingFileIndex]?.file.type ||
              media[editingFileIndex]?.existingAttachment?.mimeType
            : undefined
        }
        thumbnailPreview={
          editingFileIndex !== null
            ? media[editingFileIndex]?.thumbnailPreview ||
              media[editingFileIndex]?.preview
            : undefined
        }
        onCancel={() => {
          setEditingFileIndex(null);
        }}
        onConfirm={(details) => {
          if (editingFileIndex === null) return;
          applyAttachmentEdit(editingFileIndex, details);
        }}
      />
      <PublishFilesDialog
        open={showPublishFiles}
        onCancel={() => setShowPublishFiles(false)}
        onFiles={attachLocalFiles}
      />
      <QdnAttachmentDialog
        open={showQdnAttach}
        loading={isAttachingFile}
        progressLabel={attachProgress || undefined}
        onCancel={() => setShowQdnAttach(false)}
        onSubmit={(value) => {
          void handleQdnAttach(value);
        }}
      />

      {showMentionPopover &&
        createPortal(
          <MentionAutocomplete
            ref={mentionPopoverRef}
            query={mentionSearchQuery}
            suggestions={mentionRowNames}
            followedNames={followedNames}
            selectedIndex={selectedMentionIndex}
            isSearching={isMentionSearching}
            top={mentionPopoverPosition.top}
            left={mentionPopoverPosition.left}
            onSelect={handleMentionSelect}
            onHoverIndex={setSelectedMentionIndex}
            services={mentionServices}
            selectedChoice={selectedMentionChoice}
            onSelectApp={handleAppMentionSelect}
          />,
          document.body
        )}
      {hashtagMenu && (
        <ComposerHashtagMenu
          query={hashtagMenu.query}
          top={hashtagMenu.top}
          left={hashtagMenu.left}
          selectedIndex={selectedHashtagIndex}
          onOptions={setHashtagOptions}
          onHoverIndex={setSelectedHashtagIndex}
          onSelect={handleHashtagSelect}
        />
      )}
    </>
  );
}
