import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type UIEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  ButtonBase,
  CircularProgress,
  Dialog,
  IconButton,
  Typography,
  backdropClasses,
  dialogClasses,
} from '@mui/material';
import { keyframes, styled, type CSSObject } from '@mui/system';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import BrushIcon from '@mui/icons-material/Brush';
import { RevStickersIcon } from './RevStickersIcon';
import UndoIcon from '@mui/icons-material/Undo';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FitScreenIcon from '@mui/icons-material/FitScreen';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import ZoomOutMapIcon from '@mui/icons-material/ZoomOutMap';
import { showError, showSuccess, useGlobal, usePublish } from 'qapp-core';
import { useAtomValue, useSetAtom } from 'jotai';
import { revShareOfferAtom } from '../../state/global/revShareOffer';
import { revPostOfferAtom, revsHiddenAtom } from '../../state/global/settings';
import type { RevPostItem } from '../../utils/revPost';
import type { EmojiClickData, EmojiStyle, Theme } from 'emoji-picker-react';
import { ConfirmDialog } from '../ConfirmDialog';
import { GifPicker } from '../GifPicker';
import { QortalAvatar } from '../QortalAvatar';
import { RevDrawCanvas, RevDrawTool } from './RevDrawTool';
import { RevStage } from './RevStage';
import {
  RevLikeEmojiPicker,
  RevLinkPicker,
  RevMentionPicker,
  RevPhotoSheet,
  RevPollTool,
  RevStickerTray,
  type RevPhotoPlace,
  type RevPollDraft,
  type RevStickerKind,
} from './RevStickerTools';
import { RevTextTool, type RevTextDraft } from './RevTextTool';
import { RevBatchStrip, type RevBatchThumb } from './RevBatchStrip';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import { useQortalFullScreen } from '../../hooks/useQortalFullScreen';
import { useMediaInfo } from '../../hooks/useMediaInfo';
import {
  REV_MEDIA_ID,
  useRevLayerGestures,
} from '../../hooks/useRevLayerGestures';
import { useSteadyHeight } from '../../hooks/useSteadyHeight';
import { EmojiPickerLoader, preloadEmojiPicker } from '../EmojiPickerLoader';
import {
  addOwnPendingRevsAtom,
  type RevEditTarget,
} from '../../state/global/revs';
import { revEditorSeedAtom } from '../../state/global/revCompose';
import { refreshRevTray } from '../../hooks/useRevTray';
import { rememberArchivedRevDocument } from '../../hooks/useUserRevArchive';
import { forgetRev, prepareRev } from '../../utils/revReadiness';
import {
  REV_BATCH_WARN_BYTES,
  REV_MAX_BATCH,
  REV_MAX_LAYERS,
  REV_MAX_PHOTO_LAYERS,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import { clipboardImageFiles, isImageFile } from '../../utils/pastedImages';
import {
  isGifFile,
  isVideoFile,
  markQdnRepublished,
  qdnArbitraryUrl,
} from '../../utils/qdnAttachments';
import {
  HUB_VIDEO_ACCEPT,
  hubPlaybackMime,
  unsupportedHubVideoMessage,
  videoPublishFile,
} from '../../utils/videoPlayback';
import {
  REV_DEFAULT_BACKGROUND,
  REV_TEXT_DEFAULT_SIZE,
  cleanRevText,
  countRevPhotos,
  isRevBakeable,
  isRevLikeEmoji,
  isRevPostLink,
  nextStickerVariant,
  REV_POST_CARD_DEFAULT_VARIANT,
  restackRevLayer,
  sortRevLayers,
  type RevBaked,
  type RevDocument,
  type RevFrame,
  type RevImageLayer,
  type RevLayer,
  type RevPostSnapshot,
  type RevTextLayer,
  type RevTransform,
} from '../../utils/revLayers';
import { loadRevPostCard } from '../../utils/revPostCard';
import {
  makeRevThumb,
  stillFromVideo,
  videoStillReady,
} from '../../utils/revEditorPictures';
import {
  exportDrawing,
  hasVisibleStrokes,
  type RevStroke,
} from '../../utils/revDrawing';
import {
  bakeRevPhoto,
  captureVideoFrame,
  encodeCanvas,
  defaultRevFrame,
  drawRevComposite,
  fillScale,
  loadImage,
  prepareRevImage,
  prepareRevPhoto,
  readImageSize,
  readVideoDetails,
  renderRevPoster,
  revPhotoStartScale,
  REV_VIDEO_LIMIT_TEXT,
  revVideoProblem,
  type RevCompositePhoto,
} from '../../utils/revMedia';
import {
  clearRevDraft,
  createRevDraftAutosave,
  deleteRevDraftFiles,
  loadRevDraft,
  newRevDraftId,
  putRevDraftFiles,
  putRevDraftPhoto,
  revDraftsSupported,
  type RevDraft,
  type RevDraftAutosave,
  type RevDraftFileResult,
} from '../../utils/revDrafts';
import {
  fetchRevDocument,
  publishRevBatch,
  publishRevEdit,
  revFilename,
  type RevBatchItem,
  type RevEditItem,
  type RevRow,
} from '../../utils/revQdn';
import { REV_IMAGE_QUALITY } from '../../constants/revs';
import {
  REV_EASE_IN,
  REV_EASE_OUT,
  REV_SPRING,
  canAnimate,
  playMotion,
  stopMotion,
} from '../../utils/revMotion';
import { FriendlyError } from '../../utils/friendlyError';
import { failureText } from '../../utils/showFailure';
import { isHubDecline } from '../../utils/hubDecline';

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
const REV_ACCEPT = [PHOTO_ACCEPT, HUB_VIDEO_ACCEPT].join(',');

/** Behind the media: a blur of it, then plain colours, one tap at a time. */
const BACKGROUNDS = [
  REV_DEFAULT_BACKGROUND,
  '#000000',
  '#ffffff',
  '#1d2733',
  '#5eb049',
  '#84aff0',
  '#7856ff',
  '#f91880',
];

type PickedMedia = {
  file: File;
  url: string;
  mimeType: string;
  width: number;
  height: number;
} & (
  | { type: 'image' }
  | {
      type: 'video';
      durationMs: number;
      stillUrl: string | null;
      /** The still itself, kept with the draft. */
      still: Blob | null;
    }
);

/** A photo stuck on a Rev, made smaller already, as the editor holds it. */
interface PickedPhoto {
  file: File;
  url: string;
}

/** How long the editor takes to slide away when it closes. */
const LEAVE_MS = 240;
/** How long a sticker dropped on the bin takes to shrink into it. */
const BIN_MS = 180;
/** How long a new caption or sticker keeps its pop-in tag. */
const FRESH_MS = 400;
/** How long the draft may take to open before the editor goes on without it. */
const DRAFT_OPEN_MS = 8000;
/** How long closing waits for picked files to be kept in the draft. */
const CLOSE_WAIT_MS = 5000;
/** How long Share waits for a video on the stage to show its picture. */
const STILL_WAIT_MS = 8000;
/** How long a Rev taken out of the set can be put back. */
const UNDO_REMOVE_MS = 8000;

const slideUp = keyframes({
  from: { opacity: 0, transform: 'translateY(7%)' },
  to: { opacity: 1, transform: 'none' },
});

const zoomIn = keyframes({
  from: { opacity: 0, transform: 'scale(0.96)' },
  to: { opacity: 1, transform: 'none' },
});

const fadeIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const riseIn = keyframes({
  from: { opacity: 0, transform: 'translateY(16px)' },
  to: { opacity: 1, transform: 'none' },
});

const popIn = keyframes({
  from: { opacity: 0, transform: 'scale(0.6)' },
  to: { opacity: 1, transform: 'none' },
});

// The spring overshoots a little past full size before it settles. Scale is
// its own property here, apart from the transform the gestures write.
const layerPop = keyframes({
  from: { opacity: 0, scale: '0.4' },
  to: { opacity: 1, scale: '1' },
});

const labelIn = keyframes({
  from: { opacity: 0, transform: 'translateY(6px)' },
  to: { opacity: 1, transform: 'none' },
});

const choicePop = keyframes({
  '0%': { transform: 'scale(0.4)' },
  '60%': { transform: 'scale(1.25)' },
  '100%': { transform: 'scale(1)' },
});

const EditorDialog = styled(Dialog)({
  '& .MuiDialog-paper': {
    position: 'relative',
    backgroundColor: '#000',
    color: '#fff',
    overflow: 'hidden',
    margin: 0,
    // A phone-shaped window settles in on a desktop...
    '@media (min-width: 1001px)': {
      height: 'min(92vh, 940px)',
      width: 'calc(min(92vh, 940px) * 9 / 16)',
      maxWidth: '92vw',
      maxHeight: 'none',
      borderRadius: 16,
      animation: `${zoomIn} 0.3s ${REV_EASE_OUT}`,
    },
    // ...and on a phone the editor slides up from the bottom.
    '@media (max-width: 1000px)': {
      width: '100%',
      maxWidth: '100%',
      height: 'var(--torq-app-height)',
      maxHeight: 'var(--torq-app-height)',
      borderRadius: 0,
      animation: `${slideUp} 0.3s ${REV_EASE_OUT}`,
    },
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  },
  '& .MuiBackdrop-root': {
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
  },
});

const Screen = styled('div')({
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
});

// The top and bottom bars fade out while a tool is open or a sticker is held,
// and back in after.
const chromeFade: CSSObject = {
  animation: `${fadeIn} 0.3s ease-out`,
  transition: 'opacity 0.2s ease',
  '&[data-hidden="true"]': { opacity: 0 },
  '&[data-hidden="true"] > *': { pointerEvents: 'none' },
};

const TopBar = styled('div')({
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  zIndex: 3,
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: 'max(8px, env(safe-area-inset-top)) 8px 24px',
  background: 'linear-gradient(rgba(0, 0, 0, 0.45), transparent)',
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'auto' },
  '& .MuiIconButton-root': {
    color: '#fff',
    filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
    transition: 'background-color 150ms ease, scale 0.14s ease',
    '&:active': { scale: '0.92' },
  },
  // Undo pops in once there is something to undo.
  '& [data-pop]': { animation: `${popIn} 0.26s ${REV_SPRING}` },
  ...chromeFade,
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
    '& .MuiIconButton-root': {
      transition: 'none',
      '&:active': { scale: 'none' },
    },
    '& [data-pop]': { animation: 'none' },
  },
});

const ToolGroup = styled('div')({
  marginLeft: 'auto',
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  transition: 'opacity 0.2s ease',
  // Nothing changes while the set is being posted.
  '&[inert]': { opacity: 0.45 },
});

const BackgroundDot = styled('span')({
  width: 22,
  height: 22,
  borderRadius: '50%',
  border: '2px solid #fff',
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.5)',
  background:
    'conic-gradient(from 210deg, #84aff0, #7856ff, #f91880, #ffb800, #5eb049, #84aff0)',
});

// Sizes inside a caption are divided by the stage and caption scales, so
// the outline and handle stay the same size on screen.
const onScreen = (px: number) =>
  `calc(${px}px / var(--rev-scale, 1) / var(--layer-scale, 1))`;

const StageArea = styled('div')({
  position: 'absolute',
  inset: 0,
  touchAction: 'none',
  '& [data-rev-layer][data-active="true"]': { cursor: 'grabbing' },
  '& [data-rev-layer]:focus-visible': {
    outline: `${onScreen(2)} solid #fff`,
    outlineOffset: onScreen(8),
  },
  '@media (hover: hover)': {
    '& [data-rev-layer]:hover, & [data-rev-layer][data-active="true"]': {
      outline: `${onScreen(2)} dashed rgba(255, 255, 255, 0.8)`,
      outlineOffset: onScreen(8),
    },
    '& [data-rev-layer]:hover [data-rev-handle], & [data-rev-layer][data-active="true"] [data-rev-handle], & [data-rev-layer]:focus-visible [data-rev-handle]':
      { opacity: 1 },
  },
  // Phones turn and size captions with two fingers instead.
  '@media (hover: none)': {
    '& [data-rev-handle]': { display: 'none' },
  },
  // A new caption or sticker pops in. The box itself carries the transform
  // the gestures write, so its content is what moves.
  '& [data-rev-layer][data-fresh="true"] > :not([data-rev-handle])': {
    animation: `${layerPop} 0.32s ${REV_SPRING}`,
  },
  // One on its way into the bin shows no outline or handle.
  '& [data-rev-layer][data-leaving]': {
    outline: 'none',
    pointerEvents: 'none',
  },
  '& [data-rev-layer][data-leaving] [data-rev-handle]': { display: 'none' },
  '@media (prefers-reduced-motion: reduce)': {
    '& [data-rev-layer][data-fresh="true"] > :not([data-rev-handle])': {
      animation: 'none',
    },
  },
});

const RotateHandle = styled('span')({
  position: 'absolute',
  right: onScreen(-8),
  top: onScreen(-8),
  width: onScreen(30),
  height: onScreen(30),
  transform: 'translate(50%, -50%)',
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#fff',
  color: '#111',
  boxShadow: '0 1px 6px rgba(0, 0, 0, 0.45)',
  cursor: 'alias',
  opacity: 0,
  transition: 'opacity 0.15s ease',
  '& svg': { width: '70%', height: '70%' },
});

const Guide = styled('div')(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  pointerEvents: 'none',
  opacity: 0,
  backgroundColor: theme.palette.success.main,
  boxShadow: '0 0 4px rgba(0, 0, 0, 0.35)',
  '&[data-show="true"]': { opacity: 1 },
  '&[data-axis="vertical"]': { top: 0, bottom: 0, left: '50%', width: 1.5 },
  '&[data-axis="horizontal"]': { left: 0, right: 0, top: '50%', height: 1.5 },
}));

const AngleReadout = styled('div')(({ theme }) => ({
  position: 'absolute',
  top: 'max(64px, calc(env(safe-area-inset-top) + 56px))',
  left: '50%',
  zIndex: 4,
  transform: 'translateX(-50%)',
  padding: '4px 12px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 750,
  fontVariantNumeric: 'tabular-nums',
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.6)',
  pointerEvents: 'none',
  opacity: 0,
  '&[data-show="true"]': { opacity: 1 },
  '&[data-snapped="true"]': { backgroundColor: theme.palette.success.main },
}));

// The set's strip above, the like choice and Share below.
const BottomBar = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 3,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '20px 14px max(14px, calc(env(safe-area-inset-bottom) + 10px))',
  background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.45))',
  // Only what is in the rows takes taps; the gaps between leave the stage
  // to its gestures.
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'none' },
  '& > * > *': { pointerEvents: 'auto' },
  ...chromeFade,
  '&[data-hidden="true"] > * > *': { pointerEvents: 'none' },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
  },
});

const BarRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  minWidth: 0,
});

const StripRow = styled(BarRow)({
  // The strip's own padding makes room for the lifted thumb; this lines
  // its first thumb up with the like choice.
  marginLeft: -4,
  '& .MuiIconButton-root': {
    flexShrink: 0,
    color: '#fff',
    filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
    transition: 'background-color 150ms ease, scale 0.14s ease',
    '&:active': { scale: '0.92' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    '& .MuiIconButton-root': {
      transition: 'none',
      '&:active': { scale: 'none' },
    },
  },
});

// Only a slow draft shows it, so a quick one doesn't flash.
const Opening = styled('div')({
  animation: `${fadeIn} 0.3s ease-out 0.2s backwards`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

// Under the picker when the draft on this device couldn't be opened.
const DraftTroubleNote = styled('div')({
  width: 'min(100%, 320px)',
  marginTop: 16,
  padding: '12px 14px',
  borderRadius: 14,
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
  color: 'rgba(255, 255, 255, 0.86)',
  fontSize: 14,
  lineHeight: 1.45,
  textAlign: 'center',
  '& .MuiButtonBase-root': {
    display: 'flex',
    margin: '6px auto 0',
    padding: '6px 12px',
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 800,
    color: '#84aff0',
  },
  '& .MuiButtonBase-root:focus-visible': { outline: '2px solid #fff' },
});

// "Rev removed · Undo", above the strip for a moment after one is taken out.
const RemovedNote = styled('div')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 4px 4px 14px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 600,
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.72)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
  animation: `${riseIn} 0.22s ${REV_EASE_OUT}`,
  '& .MuiButtonBase-root': {
    padding: '6px 12px',
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 800,
    color: '#84aff0',
  },
  '& .MuiButtonBase-root:focus-visible': { outline: '2px solid #fff' },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const ShareButton = styled(ButtonBase)(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 10,
  padding: '7px 18px 7px 7px',
  borderRadius: 999,
  fontSize: 15,
  fontWeight: 750,
  backgroundColor: '#fff',
  color: '#111',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
  transition: 'opacity 0.2s ease, scale 0.14s ease',
  '&:active': { scale: '0.92' },
  '&.Mui-disabled': { opacity: 0.7 },
  '& .MuiCircularProgress-root': { color: theme.palette.primary.main },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
}));

// What the Rev's like button will show; tapping it offers others.
const LikeChoice = styled(ButtonBase)({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  padding: '7px 14px 7px 10px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 700,
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.42)',
  border: '1px solid rgba(255, 255, 255, 0.22)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
  transition: 'background-color 150ms ease, scale 0.14s ease',
  '&:hover': { backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  '&:active': { scale: '0.92' },
  '&.Mui-disabled': { opacity: 0.6 },
  '& .choice': {
    display: 'inline-flex',
    fontSize: 21,
    lineHeight: 1,
    animation: `${choicePop} 0.32s ${REV_SPRING}`,
  },
  '& .choice svg': { fontSize: 21, color: '#ff3b5c' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
    '& .choice': { animation: 'none' },
  },
});

// "Share Rev" and "Posting" rise into place as they swap.
const ShareLabel = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 10,
  animation: `${labelIn} 0.22s ${REV_EASE_OUT}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

// Always there while editing, so it can spring in when a sticker is picked
// up and out when it is let go.
const Trash = styled('div')({
  position: 'absolute',
  left: '50%',
  bottom: 'max(28px, calc(env(safe-area-inset-bottom) + 20px))',
  zIndex: 4,
  width: 56,
  height: 56,
  marginLeft: -28,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: '2px solid rgba(255, 255, 255, 0.85)',
  backgroundColor: 'rgba(0, 0, 0, 0.35)',
  color: '#fff',
  pointerEvents: 'none',
  opacity: 0,
  scale: '0.5',
  transition: `opacity 0.16s ease, scale 0.2s ${REV_EASE_IN}, transform 0.2s ${REV_SPRING}`,
  // The red for a sticker held over the bin fades in over the ring, under
  // the icon.
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: -2,
    zIndex: -1,
    borderRadius: '50%',
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    opacity: 0,
    transition: 'opacity 0.15s ease',
  },
  '&[data-show="true"]': {
    opacity: 1,
    scale: '1',
    transition: `opacity 0.16s ease, scale 0.34s ${REV_SPRING}, transform 0.2s ${REV_SPRING}`,
  },
  '&[data-over="true"]': { transform: 'scale(1.25)' },
  '&[data-over="true"]::before': { opacity: 1 },
  '@media (prefers-reduced-motion: reduce)': {
    '&, &[data-show="true"], &::before': { transition: 'none' },
  },
});

const PickScreen = styled(Screen)({
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background:
    'radial-gradient(120% 80% at 50% 0%, rgba(132, 175, 240, 0.22), transparent 60%), #0b0c10',
});

const PickCard = styled(ButtonBase)({
  width: 'min(100%, 320px)',
  aspectRatio: '9 / 13',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  padding: 24,
  borderRadius: 22,
  border: '2px dashed rgba(255, 255, 255, 0.35)',
  backgroundColor: 'rgba(255, 255, 255, 0.04)',
  color: '#fff',
  textAlign: 'center',
  transition:
    'border-color 0.2s ease, background-color 0.2s ease, scale 0.16s ease',
  '&:hover, &[data-drop="true"]': {
    borderColor: 'rgba(255, 255, 255, 0.75)',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  '&:active': { scale: '0.98' },
  '& .MuiSvgIcon-root': { fontSize: 52, opacity: 0.9 },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'border-color 0.2s ease, background-color 0.2s ease',
    '&:active': { scale: 'none' },
  },
});

const PickClose = styled(IconButton)({
  position: 'absolute',
  top: 'max(8px, env(safe-area-inset-top))',
  left: 8,
  color: '#fff',
  transition: 'background-color 150ms ease, scale 0.14s ease',
  '&:active': { scale: '0.92' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
});

// Fades in while its picker rises. The spinner keeps its own spin.
const EmojiShade = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 6,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 8,
  padding: 'max(10px, env(safe-area-inset-top)) 12px 12px',
  backgroundColor: 'rgba(0, 0, 0, 0.72)',
  animation: `${fadeIn} 0.22s ${REV_EASE_OUT}`,
  '& > :not(.MuiCircularProgress-root)': {
    animation: `${riseIn} 0.22s ${REV_EASE_OUT}`,
  },
  '& > .MuiIconButton-root': {
    alignSelf: 'flex-start',
    color: '#fff',
    transition: 'background-color 150ms ease, scale 0.14s ease',
    '&:active': { scale: '0.92' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    '& > :not(.MuiCircularProgress-root)': { animation: 'none' },
    '& > .MuiIconButton-root': {
      transition: 'none',
      '&:active': { scale: 'none' },
    },
  },
});

/** What the editor changes, together, so one undo step covers any edit. */
interface EditState {
  frame: RevFrame;
  layers: RevLayer[];
  strokes: RevStroke[];
}

const UNDO_STEPS = 50;

type Tool =
  | 'stickers'
  | 'mention'
  | 'link'
  | 'poll'
  | 'gif'
  | 'emoji'
  // A photo layer's place: front, back, or behind the main photo.
  | 'photo'
  | 'draw'
  // The like button's emoji: a few to pick from, then all of them.
  | 'like'
  | 'like-more';

/** Props for one layer's box on the stage, with its pop-in tag. */
type LayerBoxProps = HTMLAttributes<HTMLDivElement> & {
  'data-fresh'?: 'true';
};

const NEW_LAYER_PLACE = {
  x: REV_STAGE_WIDTH / 2,
  y: REV_STAGE_HEIGHT * 0.42,
  scale: 1,
  rotation: 0,
};

type NewLayer =
  | Omit<
      Extract<RevLayer, { type: 'mention' }>,
      'id' | 'z' | keyof RevTransform
    >
  | Omit<Extract<RevLayer, { type: 'link' }>, 'id' | 'z' | keyof RevTransform>
  | Omit<Extract<RevLayer, { type: 'emoji' }>, 'id' | 'z' | keyof RevTransform>
  | Omit<Extract<RevLayer, { type: 'gif' }>, 'id' | 'z' | keyof RevTransform>
  | Omit<Extract<RevLayer, { type: 'poll' }>, 'id' | 'z' | keyof RevTransform>;

function layerLabel(layer: RevLayer): string {
  switch (layer.type) {
    case 'text':
      return `Edit text: ${layer.text}`;
    case 'mention':
      return `Mention @${layer.name}`;
    case 'link':
      return isRevPostLink(layer.url) ? 'Post card' : 'Link sticker';
    case 'emoji':
      return `Emoji ${layer.emoji}`;
    case 'gif':
      return 'GIF sticker';
    case 'poll':
      return 'Poll sticker';
    case 'image':
      return 'Photo';
  }
}

function topZ(layers: RevLayer[]): number {
  return layers.reduce((top, item) => Math.max(top, item.z), 0);
}

const NEW_TEXT: RevTextDraft = {
  text: '',
  style: 'classic',
  color: '#ffffff',
  background: 'none',
  align: 'center',
  size: REV_TEXT_DEFAULT_SIZE,
};

let layerCounter = 0;
function newLayerId(): string {
  layerCounter += 1;
  return `t${Date.now().toString(36)}${layerCounter}`;
}

function textDraftOf(layer: RevTextLayer): RevTextDraft {
  const { text, style, color, background, backgroundColor, align, size } =
    layer;
  return { text, style, color, background, backgroundColor, align, size };
}

/** Torq's own words for what went wrong, else `fallback`; the rest is logged. */
function errorText(error: unknown, fallback: string): string {
  return failureText(error, fallback, 'Rev editor');
}

function releaseMedia(media: PickedMedia | null) {
  if (!media) return;
  URL.revokeObjectURL(media.url);
  if (media.type === 'video' && media.stillUrl) {
    URL.revokeObjectURL(media.stillUrl);
  }
}

/** A Rev's pictures are let go of: its photo or video, and its photos. */
function releaseRev(rev: BatchRev) {
  releaseMedia(rev.media);
  rev.photos.forEach((photo) => URL.revokeObjectURL(photo.url));
}

/** One Rev of the set being made. */
interface BatchRev {
  /** This device's id for it: its draft files' key and its undo history's. */
  id: string;
  /** Made once, never on an edit, so the stage fades in only on a switch. */
  media: PickedMedia;
  edit: EditState;
  /**
   * Pictures of its photo layers, by layer id. Only ever added to, so Undo
   * can bring back a photo taken off.
   */
  photos: ReadonlyMap<string, PickedPhoto>;
  /** The like button's emoji; null keeps the heart. */
  likeEmoji: string | null;
  /** Reserved by a Share that didn't finish; the next one overwrites it. */
  identifier?: string;
  /** Its photo or video is written into the draft on this device. */
  kept: boolean;
  /** Writing it into the draft failed: its thumb is marked. */
  lost?: boolean;
  /**
   * Editing a published Rev: its drawing as published, under the strokes.
   * Only its picture is on QDN, so new strokes go over it.
   */
  drawingBase?: HTMLImageElement | null;
}

/** Why the draft on this device couldn't be opened. */
type DraftTrouble = 'unreadable' | 'newer' | 'timeout';

/** What the editor is asking before it goes on. */
type Ask =
  | { kind: 'discard'; count: number; drafts: boolean }
  | {
      kind: 'close';
      count: number;
      /** Where in the set the Revs that would be lost are. */
      lostAt: number[];
      /**
       * Why: no drafts on this device, none without a name, a draft here
       * that couldn't be opened, or the Revs couldn't be kept.
       */
      reason: 'unsupported' | 'signed-out' | 'blocked' | 'unkept';
    }
  | { kind: 'share-large'; count: number; bytes: number }
  // Closing a published Rev being edited, with changes not saved.
  | { kind: 'discard-edit'; count: 1 };

/** A Rev just taken out of the set, kept for a moment so it can be put back. */
interface Removed {
  rev: BatchRev;
  /** Where it was. */
  index: number;
  history?: EditState[];
}

/** The set as its draft keeps it: the Revs whose files are kept, in order. */
function toDraft(
  name: string,
  list: BatchRev[],
  at: number,
  batchId: string | undefined
): RevDraft {
  const kept = list.filter((rev) => rev.kept);
  return {
    name,
    revs: kept.map(({ id, media, edit, likeEmoji, identifier }) => ({
      id,
      media: {
        type: media.type,
        mimeType: media.mimeType,
        width: media.width,
        height: media.height,
        ...(media.type === 'video' && { durationMs: media.durationMs }),
        fileName: media.file.name,
        size: media.file.size,
      },
      edit,
      likeEmoji,
      ...(identifier && { identifier }),
    })),
    active: Math.max(0, kept.indexOf(list[at])),
    ...(batchId && { batchId }),
    updatedAt: Date.now(),
  };
}

/** Photos are made smaller before they go, so they count at most this. */
const PHOTO_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Roughly how much sharing the set uploads. */
function uploadBytes(list: BatchRev[]): number {
  return list.reduce(
    (sum, rev) =>
      sum +
      (rev.media.type === 'video'
        ? rev.media.file.size
        : Math.min(rev.media.file.size, PHOTO_UPLOAD_BYTES)) +
      rev.edit.layers.reduce(
        (photos, layer) => photos + (rev.photos.get(layer.id)?.file.size ?? 0),
        0
      ),
    0
  );
}

/** Its photo layers in paint order, each with its picture. */
function photosOf(
  rev: BatchRev
): { layer: RevImageLayer; photo: PickedPhoto }[] {
  return sortRevLayers(rev.edit.layers).flatMap((layer) => {
    const photo = layer.type === 'image' && rev.photos.get(layer.id);
    return layer.type === 'image' && photo ? [{ layer, photo }] : [];
  });
}

/**
 * Photo layers to draw into a canvas. With `required`, a picture that won't
 * load fails it; without, that photo is left out.
 */
async function compositePhotos(
  rev: BatchRev,
  required: boolean
): Promise<RevCompositePhoto[]> {
  const loaded = await Promise.all(
    photosOf(rev).map(async ({ layer, photo }) => {
      const source = required
        ? await loadImage(photo.url)
        : await loadImage(photo.url).catch(() => null);
      return source ? [{ layer, source }] : [];
    })
  );
  return loaded.flat();
}

/**
 * A photo with what covers it drawn in, encoded as it will be published, or
 * null when nothing covers it.
 */
async function bakePhoto(
  source: Blob | CanvasImageSource,
  size: { width: number; height: number },
  frame: RevFrame,
  layers: RevLayer[],
  photos: RevCompositePhoto[],
  strokes: RevStroke[],
  drawingBase?: CanvasImageSource | null
): Promise<{ canvas: HTMLCanvasElement; blob: Blob } | null> {
  let picture: CanvasImageSource;
  if (source instanceof Blob) {
    const url = URL.createObjectURL(source);
    try {
      picture = await loadImage(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    picture = source;
  }
  const canvas = bakeRevPhoto(
    picture,
    size,
    frame,
    layers,
    photos,
    strokes,
    drawingBase
  );
  if (!canvas) return null;
  return { canvas, blob: await encodeCanvas(canvas, REV_IMAGE_QUALITY) };
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * An edited photo Rev: what covers it now that isn't in its picture yet is
 * drawn in, over what already is. What was drawn in stays in the picture,
 * moved or not, so a face covered once stays covered. Only what still sits
 * where it was drawn in counts as in the picture; with the photo moved,
 * nothing does, and all of it is drawn in again where it is now.
 */
async function bakeEdit(
  published: CanvasImageSource,
  original: RevDocument,
  state: EditState,
  photos: RevCompositePhoto[],
  drawingBase: CanvasImageSource | null | undefined,
  hasDrawing: boolean
): Promise<{
  baked: RevBaked | null;
  canvas?: HTMLCanvasElement;
  blob?: Blob;
}> {
  // Only where the photo sits matters: a new background colour leaves
  // what is drawn into it where it was.
  const sameFrame = sameJson(state.frame.media, original.frame.media);
  const before = sameFrame ? original.baked : undefined;
  const kept = new Set(
    (before?.layers ?? []).filter((id) => {
      const was = original.layers.find((layer) => layer.id === id);
      const now = state.layers.find((layer) => layer.id === id);
      return Boolean(was && now && sameJson(was, now));
    })
  );
  const toBake = state.layers.filter(
    (layer) => isRevBakeable(layer) && !kept.has(layer.id)
  );
  // The published drawing is in the picture already unless it never was,
  // or the photo moved under it.
  const base = before?.drawing ? null : drawingBase;
  const covered = await bakePhoto(
    published,
    { width: original.media.width, height: original.media.height },
    state.frame,
    toBake,
    photos,
    state.strokes,
    base
  );
  const drawingIn =
    hasDrawing &&
    (Boolean(before?.drawing) ||
      Boolean(base) ||
      hasVisibleStrokes(state.strokes));
  const layers = state.layers
    .filter(
      (layer) =>
        isRevBakeable(layer) &&
        (kept.has(layer.id) || Boolean(covered && toBake.includes(layer)))
    )
    .map((layer) => layer.id);
  const baked: RevBaked | null =
    layers.length || (drawingIn && (covered || before?.drawing))
      ? { layers, ...(drawingIn && { drawing: true as const }) }
      : null;
  return covered ? { baked, ...covered } : { baked };
}

function hasUndo(histories: Map<string, EditState[]>, id?: string): boolean {
  return Boolean(id && histories.get(id)?.length);
}

/** "Rev 3", "Revs 2 and 3" or "Revs 1, 2 and 4", from places in the set. */
function revNames(places: number[]): string {
  const numbers = places.map((place) => String(place + 1));
  const last = numbers.pop();
  return numbers.length
    ? `Revs ${numbers.join(', ')} and ${last}`
    : `Rev ${last}`;
}

/** What a Rev's strip thumbnail is made from. */
function thumbSource(media: PickedMedia): Blob | null {
  return media.type === 'video' ? media.still : media.file;
}

function thumbOf(
  { id, media, lost }: BatchRev,
  thumbs: ReadonlyMap<string, string | null>
): RevBatchThumb {
  const made = thumbs.get(id);
  // A photo shows a plain tile until its thumbnail is made, rather than
  // decoding the whole photo for it; only if none can be made is the photo
  // itself shown. A video's still is small already.
  const fallback =
    media.type === 'video' ? media.stillUrl : made === null ? media.url : null;
  return { id, type: media.type, src: made || fallback, unkept: lost };
}

/**
 * One of your published Revs, as the editor holds it, once every file of it
 * is on this node. Its photo or video and its photos stay on QDN as they
 * are: the editor shows them from there and uploads none of them again.
 */
async function openPublishedRev(
  target: RevEditTarget
): Promise<{ rev: BatchRev; document: RevDocument }> {
  // A Rev whose document no node has can't be edited, only deleted.
  if (
    !target.document &&
    !(await fetchRevDocument(target.row.name, target.row.identifier))
  ) {
    throw new FriendlyError(
      "This Rev's files aren't on QDN any more, so it can't be edited. You can still delete it."
    );
  }
  const ready = await prepareRev(target.row, { urgent: true });
  const document = ready?.document ?? null;
  if (!document) {
    throw new FriendlyError(
      "This Rev's files couldn't be fetched, so it can't be edited right now. Try again later, or delete it."
    );
  }
  const { name, media } = document;
  const url = (service: string, identifier: string) =>
    qdnArbitraryUrl(name, service, identifier);
  const mediaUrl = url(media.service, media.identifier);
  // Stands in for the file, which is never sent again.
  const file = new File([], revFilename('rev', media.mimeType), {
    type: media.mimeType,
  });
  const shared = {
    file,
    url: mediaUrl,
    mimeType: media.mimeType,
    width: media.width,
    height: media.height,
  };
  let picked: PickedMedia;
  if (media.type === 'video') {
    const still = await captureVideoFrame(mediaUrl).catch(() => null);
    picked = {
      ...shared,
      type: 'video',
      durationMs: media.durationMs ?? document.durationMs,
      still,
      stillUrl: still ? URL.createObjectURL(still) : null,
    };
  } else {
    picked = { ...shared, type: 'image' };
  }
  let drawingBase: HTMLImageElement | null = null;
  try {
    drawingBase = document.drawing
      ? await loadImage(url('IMAGE', document.drawing.identifier))
      : null;
  } catch {
    releaseMedia(picked);
    throw new FriendlyError(
      "This Rev's drawing couldn't be opened. Try again."
    );
  }
  const photos = new Map<string, PickedPhoto>();
  for (const layer of document.layers) {
    if (layer.type !== 'image') continue;
    photos.set(layer.id, {
      file: new File([], 'rev-photo.jpg', { type: 'image/jpeg' }),
      url: url('IMAGE', layer.identifier),
    });
  }
  return {
    document,
    rev: {
      id: newRevDraftId(),
      media: picked,
      edit: { frame: document.frame, layers: document.layers, strokes: [] },
      photos,
      likeEmoji: document.likeEmoji ?? null,
      identifier: target.row.identifier,
      kept: true,
      drawingBase,
    },
  };
}

/** What the picker says about a draft on this device it couldn't open. */
const TROUBLE_TEXT: Record<DraftTrouble, string> = {
  unreadable: "Your draft couldn't be opened on this device.",
  newer:
    "Your draft was saved by a newer version of Torq, so it can't be opened here.",
  timeout: 'Your draft is taking too long to open.',
};

interface RevEditorProps {
  open: boolean;
  onClose: () => void;
  /**
   * One of your published Revs, to change and save over itself. Its likes,
   * replies, and link stay; it never touches the draft on this device.
   */
  editing?: RevEditTarget | null;
}

/**
 * Make a Rev, or a set of up to REV_MAX_BATCH shared together: pick photos
 * and videos, add captions, stickers, and a drawing to each, and share them
 * all with one approval. Unfinished work is kept on this device as the
 * name's draft (utils/revDrafts), so closing never loses it and the editor
 * opens on it next time. Built for a phone held upright; on a desktop it
 * opens as a phone-shaped window.
 */
export function RevEditor({ open, onClose, editing = null }: RevEditorProps) {
  const { auth, identifierOperations } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const { getMediaInfo } = useMediaInfo();
  const phone = usePhoneLayout();
  const addOwnPending = useSetAtom(addOwnPendingRevsAtom);
  // After posting, an offer to share the new Revs to the feed too.
  const offerToFeed = useAtomValue(revPostOfferAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  const setShareOffer = useSetAtom(revShareOfferAtom);
  const authName = auth?.name ?? null;

  // The draft belongs to the name the editor opened with. A published Rev
  // being edited has none.
  const [draftName] = useState(editing ? null : authName);
  const draftSavedRef = useRef<(saved: boolean) => void>(() => undefined);
  /** Keeps the name's draft, when this device `keeps` drafts. */
  const startAutosave = (keeps: boolean) =>
    draftName && keeps
      ? createRevDraftAutosave(draftName, {
          onResult: (saved) => draftSavedRef.current(saved),
        })
      : null;
  const [autosave] = useState(() => startAutosave(revDraftsSupported()));
  // Null while nothing is kept: no drafts on this device, a draft here that
  // couldn't be opened (so nothing is saved over it), or the draft was
  // posted or thrown away.
  const autosaveRef = useRef<RevDraftAutosave | null>(autosave);
  // Also while a published Rev being edited opens.
  const [restoring, setRestoring] = useState(
    autosave !== null || Boolean(editing)
  );
  const [revs, setRevs] = useState<BatchRev[]>([]);
  const [active, setActive] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  // How far along a set is in being made ready to post.
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [muted, setMuted] = useState(true);
  const [dropping, setDropping] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [pollTarget, setPollTarget] = useState<string | null>(null);
  // The photo layer whose place the photo sheet changes.
  const [photoTarget, setPhotoTarget] = useState<string | null>(null);
  const [textTarget, setTextTarget] = useState<{
    id: string | null;
    /** The Rev it was opened on, which its words go to. */
    revId: string;
    draft: RevTextDraft;
    scale: number;
  } | null>(null);
  // Layers added in the last moment, which pop in.
  const [fresh, setFresh] = useState<string[]>([]);
  // Stickers on their way into the bin, which stays open for them.
  const [binning, setBinning] = useState(0);
  // The draft on this device couldn't be opened: this opening keeps nothing.
  const [trouble, setTrouble] = useState<DraftTrouble | null>(null);
  // A finger or the mouse holds the stage, moving the picture or a sticker.
  const [stageHeld, setStageHeld] = useState(false);
  // Closing waits a moment for picked files still being kept.
  const [closeWaiting, setCloseWaiting] = useState(false);
  // A Rev was just taken out, and can be put back for a moment.
  const [canPutBack, setCanPutBack] = useState(false);
  // Strip thumbnails by Rev id; null where one couldn't be made.
  const [thumbs, setThumbs] = useState<ReadonlyMap<string, string | null>>(
    () => new Map()
  );

  const current = revs[active] ?? null;
  const media = current?.media ?? null;
  const edit = current?.edit ?? null;
  const layers = edit?.layers ?? [];
  // Drawn in paint order, so a sticker lifted by a tap shows on top at once.
  const stacked = useMemo(() => sortRevLayers(edit?.layers ?? []), [edit]);
  const frame = edit?.frame ?? null;
  const likeEmoji = current?.likeEmoji ?? null;

  const dialogRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const freshTimerRef = useRef(0);
  const leavingRef = useRef(new Set<string>());
  const inputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const stageAreaRef = useRef<HTMLDivElement>(null);
  // The keyboard mustn't shrink the Rev being made while you type on it.
  useSteadyHeight(stageAreaRef, Boolean(media));
  const trashRef = useRef<HTMLDivElement>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const verticalGuideRef = useRef<HTMLDivElement>(null);
  const horizontalGuideRef = useRef<HTMLDivElement>(null);
  const angleRef = useRef<HTMLDivElement>(null);
  const lastTextRef = useRef<RevTextDraft>(NEW_TEXT);
  const mountedRef = useRef(true);
  // The set as it is now, for handlers that run after an await.
  const revsRef = useRef<BatchRev[]>([]);
  const activeRef = useRef(0);
  // Undo steps for each Rev, by its id.
  const historiesRef = useRef(new Map<string, EditState[]>());
  // Reserved by a Share that didn't finish, like each Rev's identifier.
  const batchIdRef = useRef<string | undefined>(undefined);
  // The last save of the draft failed: closing asks again.
  const draftFailedRef = useRef(false);
  // A Rev that can't be kept is mentioned once.
  const warnedRef = useRef(false);
  // Editing a published Rev: as it was published, and as it opened here, to
  // tell whether anything changed.
  const editedRef = useRef<{
    document: RevDocument;
    edit: EditState;
    likeEmoji: string | null;
  } | null>(null);
  // So is a photo layer's picture that can't be kept.
  const photoWarnedRef = useRef(false);
  // Picks take turns, after the draft is read, so none overwrites another.
  const pickQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  // What the confirm dialog says, kept while it fades away.
  const askedRef = useRef<Ask | null>(null);
  if (ask) askedRef.current = ask;
  const troubleRef = useRef<DraftTrouble | null>(null);
  // Fingers or a mouse button down on the stage, by pointer id.
  const stagePointersRef = useRef(new Set<number>());
  // The Rev a stage gesture began on, which is the one it changes when it
  // ends, whichever is shown by then.
  const gestureRef = useRef<{ revId: string } | null>(null);
  // Picked photos and videos still being written into the draft, by Rev id.
  const writesRef = useRef(new Map<string, Promise<void>>());
  // Photo layers' pictures still being written into the draft.
  const photoWritesRef = useRef(new Set<Promise<void>>());
  // Photo layers whose pictures couldn't be written into the draft, by layer
  // id: a Rev showing one is lost on close.
  const unkeptPhotosRef = useRef(new Set<string>());
  const closeWaitingRef = useRef(false);
  const removedRef = useRef<Removed | null>(null);
  const removedTimerRef = useRef(0);
  const thumbsRef = useRef(new Map<string, string | null>());
  // Thumbnails are made one at a time, so a big set doesn't decode at once.
  const thumbQueueRef = useRef<Promise<void>>(Promise.resolve());
  // Video stills being taken from the stage, by Rev id.
  const stillJobsRef = useRef(new Map<string, Promise<boolean>>());

  draftSavedRef.current = (saved) => {
    if (!mountedRef.current || closingRef.current) return;
    draftFailedRef.current = !saved;
  };

  // Fetched while the editor is open and the node at hand, so emoji
  // stickers and like emoji open at once.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(preloadEmojiPicker, 1500);
    return () => window.clearTimeout(timer);
  }, [open]);

  /** Whether a Rev is still around: in the set, or just taken out. */
  const revAround = useCallback(
    (id: string) =>
      revsRef.current.some((rev) => rev.id === id) ||
      removedRef.current?.rev.id === id,
    []
  );

  /** Makes a Rev's strip thumbnail once those before it are made. */
  const queueThumb = useCallback(
    (id: string, source: Blob | null) => {
      if (!source) return;
      const make = async () => {
        if (!mountedRef.current || !revAround(id)) return;
        const made = await makeRevThumb(source);
        if (!mountedRef.current || !revAround(id)) return;
        const old = thumbsRef.current.get(id);
        if (old) URL.revokeObjectURL(old);
        thumbsRef.current.set(id, made && URL.createObjectURL(made));
        setThumbs(new Map(thumbsRef.current));
      };
      thumbQueueRef.current = thumbQueueRef.current
        .then(make)
        .catch(() => undefined);
    },
    [revAround]
  );

  const dropThumb = useCallback((id: string) => {
    const url = thumbsRef.current.get(id);
    if (url) URL.revokeObjectURL(url);
    if (thumbsRef.current.delete(id) && mountedRef.current) {
      setThumbs(new Map(thumbsRef.current));
    }
  }, []);

  /** The Rev taken out is gone for good: its picture, then its files. */
  const forgetRemoved = useCallback(() => {
    window.clearTimeout(removedTimerRef.current);
    const gone = removedRef.current;
    removedRef.current = null;
    if (mountedRef.current) setCanPutBack(false);
    if (!gone) return;
    releaseRev(gone.rev);
    dropThumb(gone.rev.id);
    // The draft forgot it when it was taken out, so its files going never
    // leaves it reported missing. With nothing else kept, the draft was left
    // listing it (commit), so it is emptied first.
    const saver = autosaveRef.current;
    if (saver && draftName) {
      if (!revsRef.current.some((rev) => rev.kept)) {
        saver.schedule(
          toDraft(
            draftName,
            revsRef.current,
            activeRef.current,
            batchIdRef.current
          )
        );
      }
      void saver
        .flush()
        .then(() => deleteRevDraftFiles(draftName, gone.rev.id));
    }
  }, [draftName, dropThumb]);

  useEffect(() => {
    mountedRef.current = true;
    const thumbUrls = thumbsRef.current;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(freshTimerRef.current);
      revsRef.current.forEach(releaseRev);
      thumbUrls.forEach((url) => url && URL.revokeObjectURL(url));
      // The saver outlives the editor, so what is waiting still lands.
      void autosaveRef.current?.flush();
      forgetRemoved();
    };
  }, [forgetRemoved]);

  // Fingers lifting anywhere let go of the stage. This sees them before the
  // stage's own handlers, which still need the Rev the gesture began on, so
  // that is let go of just after.
  useEffect(() => {
    const release = (event: PointerEvent) => {
      const pointers = stagePointersRef.current;
      if (!pointers.delete(event.pointerId) || pointers.size) return;
      setStageHeld(false);
      const ending = gestureRef.current;
      window.setTimeout(() => {
        if (gestureRef.current === ending) gestureRef.current = null;
      });
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, []);

  // GO may end a WebView left in the background, so what is waiting is
  // saved as soon as Torq goes out of sight.
  useEffect(() => {
    const save = () => void autosaveRef.current?.flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  /** The one way the set changes: what is drawn, the refs, and the draft. */
  const commit = useCallback(
    (next: BatchRev[], nextActive = activeRef.current) => {
      revsRef.current = next;
      activeRef.current = Math.min(
        Math.max(nextActive, 0),
        Math.max(next.length - 1, 0)
      );
      setRevs(next);
      setActive(activeRef.current);
      if (!draftName) return;
      const draft = toDraft(
        draftName,
        next,
        activeRef.current,
        batchIdRef.current
      );
      // Nothing kept yet: the draft stays as it was while a Rev could still
      // join it, one whose photo or video is being written or one just
      // taken out that Undo puts back. Once that settles it is saved again.
      if (
        draft.revs.length ||
        (!writesRef.current.size && !removedRef.current)
      ) {
        autosaveRef.current?.schedule(draft);
      }
    },
    [draftName]
  );

  /**
   * Apply one edit to one Rev (the one being edited unless named),
   * remembering how it was for Undo.
   */
  const change = useCallback(
    (update: (current: EditState) => EditState, revId?: string) => {
      const list = revsRef.current;
      const index =
        revId === undefined
          ? activeRef.current
          : list.findIndex((rev) => rev.id === revId);
      const rev = list[index];
      if (!rev) return;
      const next = update(rev.edit);
      if (next === rev.edit) return;
      const history = historiesRef.current.get(rev.id) ?? [];
      historiesRef.current.set(rev.id, [
        ...history.slice(-(UNDO_STEPS - 1)),
        rev.edit,
      ]);
      commit(
        list.map((item, place) =>
          place === index ? { ...item, edit: next } : item
        )
      );
      if (index === activeRef.current) setCanUndo(true);
    },
    [commit]
  );

  /** Undoes the last edit to the Rev being edited. */
  const undo = useCallback(() => {
    const rev = revsRef.current[activeRef.current];
    const history = rev ? historiesRef.current.get(rev.id) : undefined;
    const previous = history?.pop();
    if (!rev || !history || !previous) return;
    commit(
      revsRef.current.map((item) =>
        item.id === rev.id ? { ...item, edit: previous } : item
      )
    );
    setCanUndo(history.length > 0);
  }, [commit]);

  const setLikeEmoji = (emoji: string | null) => {
    commit(
      revsRef.current.map((rev, place) =>
        place === activeRef.current ? { ...rev, likeEmoji: emoji } : rev
      )
    );
  };

  /** Tools belong to the Rev they were opened on. */
  const closeTools = useCallback(() => {
    setTool(null);
    setPollTarget(null);
    setPhotoTarget(null);
    setTextTarget(null);
    setFresh([]);
  }, []);

  /** Edit another Rev of the set. */
  const switchTo = useCallback(
    (index: number) => {
      closeTools();
      commit(revsRef.current, index);
      setCanUndo(
        hasUndo(historiesRef.current, revsRef.current[activeRef.current]?.id)
      );
    },
    [closeTools, commit]
  );

  const selectRev = (index: number) => {
    // The Rev being moved or pinched on the stage stays the one shown until
    // it is let go.
    if (index === activeRef.current || stagePointersRef.current.size) return;
    switchTo(index);
  };

  /** A change to a Rev's own state, also while it is just taken out. */
  const updateRev = useCallback(
    (id: string, update: (rev: BatchRev) => BatchRev) => {
      const held = removedRef.current;
      if (held?.rev.id === id) {
        held.rev = update(held.rev);
        return;
      }
      if (!revsRef.current.some((rev) => rev.id === id)) return;
      commit(revsRef.current.map((rev) => (rev.id === id ? update(rev) : rev)));
    },
    [commit]
  );

  /**
   * Its photo or video is in the draft now, so the draft lists it. Also
   * after the editor has closed: the saver outlives it.
   */
  const markKept = useCallback(
    (id: string) => updateRev(id, (rev) => ({ ...rev, kept: true })),
    [updateRev]
  );

  /** Its photo or video couldn't be kept: it is left out of the draft. */
  const markUnkept = useCallback(
    (id: string, result: Exclude<RevDraftFileResult, 'saved'>) => {
      // Once closed, the draft stays as it was.
      if (!mountedRef.current || closingRef.current || !revAround(id)) return;
      updateRev(id, (rev) => ({ ...rev, kept: false, lost: true }));
      if (warnedRef.current) return;
      warnedRef.current = true;
      showError(
        result === 'quota'
          ? "There isn't room on this device to keep this Rev as a draft. Share it before you close the editor."
          : "This Rev couldn't be kept as a draft on this device. Share it before you close the editor."
      );
    },
    [revAround, updateRev]
  );

  /**
   * Writes a Rev's photo or video into the draft. It counts as kept once
   * that is done; closing before then waits a moment for it.
   */
  const keepFiles = useCallback(
    (rev: BatchRev) => {
      if (!draftName) return;
      const writing = putRevDraftFiles(draftName, rev.id, {
        file: rev.media.file,
        still: rev.media.type === 'video' ? rev.media.still : null,
      }).then((result) => {
        writesRef.current.delete(rev.id);
        if (result === 'saved') markKept(rev.id);
        else markUnkept(rev.id, result);
      });
      writesRef.current.set(rev.id, writing);
    },
    [draftName, markKept, markUnkept]
  );

  /**
   * A caption being typed is finished as its Done button finishes it, so
   * the words aren't lost when another Rev is shown.
   */
  const finishTyping = useCallback(() => {
    const tool = dialogRef.current?.querySelector(
      '[data-testid="rev-text-tool"]'
    );
    Array.from(tool?.querySelectorAll('button') ?? [])
      .find((button) => button.textContent === 'Done')
      ?.click();
  }, []);

  /** New Revs join the end of the set; the first of them is edited next. */
  const addRevs = useCallback(
    (picked: PickedMedia[]) => {
      finishTyping();
      const list = revsRef.current;
      // They like with the emoji the set uses so far.
      const like = list[activeRef.current]?.likeEmoji ?? null;
      const added = picked.map(
        (next): BatchRev => ({
          id: newRevDraftId(),
          media: next,
          edit: { frame: defaultRevFrame(next), layers: [], strokes: [] },
          photos: new Map(),
          likeEmoji: like,
          kept: false,
        })
      );
      closeTools();
      // Written once, now, so saving an edit never writes a video again.
      // Started before the set changes, so the draft waits for them.
      if (autosaveRef.current) added.forEach(keepFiles);
      commit([...list, ...added], list.length);
      setCanUndo(false);
      for (const rev of added) queueThumb(rev.id, thumbSource(rev.media));
    },
    [finishTyping, closeTools, commit, queueThumb, keepFiles]
  );

  const pickImage = useCallback(async (file: File): Promise<PickedMedia> => {
    const url = URL.createObjectURL(file);
    try {
      const size = await readImageSize(file);
      return {
        type: 'image',
        file,
        url,
        mimeType: file.type || 'image/jpeg',
        ...size,
      };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw new FriendlyError(errorText(error, "This photo couldn't be read."));
    }
  }, []);

  const pickVideo = useCallback(
    async (file: File): Promise<PickedMedia> => {
      const report = await getMediaInfo(file);
      const blocked = unsupportedHubVideoMessage(file.name, report);
      if (blocked) {
        // iPhones record HEVC unless the camera is set to Most Compatible.
        throw new FriendlyError(
          /HEVC/i.test(blocked)
            ? `${blocked} On an iPhone, choose Settings › Camera › Formats › Most Compatible.`
            : blocked
        );
      }
      const playable = videoPublishFile(
        file,
        hubPlaybackMime(file.name, file.type, report)
      );
      const url = URL.createObjectURL(playable);
      try {
        const details = await readVideoDetails(url);
        const problem = revVideoProblem({
          size: playable.size,
          durationMs: details.durationMs,
        });
        if (problem) throw new FriendlyError(problem);
        if (!details.width || !details.height) {
          throw new FriendlyError("This video's picture couldn't be read.");
        }
        const still = await captureVideoFrame(url).catch(() => null);
        return {
          type: 'video',
          file: playable,
          url,
          mimeType: playable.type || 'video/mp4',
          width: details.width,
          height: details.height,
          durationMs: details.durationMs,
          still,
          stillUrl: still ? URL.createObjectURL(still) : null,
        };
      } catch (error) {
        URL.revokeObjectURL(url);
        throw new FriendlyError(
          errorText(error, "This video couldn't be read.")
        );
      }
    },
    [getMediaInfo]
  );

  /**
   * Check picked files one by one and add each as its own Rev, in the
   * order picked. Files that can't be used don't take a place in the set;
   * once it is full, the rest are left out unread.
   */
  const pickFiles = useCallback(
    (files: File[]) => {
      const run = async () => {
        if (!files.length || !mountedRef.current || closingRef.current) {
          return;
        }
        const room = Math.max(0, REV_MAX_BATCH - revsRef.current.length);
        let leftOut = 0;
        const picked: PickedMedia[] = [];
        const failed: string[] = [];
        setChecking(true);
        for (const file of files) {
          const video = isVideoFile(file);
          if (!video && (!isImageFile(file) || isGifFile(file))) {
            failed.push('Choose a photo (JPEG, PNG, or WebP) or a video.');
          } else if (picked.length >= room) {
            leftOut += 1;
          } else {
            try {
              picked.push(await (video ? pickVideo(file) : pickImage(file)));
            } catch (error) {
              failed.push(errorText(error, "This file couldn't be used."));
            }
          }
        }
        if (mountedRef.current) setChecking(false);
        if (!mountedRef.current || closingRef.current) {
          picked.forEach(releaseMedia);
          return;
        }
        // Undo may have put a Rev back while these were checked.
        const extra = picked.splice(
          Math.max(0, REV_MAX_BATCH - revsRef.current.length)
        );
        extra.forEach(releaseMedia);
        leftOut += extra.length;
        if (picked.length) addRevs(picked);
        const notes = [
          failed.length > 1
            ? `${failed.length} files couldn't be used. ${failed[0]}`
            : failed[0],
          leftOut > 0 &&
            `${leftOut} ${leftOut === 1 ? 'file was' : 'files were'} left out. A set holds up to ${REV_MAX_BATCH} Revs.`,
        ].filter(Boolean);
        if (notes.length) showError(notes.join(' '));
      };
      const next = pickQueueRef.current.then(run, run);
      pickQueueRef.current = next;
      return next;
    },
    [pickImage, pickVideo, addRevs]
  );

  // The name's draft, as it was left. Picks wait for it.
  useEffect(() => {
    if (!restoring || !draftName) return;
    let alive = true;
    let timer = 0;
    const tooLong = new Promise<'timeout'>((resolve) => {
      timer = window.setTimeout(() => resolve('timeout'), DRAFT_OPEN_MS);
    });
    const loading = Promise.race([
      loadRevDraft(draftName).catch(() => ({ error: 'unreadable' as const })),
      tooLong,
    ]).then((loaded) => {
      window.clearTimeout(timer);
      if (!alive || closingRef.current) return;
      if (loaded === 'timeout' || (loaded && 'error' in loaded)) {
        // A draft may be there that this opening couldn't read: nothing is
        // saved over it, and closing asks before anything is lost.
        autosaveRef.current?.cancel();
        autosaveRef.current = null;
        troubleRef.current =
          loaded === 'timeout'
            ? 'timeout'
            : loaded.error === 'newer'
              ? 'newer'
              : 'unreadable';
        setTrouble(troubleRef.current);
        setRestoring(false);
        return;
      }
      // The store may have failed to open (a private window): then
      // nothing is kept.
      if (!revDraftsSupported()) autosaveRef.current = null;
      const list: BatchRev[] = [];
      for (const item of loaded?.draft.revs ?? []) {
        const files = loaded?.files.get(item.id);
        if (!files) continue;
        const shared = {
          file: files.file,
          url: URL.createObjectURL(files.file),
          mimeType: item.media.mimeType,
          width: item.media.width,
          height: item.media.height,
        };
        list.push({
          id: item.id,
          media:
            item.media.type === 'video'
              ? {
                  ...shared,
                  type: 'video',
                  durationMs: item.media.durationMs ?? 0,
                  still: files.still,
                  stillUrl: files.still
                    ? URL.createObjectURL(files.still)
                    : null,
                }
              : { ...shared, type: 'image' },
          edit: item.edit,
          photos: new Map(
            [...(files.photos ?? [])].map(([layerId, file]) => [
              layerId,
              { file, url: URL.createObjectURL(file) },
            ])
          ),
          likeEmoji: item.likeEmoji,
          ...(item.identifier && { identifier: item.identifier }),
          kept: true,
        });
      }
      // Set straight in, not through commit: it is the draft already.
      if (list.length && loaded) {
        batchIdRef.current = loaded.draft.batchId;
        revsRef.current = list;
        activeRef.current = Math.min(loaded.draft.active, list.length - 1);
        setRevs(list);
        setActive(activeRef.current);
        for (const rev of list) queueThumb(rev.id, thumbSource(rev.media));
      }
      const missing = loaded?.missing ?? 0;
      const missingPhotos = list.length ? (loaded?.missingPhotos ?? 0) : 0;
      const notes = [
        missing > 0 &&
          (list.length
            ? `${missing} ${missing === 1 ? 'Rev' : 'Revs'} from your draft couldn't be opened on this device.`
            : "Your draft couldn't be opened on this device."),
        missingPhotos > 0 &&
          `${missingPhotos} ${missingPhotos === 1 ? 'photo' : 'photos'} on your Revs couldn't be opened on this device.`,
      ].filter(Boolean);
      if (notes.length) showError(notes.join(' '));
      setRestoring(false);
    });
    pickQueueRef.current = pickQueueRef.current.then(() => loading);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [restoring, draftName, queueThumb]);

  // A published Rev being edited opens as it is on QDN.
  const editingRef = useRef(editing);
  useEffect(() => {
    const target = editingRef.current;
    if (!target) return;
    let alive = true;
    openPublishedRev(target).then(
      ({ rev, document }) => {
        if (!alive || closingRef.current) {
          releaseRev(rev);
          return;
        }
        editedRef.current = {
          document,
          edit: rev.edit,
          likeEmoji: rev.likeEmoji,
        };
        revsRef.current = [rev];
        activeRef.current = 0;
        setRevs([rev]);
        setActive(0);
        setRestoring(false);
      },
      (error: unknown) => {
        if (!alive || closingRef.current) return;
        showError(errorText(error, "This Rev couldn't be opened. Try again."));
        leaveRef.current();
      }
    );
    return () => {
      alive = false;
    };
  }, []);

  // A photo or video GO's share sheet sent (useIframeListener): through the
  // same checks as a picked one, joining the draft as a new Rev while the
  // set has room. It waits for the draft, and for fingers on the stage to
  // let go; a caption being typed is finished first (addRevs).
  const seed = useAtomValue(revEditorSeedAtom);
  const setSeed = useSetAtom(revEditorSeedAtom);
  useEffect(() => {
    // A published Rev being edited stays one Rev; the file waits for the
    // next new one.
    if (!open || !seed || restoring || stageHeld || editing) return;
    setSeed(null);
    if (publishing) {
      showError(
        'Your Revs are being posted. Share the photo or video again once they are.'
      );
      return;
    }
    if (revsRef.current.length >= REV_MAX_BATCH) {
      showError(
        `This set already has ${REV_MAX_BATCH} Revs. Share them or take one out to add this photo or video.`
      );
      return;
    }
    // It goes straight to the new Rev, past the picker's word about a draft
    // that couldn't be opened, so that is said here instead.
    const unopened = troubleRef.current;
    if (unopened && !revsRef.current.length) {
      showError(
        `${TROUBLE_TEXT[unopened]} Starting a new Rev won't replace it.`
      );
    }
    void pickFiles([seed]);
  }, [
    open,
    seed,
    restoring,
    stageHeld,
    publishing,
    editing,
    setSeed,
    pickFiles,
  ]);

  // A pasted picture works too while the picker is showing.
  const hasRevs = revs.length > 0;
  useEffect(() => {
    if (!open || restoring || hasRevs) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = clipboardImageFiles(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      void pickFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [open, restoring, hasRevs, pickFiles]);

  // Ctrl+Z / Cmd+Z undoes, unless a field is being typed in, or the set is
  // being posted.
  useEffect(() => {
    if (!media || publishing) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 'z'
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [media, publishing, undo]);

  // The photo or video fades in and settles once its picture is ready, so a
  // slow decode on a phone does not use up the motion. Each Rev does so as
  // it is shown, and not again when its still arrives.
  const currentId = current?.id;
  useLayoutEffect(() => {
    const plane = stageAreaRef.current?.querySelector('[data-rev-stage]');
    const picture = plane?.querySelector<HTMLImageElement | HTMLVideoElement>(
      '[data-rev-media] > img, [data-rev-media] > video'
    );
    if (!plane || !picture || !canAnimate(picture)) return;
    const backdrop = plane.querySelector<HTMLElement>(':scope > img');
    const hidden = backdrop ? [picture, backdrop] : [picture];
    const show = () => {
      for (const node of hidden) node.style.opacity = '';
    };
    let waiting = true;
    let fallback = 0;
    const reveal = () => {
      if (!waiting) return;
      waiting = false;
      window.clearTimeout(fallback);
      show();
      const timing = { duration: 280, easing: REV_EASE_OUT };
      void playMotion(
        picture,
        [
          { opacity: 0, scale: '1.04' },
          { opacity: 1, scale: '1' },
        ],
        timing
      );
      void playMotion(backdrop, [{ opacity: 0 }, { opacity: 1 }], timing);
    };
    for (const node of hidden) node.style.opacity = '0';
    fallback = window.setTimeout(reveal, 1500);
    if (picture instanceof HTMLVideoElement) {
      if (picture.readyState >= 2) reveal();
      else picture.addEventListener('loadeddata', reveal, { once: true });
    } else {
      void (picture.decode?.() ?? Promise.resolve()).then(reveal, reveal);
    }
    return () => {
      picture.removeEventListener('loadeddata', reveal);
      if (!waiting) return;
      waiting = false;
      window.clearTimeout(fallback);
      show();
    };
  }, [currentId]);

  /** A video Rev gains the still taken from its stage. */
  const adoptStill = useCallback(
    (id: string, still: Blob) => {
      const rev = revsRef.current.find((item) => item.id === id);
      if (rev?.media.type !== 'video') return false;
      if (rev.media.still) return true;
      if (!mountedRef.current || closingRef.current) return false;
      // Kept for this opening only: writing the video into the draft again
      // for its still isn't worth it. The next opening takes another.
      const withStill = {
        ...rev.media,
        still,
        stillUrl: URL.createObjectURL(still),
      };
      commit(
        revsRef.current.map((item) =>
          item.id === id ? { ...item, media: withStill } : item
        )
      );
      queueThumb(id, still);
      return true;
    },
    [commit, queueThumb]
  );

  /**
   * A still for a video Rev from its picture on the stage, where it shows
   * even on phones that can't read it any other way. Resolves whether the
   * Rev has one.
   */
  const takeStageStill = useCallback(
    (id: string): Promise<boolean> => {
      const running = stillJobsRef.current.get(id);
      if (running) return running;
      const video =
        revsRef.current[activeRef.current]?.id === id
          ? stageAreaRef.current?.querySelector('video')
          : null;
      if (!video) return Promise.resolve(false);
      const job = stillFromVideo(video)
        .then(
          (still) => adoptStill(id, still),
          () => false
        )
        .finally(() => stillJobsRef.current.delete(id));
      stillJobsRef.current.set(id, job);
      return job;
    },
    [adoptStill]
  );

  /**
   * Waits for the stage's video to show its picture, then takes a still of
   * it. Gives up after `timeoutMs`, if given, or if the video can't play.
   */
  const watchStageStill = useCallback(
    (id: string, timeoutMs?: number) => {
      let stop: () => void = () => {};
      const done = new Promise<boolean>((resolve) => {
        const video = stageAreaRef.current?.querySelector('video');
        if (!video) {
          resolve(false);
          return;
        }
        let timer = 0;
        const check = () => {
          if (!videoStillReady(video)) return;
          stop();
          void takeStageStill(id).then(resolve);
        };
        const fail = () => {
          stop();
          resolve(false);
        };
        stop = () => {
          window.clearTimeout(timer);
          video.removeEventListener('loadeddata', check);
          video.removeEventListener('timeupdate', check);
          video.removeEventListener('error', fail);
        };
        if (timeoutMs) timer = window.setTimeout(fail, timeoutMs);
        video.addEventListener('loadeddata', check);
        video.addEventListener('timeupdate', check);
        video.addEventListener('error', fail);
        check();
      });
      return { done, stop: () => stop() };
    },
    [takeStageStill]
  );

  // A video picked without a still (some phones can't read one in the
  // background) gets one as soon as it plays on the stage, for its thumb,
  // its backdrop and its poster.
  const stillMissing = media?.type === 'video' && !media.still;
  useEffect(() => {
    if (!currentId || !stillMissing) return;
    return watchStageStill(currentId).stop;
  }, [currentId, stillMissing, watchStageStill]);

  // The GIF picker is its own sheet outside the editor, so it is brought in
  // from here.
  useLayoutEffect(() => {
    if (tool !== 'gif') return;
    const sheet = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="GIF picker"]'
    );
    if (!canAnimate(sheet)) return;
    const timing = { duration: 220, easing: REV_EASE_OUT };
    // Translate, not transform: the sheet centres and drags with transform.
    void playMotion(
      sheet,
      [
        { opacity: 0, translate: '0 16px' },
        { opacity: 1, translate: '0 0' },
      ],
      timing
    );
    const shade = sheet.previousElementSibling;
    if (shade instanceof HTMLElement) {
      void playMotion(shade, [{ opacity: 0 }, { opacity: 1 }], timing);
    }
  }, [tool]);

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    // Copied first: emptying the input empties its list too.
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void pickFiles(files);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDropping(false);
    void pickFiles(Array.from(event.dataTransfer.files ?? []));
  };

  /** Slides the editor away, then closes it. Only the first call counts. */
  const leave = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setAsk(null);
    const root = dialogRef.current;
    const paper = root?.querySelector<HTMLElement>(`.${dialogClasses.paper}`);
    const backdrop = root?.querySelector<HTMLElement>(
      `.${backdropClasses.root}`
    );
    if (!canAnimate(paper)) {
      onClose();
      return;
    }
    // Carries on from wherever the opening motion is, if it is still going.
    stopMotion(paper);
    stopMotion(backdrop);
    paper.style.pointerEvents = 'none';
    const timing = { duration: LEAVE_MS, easing: REV_EASE_IN, commit: true };
    const start = getComputedStyle(paper);
    void Promise.all([
      playMotion(
        paper,
        [
          { opacity: start.opacity, transform: start.transform },
          {
            opacity: 0,
            transform: phone ? 'translateY(7%)' : 'scale(0.96)',
          },
        ],
        timing
      ),
      playMotion(
        backdrop,
        [
          { opacity: backdrop ? getComputedStyle(backdrop).opacity : 1 },
          { opacity: 0 },
        ],
        timing
      ),
    ])
      .catch(() => undefined)
      .then(() => onClose());
  };

  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  // Another name signed in: the draft stays with the one it belongs to.
  useEffect(() => {
    if (!draftName || !authName || authName === draftName) return;
    void autosaveRef.current?.flush();
    leaveRef.current();
  }, [authName, draftName]);

  // Only its own name can change a published Rev.
  const editingName = editing?.row.name;
  useEffect(() => {
    if (editingName && authName !== editingName) leaveRef.current();
  }, [authName, editingName]);

  /**
   * Closing keeps the set as the name's draft, without asking. It waits a
   * moment for photos and videos picked just now to be kept, and asks only
   * when some of the set can't be kept on this device.
   */
  const requestClose = async () => {
    if (publishing || closingRef.current || closeWaitingRef.current) return;
    if (editing) {
      // Asks only when something changed; Undo back to the start counts as
      // nothing.
      const rev = revsRef.current[0];
      const start = editedRef.current;
      if (
        rev &&
        start &&
        (rev.edit !== start.edit || rev.likeEmoji !== start.likeEmoji)
      ) {
        setAsk({ kind: 'discard-edit', count: 1 });
      } else {
        leave();
      }
      return;
    }
    const writes = [...writesRef.current.values(), ...photoWritesRef.current];
    if (writes.length && revsRef.current.length) {
      closeWaitingRef.current = true;
      setCloseWaiting(true);
      let timer = 0;
      await Promise.race([
        Promise.all(writes),
        new Promise((resolve) => {
          timer = window.setTimeout(resolve, CLOSE_WAIT_MS);
        }),
      ]);
      window.clearTimeout(timer);
      closeWaitingRef.current = false;
      if (!mountedRef.current || closingRef.current) return;
      setCloseWaiting(false);
    }
    const list = revsRef.current;
    const saver = autosaveRef.current;
    if (!list.length) {
      leave();
      return;
    }
    const unkept = unkeptPhotosRef.current;
    const lostAt = list.flatMap((rev, place) =>
      saver &&
      !draftFailedRef.current &&
      rev.kept &&
      !rev.edit.layers.some(
        (layer) => layer.type === 'image' && unkept.has(layer.id)
      )
        ? []
        : [place]
    );
    if (lostAt.length) {
      setAsk({
        kind: 'close',
        count: list.length,
        lostAt,
        reason: !draftName
          ? 'signed-out'
          : troubleRef.current
            ? 'blocked'
            : saver
              ? 'unkept'
              : 'unsupported',
      });
      return;
    }
    void saver?.flush();
    leave();
  };

  /** Tries once more to open the draft that couldn't be opened. */
  const retryDraft = () => {
    troubleRef.current = null;
    setTrouble(null);
    // Even when the last open failed: the load opens the store again, and
    // turns drafts off after it if they still don't work here.
    autosaveRef.current = startAutosave(typeof indexedDB !== 'undefined');
    setRestoring(autosaveRef.current !== null);
  };

  /** Throws the draft away for good, and closes. */
  const discardDraft = () => {
    // A draft this opening couldn't read was never shown, so it stays.
    const ours = autosaveRef.current !== null;
    autosaveRef.current?.cancel();
    autosaveRef.current = null;
    forgetRemoved();
    if (draftName && ours) void clearRevDraft(draftName);
    leave();
  };

  /**
   * Takes a Rev out of the set at once. It can be put back for a moment
   * (Undo), so a stray tap on its × or a Delete loses nothing.
   */
  const removeRev = (index: number) => {
    const list = revsRef.current;
    const gone = list[index];
    if (!gone || list.length < 2 || publishing) return;
    // Only the last one taken out can be put back.
    forgetRemoved();
    const at = activeRef.current;
    if (index === at) closeTools();
    removedRef.current = {
      rev: gone,
      index,
      history: historiesRef.current.get(gone.id),
    };
    historiesRef.current.delete(gone.id);
    setCanPutBack(true);
    removedTimerRef.current = window.setTimeout(forgetRemoved, UNDO_REMOVE_MS);
    // The draft forgets it now; its files stay until it is gone for good.
    commit(
      list.filter((rev) => rev.id !== gone.id),
      index < at ? at - 1 : Math.min(at, list.length - 2)
    );
    setCanUndo(
      hasUndo(historiesRef.current, revsRef.current[activeRef.current]?.id)
    );
  };

  /** Puts the Rev just taken out back where it was, and edits it. */
  const undoRemove = () => {
    const back = removedRef.current;
    const list = revsRef.current;
    if (!back || publishing) return;
    if (list.length >= REV_MAX_BATCH) {
      showError(
        `A set holds up to ${REV_MAX_BATCH} Revs. Take one out to put this one back.`
      );
      return;
    }
    window.clearTimeout(removedTimerRef.current);
    removedRef.current = null;
    setCanPutBack(false);
    if (back.history) historiesRef.current.set(back.rev.id, back.history);
    const at = Math.min(back.index, list.length);
    closeTools();
    commit([...list.slice(0, at), back.rev, ...list.slice(at)], at);
    setCanUndo(hasUndo(historiesRef.current, back.rev.id));
  };

  /** A new place in the set; the Rev being edited stays the one edited. */
  const moveRev = (from: number, to: number) => {
    const list = [...revsRef.current];
    if (from === to || !list[from] || to < 0 || to >= list.length) return;
    const editing = list[activeRef.current]?.id;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    commit(
      list,
      list.findIndex((rev) => rev.id === editing)
    );
  };

  // A Rev is made on the whole screen of a phone in Qortal GO. Android Back
  // there steps back as Escape does: Cancel while something is asked, then
  // the tool that is open, then the close button, which keeps the draft.
  // Whenever the editor stays open it takes the whole screen back, so the
  // next Back comes here too.
  const keepFullScreen = useQortalFullScreen(open, () => {
    if (closingRef.current) return;
    if (ask) setAsk(null);
    else if (textTarget) {
      // The words being typed live in the text tool, so it gets the Escape
      // it already answers: it steps back, keeping them as Done does.
      dialogRef.current
        ?.querySelector('[data-testid="rev-text-tool"]')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
    } else if (tool) {
      setTool(null);
      setPollTarget(null);
    } else void requestClose();
    if (!closingRef.current) keepFullScreen();
  });

  // Escape puts away the tool that is open, as its own close or Done does,
  // instead of closing the editor. The text tool keeps its words with its
  // own Escape.
  const onDialogClose = (_event: unknown, reason?: string) => {
    if (reason === 'escapeKeyDown' && (tool || textTarget)) {
      if (tool) {
        setTool(null);
        setPollTarget(null);
      }
      return;
    }
    void requestClose();
  };

  // The photo, or the video as it is now, framed as on the stage, for
  // picking a colour off it. Half the stage's size is plenty for colour.
  const loadComposite = async () => {
    const rev = revsRef.current[activeRef.current];
    if (!rev) return null;
    const { media: shown, edit: state } = rev;
    let source: CanvasImageSource | null = null;
    if (shown.type === 'image') {
      source = await loadImage(shown.url);
    } else {
      const video = stageAreaRef.current?.querySelector('video');
      if (video && video.readyState >= 2) source = video;
      else if (shown.stillUrl) source = await loadImage(shown.stillUrl);
    }
    if (!source) return null;
    return drawRevComposite(
      source,
      shown,
      state.frame,
      state.strokes,
      { width: REV_STAGE_WIDTH / 2, height: REV_STAGE_HEIGHT / 2 },
      await compositePhotos(rev, false),
      rev.drawingBase
    );
  };

  // A video holds still while a colour is picked off it.
  const holdVideo = (hold: boolean) => {
    const video = stageAreaRef.current?.querySelector('video');
    if (!video) return;
    if (hold) video.pause();
    else void video.play().catch(() => undefined);
  };

  // Screen pixels per stage pixel, read from the stage as it is drawn now.
  const stageScale = () => {
    const plane = stageAreaRef.current?.querySelector('[data-rev-stage]');
    const width = plane?.getBoundingClientRect().width ?? 0;
    return width > 0 ? width / REV_STAGE_WIDTH : 1 / 3;
  };

  /**
   * Whether another caption or sticker fits on a Rev (the one being edited
   * unless given); if not, says so.
   */
  const roomForLayer = (rev = revsRef.current[activeRef.current]) => {
    const count = rev?.edit.layers.length ?? 0;
    if (count < REV_MAX_LAYERS) return true;
    showError(`A Rev can hold up to ${REV_MAX_LAYERS} captions and stickers.`);
    return false;
  };

  /** Whether another photo fits on a Rev; if not, says so. */
  const roomForPhoto = (rev: BatchRev) => {
    if (!roomForLayer(rev)) return false;
    if (countRevPhotos(rev.edit.layers) < REV_MAX_PHOTO_LAYERS) return true;
    showError(
      `A Rev can hold up to ${REV_MAX_PHOTO_LAYERS} photos on top. Take one off to add another.`
    );
    return false;
  };

  const openText = (id: string | null) => {
    const revId = revsRef.current[activeRef.current]?.id;
    if (!revId || (!id && !roomForLayer())) return;
    const layer = id ? layers.find((item) => item.id === id) : null;
    setTextTarget({
      id,
      revId,
      draft:
        layer?.type === 'text'
          ? textDraftOf(layer)
          : { ...lastTextRef.current, text: '' },
      scale: stageScale(),
    });
  };

  /** Tags a just-added layer for a moment, so it pops in and nothing else does. */
  const markFresh = (id: string) => {
    setFresh((current) => [...current, id]);
    window.clearTimeout(freshTimerRef.current);
    freshTimerRef.current = window.setTimeout(() => setFresh([]), FRESH_MS);
  };

  const finishText = (draft: RevTextDraft) => {
    const target = textTarget;
    setTextTarget(null);
    if (!target) return;
    const text = cleanRevText(draft.text);
    if (!text) {
      if (target.id) {
        change(
          (current) => ({
            ...current,
            layers: current.layers.filter((item) => item.id !== target.id),
          }),
          target.revId
        );
      }
      return;
    }
    lastTextRef.current = { ...draft, text: '' };
    if (target.id) {
      change(
        (current) => ({
          ...current,
          layers: current.layers.map((item) =>
            item.id === target.id && item.type === 'text'
              ? { ...item, ...draft, text }
              : item
          ),
        }),
        target.revId
      );
      return;
    }
    const id = newLayerId();
    change((current) => {
      const layer: RevTextLayer = {
        id,
        type: 'text',
        z: topZ(current.layers) + 1,
        ...NEW_LAYER_PLACE,
        y: REV_STAGE_HEIGHT * 0.4,
        ...draft,
        text,
      };
      return { ...current, layers: [...current.layers, layer] };
    }, target.revId);
    markFresh(id);
  };

  /** Adds a sticker to the Rev being edited; gives its id, or null if full. */
  const addLayer = (layer: NewLayer): string | null => {
    if (!roomForLayer()) return null;
    const id = newLayerId();
    change((current) => ({
      ...current,
      layers: [
        ...current.layers,
        {
          ...NEW_LAYER_PLACE,
          ...layer,
          id,
          z: topZ(current.layers) + 1,
        } as RevLayer,
      ],
    }));
    markFresh(id);
    return id;
  };

  /**
   * A Torq post's card, loaded after its link sticker was added, goes on
   * the sticker so the posted Rev carries it. It isn't an edit of yours, so
   * it adds no undo step, and the steps before keep it too.
   */
  const attachPostCard = (
    revId: string,
    layerId: string,
    post: RevPostSnapshot
  ) => {
    const bare = (item: RevLayer) =>
      item.id === layerId && item.type === 'link' && !item.post;
    const withCard = (state: EditState): EditState =>
      state.layers.some(bare)
        ? {
            ...state,
            layers: state.layers.map((item) =>
              bare(item) ? { ...item, post } : item
            ),
          }
        : state;
    const list = revsRef.current;
    const rev = list.find((item) => item.id === revId);
    if (!mountedRef.current || !rev || !rev.edit.layers.some(bare)) return;
    const history = historiesRef.current.get(revId);
    if (history) historiesRef.current.set(revId, history.map(withCard));
    commit(
      list.map((item) =>
        item.id === revId ? { ...item, edit: withCard(item.edit) } : item
      )
    );
  };

  /**
   * A link sticker, with the card of the Torq post it links to when the
   * picker had it. If the picker stopped waiting for it, it is fetched now.
   */
  const addLink = (url: string, post?: RevPostSnapshot) => {
    const id = addLayer({
      type: 'link',
      url,
      variant: isRevPostLink(url) ? REV_POST_CARD_DEFAULT_VARIANT : 0,
      ...(post && { post }),
    });
    const revId = revsRef.current[activeRef.current]?.id;
    if (!id || !revId || post || !isRevPostLink(url)) return;
    void loadRevPostCard(url).then(
      (found) => found && attachPostCard(revId, id, found)
    );
  };

  const pickSticker = (kind: RevStickerKind) => {
    setPollTarget(null);
    if (kind === 'photo') {
      setTool(null);
      const rev = revsRef.current[activeRef.current];
      if (rev && roomForPhoto(rev)) photoInputRef.current?.click();
      return;
    }
    setTool(kind);
  };

  /**
   * Keeps a photo layer's picture with the draft. Closing waits a moment for
   * it, as for a picked photo or video.
   */
  const keepPhoto = (revId: string, layerId: string, file: File) => {
    if (!draftName || !autosaveRef.current) return;
    const writing: Promise<void> = putRevDraftPhoto(
      draftName,
      revId,
      layerId,
      file
    ).then((result) => {
      photoWritesRef.current.delete(writing);
      if (result === 'saved') {
        unkeptPhotosRef.current.delete(layerId);
        return;
      }
      unkeptPhotosRef.current.add(layerId);
      if (photoWarnedRef.current) return;
      if (!mountedRef.current || closingRef.current) return;
      photoWarnedRef.current = true;
      showError(
        result === 'quota'
          ? "There isn't room on this device to keep this photo with your draft. Share the Rev before you close the editor."
          : "This photo couldn't be kept with your draft on this device. Share the Rev before you close the editor."
      );
    });
    photoWritesRef.current.add(writing);
  };

  /**
   * A photo stuck on the Rev it was picked on: made smaller, then placed in
   * the middle on top of everything. It takes its turn with other picks.
   */
  const addPhoto = (file: File) => {
    const revId = revsRef.current[activeRef.current]?.id;
    const run = async () => {
      if (!revId || !mountedRef.current || closingRef.current) return;
      if (!isImageFile(file) || isGifFile(file)) {
        showError('Choose a photo (JPEG, PNG, or WebP).');
        return;
      }
      setChecking(true);
      let prepared: Awaited<ReturnType<typeof prepareRevPhoto>>;
      try {
        prepared = await prepareRevPhoto(file);
      } catch (error) {
        showError(errorText(error, "This photo couldn't be read."));
        return;
      } finally {
        if (mountedRef.current) setChecking(false);
      }
      const rev = revsRef.current.find((item) => item.id === revId);
      // Taken out, or full, while it was made smaller.
      if (!mountedRef.current || closingRef.current || !rev) return;
      if (!roomForPhoto(rev)) return;
      const picture = new File([prepared.blob], file.name, {
        type: prepared.mimeType,
      });
      const id = newLayerId();
      updateRev(revId, (item) => ({
        ...item,
        photos: new Map(item.photos).set(id, {
          file: picture,
          url: URL.createObjectURL(picture),
        }),
      }));
      change(
        (current) => ({
          ...current,
          layers: [
            ...current.layers,
            {
              id,
              type: 'image',
              identifier: '',
              width: prepared.width,
              height: prepared.height,
              x: REV_STAGE_WIDTH / 2,
              y: REV_STAGE_HEIGHT / 2,
              scale: revPhotoStartScale(prepared),
              rotation: 0,
              z: topZ(current.layers) + 1,
            },
          ],
        }),
        revId
      );
      markFresh(id);
      keepPhoto(revId, id, picture);
    };
    const next = pickQueueRef.current.then(run, run);
    pickQueueRef.current = next;
  };

  const onPhotoInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) addPhoto(file);
  };

  /**
   * Moves the photo being placed to the front or the back of the Rev, or
   * behind its main photo or video (and to the back among those there).
   */
  const placePhoto = (place: RevPhotoPlace) => {
    const id = photoTarget;
    setTool(null);
    setPhotoTarget(null);
    // Already there: nothing changes, so no Undo step either.
    if (!id || photoAt?.[place]) return;
    change((current) => ({
      ...current,
      layers: restackRevLayer(
        current.layers,
        id,
        place === 'front' ? 'front' : 'back'
      ).map((item) =>
        item.id === id && item.type === 'image'
          ? { ...item, behind: place === 'behind' ? true : undefined }
          : item
      ),
    }));
  };

  const finishPoll = (draft: RevPollDraft) => {
    const editing = pollTarget;
    setTool(null);
    setPollTarget(null);
    if (editing) {
      change((current) => ({
        ...current,
        layers: current.layers.map((item) =>
          item.id === editing && item.type === 'poll'
            ? { ...item, ...draft }
            : item
        ),
      }));
      return;
    }
    addLayer({ type: 'poll', ...draft, variant: 0 });
  };

  /** A tap on a layer: edit text or a poll, restyle a sticker, or lift it. */
  const tapLayer = (id: string) => {
    // Tapped on a Rev that isn't shown any more: nothing to open it on.
    const gesture = gestureRef.current;
    if (gesture && gesture.revId !== revsRef.current[activeRef.current]?.id) {
      return;
    }
    const layer = layers.find((item) => item.id === id);
    if (!layer) return;
    if (layer.type === 'text') {
      openText(id);
      return;
    }
    if (layer.type === 'poll') {
      setPollTarget(id);
      setTool('poll');
      return;
    }
    if (layer.type === 'image') {
      setPhotoTarget(id);
      setTool('photo');
      return;
    }
    change((current) => ({
      ...current,
      layers: current.layers.map((item) => {
        if (item.id !== id) return item;
        if (item.type === 'mention' || item.type === 'link') {
          // Post cards have four looks; other stickers three.
          return { ...item, variant: nextStickerVariant(item) };
        }
        return { ...item, z: topZ(current.layers) + 1 };
      }),
    }));
  };

  // A drag or pinch lands on the Rev it began on; the wheel's on the one
  // shown.
  const moveLayer = useCallback(
    (id: string, transform: RevTransform) => {
      change(
        (current) =>
          id === REV_MEDIA_ID
            ? { ...current, frame: { ...current.frame, media: transform } }
            : {
                ...current,
                layers: current.layers.map((item) =>
                  item.id === id ? { ...item, ...transform } : item
                ),
              },
        gestureRef.current?.revId
      );
    },
    [change]
  );

  const removeLayer = useCallback(
    (id: string, revId?: string) => {
      // Gone already (an undo while it shrank away): no empty undo step.
      change(
        (current) =>
          current.layers.some((item) => item.id === id)
            ? {
                ...current,
                layers: current.layers.filter((item) => item.id !== id),
              }
            : current,
        revId
      );
    },
    [change]
  );

  /**
   * Shrinks a layer away, toward the bin when it was dropped there, and then
   * removes it. Its box keeps the transform the gestures wrote: the content
   * shrinks and fades, and the box only slides, with its own translate.
   */
  const discardLayer = (id: string, intoBin: boolean) => {
    if (leavingRef.current.has(id)) return;
    // The Rev it is on, should another be picked while it shrinks.
    const revId =
      gestureRef.current?.revId ?? revsRef.current[activeRef.current]?.id;
    const node = Array.from(
      stageAreaRef.current?.querySelectorAll<HTMLElement>('[data-rev-layer]') ??
        []
    ).find((item) => item.dataset.revLayer === id);
    const content = node?.querySelector(':scope > :not([data-rev-handle])');
    if (!node || !(content instanceof HTMLElement) || !canAnimate(content)) {
      removeLayer(id, revId);
      return;
    }
    leavingRef.current.add(id);
    node.dataset.leaving = 'true';
    const timing = { duration: BIN_MS, easing: REV_EASE_IN };
    const motions = [
      playMotion(
        content,
        [
          { opacity: 1, scale: '1' },
          { opacity: 0, scale: '0.2' },
        ],
        { ...timing, commit: true }
      ),
    ];
    const bin = intoBin ? trashRef.current?.getBoundingClientRect() : null;
    if (bin) {
      const box = node.getBoundingClientRect();
      const scale = stageScale();
      const x = (bin.left + bin.width / 2 - (box.left + box.width / 2)) / scale;
      const y = (bin.top + bin.height / 2 - (box.top + box.height / 2)) / scale;
      motions.push(
        playMotion(
          node,
          [{ translate: '0 0' }, { translate: `${x}px ${y}px` }],
          timing
        )
      );
      setBinning((count) => count + 1);
    }
    void Promise.all(motions)
      .catch(() => undefined)
      .then(() => {
        leavingRef.current.delete(id);
        if (!mountedRef.current) return;
        if (bin) setBinning((count) => count - 1);
        removeLayer(id, revId);
      });
  };

  const { dragging, handlers } = useRevLayerGestures({
    // Nothing changes while the set is being posted.
    active: Boolean(media && edit) && !publishing,
    stageAreaRef,
    trashRef,
    layers,
    media: frame?.media ?? null,
    onChange: moveLayer,
    onRemove: (id) => discardLayer(id, true),
    onTap: tapLayer,
    guides: {
      vertical: verticalGuideRef,
      horizontal: horizontalGuideRef,
      angle: angleRef,
    },
  });

  // The stage notes which Rev a gesture began on, and that it is held, so
  // the strip can't show another Rev until it is let go.
  const stageHandlers = {
    ...handlers,
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (publishing) return;
      const pointers = stagePointersRef.current;
      const revId = revsRef.current[activeRef.current]?.id;
      if (!pointers.size && revId) gestureRef.current = { revId };
      pointers.add(event.pointerId);
      setStageHeld(true);
      handlers.onPointerDown(event);
    },
  };

  const toggleFill = () => {
    if (!media || !frame) return;
    const filled = fillScale(media);
    const isFilled = Math.abs(frame.media.scale - filled) < 0.01 && filled > 1;
    change((current) => ({
      ...current,
      frame: {
        ...current.frame,
        media: {
          x: REV_STAGE_WIDTH / 2,
          y: REV_STAGE_HEIGHT / 2,
          rotation: 0,
          scale: isFilled ? 1 : filled,
        },
      },
    }));
  };

  const cycleBackground = () => {
    change((current) => {
      const index = BACKGROUNDS.indexOf(current.frame.background);
      return {
        ...current,
        frame: {
          ...current.frame,
          background: BACKGROUNDS[(index + 1) % BACKGROUNDS.length],
        },
      };
    });
  };

  /**
   * A video's picture for its poster: the still taken when it was picked,
   * else the frame on the stage, else a frame taken now.
   */
  const videoStill = async (
    video: Extract<PickedMedia, { type: 'video' }>,
    onStage: boolean
  ): Promise<CanvasImageSource | null> => {
    const still = video.stillUrl
      ? await loadImage(video.stillUrl).catch(() => null)
      : null;
    if (still) return still;
    const live = onStage ? stageAreaRef.current?.querySelector('video') : null;
    if (live && live.readyState >= 2) return live;
    const taken = await captureVideoFrame(video.url).catch(() => null);
    if (!taken) return null;
    const url = URL.createObjectURL(taken);
    try {
      return await loadImage(url).catch(() => null);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  /**
   * One Rev made ready to post: its photo made smaller, its poster, its
   * drawing, and the pictures of the photos stuck on it.
   */
  const prepareItem = async (
    rev: BatchRev,
    onStage: boolean
  ): Promise<RevBatchItem> => {
    const { media: picked, edit: state } = rev;
    const photos = await compositePhotos(rev, true);
    let prepared: RevBatchItem['media'];
    let still: CanvasImageSource | null;
    let baked: RevBaked | null = null;
    if (picked.type === 'image') {
      const image = await prepareRevImage(picked.file);
      prepared = {
        file: image.blob,
        type: 'image',
        mimeType: image.mimeType,
        width: image.width,
        height: image.height,
      };
      still = await loadImage(picked.url);
      // What covers the photo goes into the photo itself, so whoever opens
      // the picture on its own sees a covered face covered too.
      const covered = await bakePhoto(
        image.blob,
        { width: image.width, height: image.height },
        state.frame,
        state.layers,
        photos,
        state.strokes
      );
      if (covered) {
        prepared = {
          ...prepared,
          file: covered.blob,
          mimeType: covered.blob.type || prepared.mimeType,
        };
        still = covered.canvas;
        baked = {
          layers: state.layers.filter(isRevBakeable).map((layer) => layer.id),
          ...(hasVisibleStrokes(state.strokes) && { drawing: true as const }),
        };
      }
    } else {
      prepared = {
        file: picked.file,
        type: 'video',
        mimeType: picked.mimeType,
        width: picked.width,
        height: picked.height,
        durationMs: picked.durationMs,
      };
      still = await videoStill(picked, onStage);
      // Shown on the stage now (Share picks it), where its picture can play.
      if (!still) {
        throw new FriendlyError(
          "This video's picture couldn't be read yet. Let it play for a moment, then share again."
        );
      }
    }
    const poster = await renderRevPoster(
      still,
      { width: picked.width, height: picked.height },
      state.frame,
      state.strokes,
      // Every photo goes on the poster too, for the grid and the top bar.
      photos,
      undefined,
      state.layers
    );
    const drawing = await exportDrawing(state.strokes);
    return {
      media: prepared,
      poster: { file: poster.blob, width: poster.width, height: poster.height },
      drawing: drawing && {
        file: drawing.blob,
        width: drawing.width,
        height: drawing.height,
      },
      frame: state.frame,
      layers: state.layers,
      photos: photosOf(rev).map(({ layer, photo }) => ({
        layerId: layer.id,
        file: photo.file,
        width: layer.width,
        height: layer.height,
      })),
      likeEmoji: rev.likeEmoji,
      ...(rev.identifier && { identifier: rev.identifier }),
      ...(baked && { baked }),
    };
  };

  /**
   * Shows each video that has no still yet on the stage, in turn, and takes
   * one there, so one Share works on phones that can't read a video any
   * other way. The Rev being edited is shown again after.
   */
  const takeMissingStills = async () => {
    const editing = revsRef.current[activeRef.current]?.id;
    const needed = revsRef.current.filter(
      (rev) => rev.media.type === 'video' && !rev.media.still
    );
    for (const rev of needed) {
      const index = revsRef.current.findIndex((item) => item.id === rev.id);
      if (index < 0) continue;
      // Drawn at once, so its video is on the stage to wait for.
      if (index !== activeRef.current) flushSync(() => switchTo(index));
      await watchStageStill(rev.id, STILL_WAIT_MS).done;
    }
    const back = revsRef.current.findIndex((rev) => rev.id === editing);
    if (back >= 0 && back !== activeRef.current) {
      flushSync(() => switchTo(back));
    }
  };

  /**
   * The published Rev being edited, ready to publish again: a new poster,
   * the drawing only when it was drawn on, and only the photos added here.
   */
  const prepareEditItem = async (
    rev: BatchRev,
    row: RevRow,
    original: RevDocument
  ): Promise<RevEditItem> => {
    const { media: shown, edit: state } = rev;
    let still: CanvasImageSource | null =
      shown.type === 'image'
        ? await loadImage(shown.url)
        : await videoStill(shown, true);
    if (!still) {
      throw new FriendlyError(
        "This video's picture couldn't be read yet. Let it play for a moment, then save again."
      );
    }
    const photos = await compositePhotos(rev, true);
    const drawing = state.strokes.length
      ? await exportDrawing(state.strokes, rev.drawingBase)
      : undefined;
    const bake =
      shown.type === 'image'
        ? await bakeEdit(
            still,
            original,
            state,
            photos,
            rev.drawingBase,
            drawing === undefined ? Boolean(original.drawing) : Boolean(drawing)
          )
        : null;
    if (bake?.canvas) still = bake.canvas;
    const poster = await renderRevPoster(
      still,
      { width: shown.width, height: shown.height },
      state.frame,
      state.strokes,
      photos,
      rev.drawingBase,
      state.layers
    );
    return {
      original,
      identifier: row.identifier,
      place:
        row.batchId !== undefined && row.batchIndex !== undefined
          ? { batchId: row.batchId, batchIndex: row.batchIndex }
          : null,
      poster: { file: poster.blob, width: poster.width, height: poster.height },
      // Left out, the published drawing stays as it is.
      ...(drawing !== undefined && {
        drawing: drawing && {
          file: drawing.blob,
          width: drawing.width,
          height: drawing.height,
        },
      }),
      frame: state.frame,
      layers: state.layers,
      photos: photosOf(rev)
        .filter(({ layer }) => !layer.identifier)
        .map(({ layer, photo }) => ({
          layerId: layer.id,
          file: photo.file,
          width: layer.width,
          height: layer.height,
        })),
      likeEmoji: rev.likeEmoji,
      ...(bake && {
        baked: bake.baked,
        ...(bake.blob && {
          media: {
            file: bake.blob,
            mimeType: bake.blob.type || original.media.mimeType,
          },
        }),
      }),
    };
  };

  /** Saves the published Rev being edited over itself, with one approval. */
  const saveEdit = async (name: string) => {
    const target = editing;
    const original = editedRef.current?.document;
    if (!target || !original || !revsRef.current[0]) return;
    setAsk(null);
    setPublishing(true);
    closeTools();
    try {
      await takeMissingStills();
      const rev = revsRef.current[0];
      const item = await prepareEditItem(rev, target.row, original);
      // Silent and still while Qortal asks.
      holdVideo(true);
      const document = await publishRevEdit({
        userName: name,
        identifierOperations,
        publishMultipleResources,
        item,
      });
      // Pictures shown already load again: the poster, a new drawing, and
      // photos added here.
      const kept = new Set(
        item.layers.flatMap((layer) =>
          layer.type === 'image' && layer.identifier ? [layer.identifier] : []
        )
      );
      markQdnRepublished([
        { name, service: 'IMAGE', identifier: document.poster.identifier },
        ...(item.drawing && document.drawing
          ? [
              {
                name,
                service: 'IMAGE',
                identifier: document.drawing.identifier,
              },
            ]
          : []),
        ...document.layers.flatMap((layer) =>
          layer.type === 'image' && !kept.has(layer.identifier)
            ? [{ name, service: 'IMAGE', identifier: layer.identifier }]
            : []
        ),
      ]);
      // Its tile shows it at once, and it is fetched again before it plays.
      rememberArchivedRevDocument(target.row, document);
      forgetRev(target.row.identifier);
      void prepareRev(target.row, { soon: true });
      showSuccess('Rev updated');
      leave();
    } catch (error) {
      holdVideo(false);
      if (!isHubDecline(error)) {
        showError(errorText(error, "This Rev couldn't be saved. Try again."));
      }
    } finally {
      if (mountedRef.current && !closingRef.current) setPublishing(false);
    }
  };

  /** Shares every Rev of the set, in its order, with one approval. */
  const share = async (sizeConfirmed = false) => {
    const start = revsRef.current;
    if (
      !start.length ||
      publishing ||
      checking ||
      closingRef.current ||
      closeWaitingRef.current
    ) {
      return;
    }
    const name = auth?.name;
    if (!name) {
      showError('A Qortal name is required to post a Rev');
      return;
    }
    if (editing) {
      await saveEdit(name);
      return;
    }
    // A big set is a long upload, and a big download for everyone who
    // watches it.
    const bytes = uploadBytes(start);
    if (!sizeConfirmed && bytes > REV_BATCH_WARN_BYTES) {
      setAsk({ kind: 'share-large', count: start.length, bytes });
      return;
    }
    setAsk(null);
    setPublishing(true);
    closeTools();
    // One taken out a moment ago stays out.
    forgetRemoved();
    void autosaveRef.current?.flush();
    const several = start.length > 1;
    try {
      if (several) setProgress({ done: 0, total: start.length });
      await takeMissingStills();
      // As it is now, with the stills just taken.
      const list = revsRef.current;
      const items: RevBatchItem[] = [];
      for (const [index, rev] of list.entries()) {
        if (several) setProgress({ done: index, total: list.length });
        try {
          items.push(await prepareItem(rev, index === activeRef.current));
        } catch (error) {
          throw Object.assign(
            new FriendlyError(
              `${several ? `Rev ${index + 1}: ` : ''}${errorText(error, "This Rev couldn't be posted. Try again.")}`
            ),
            { revIndex: index }
          );
        }
      }
      setProgress(null);
      // The video holds still while Qortal asks and uploads, which can take
      // minutes; it was already silent from the moment Share was tapped.
      holdVideo(true);
      const published = await publishRevBatch({
        userName: name,
        identifierOperations,
        publishMultipleResources,
        items,
        batchId: batchIdRef.current,
        // Kept with the draft, so trying again overwrites whatever got
        // through instead of posting it twice.
        onReserved: ({ identifiers, batchId }) => {
          batchIdRef.current = batchId;
          const reserved = new Map(
            list.map((rev, index) => [rev.id, identifiers[index]])
          );
          commit(
            revsRef.current.map((rev) => ({
              ...rev,
              identifier: reserved.get(rev.id) ?? rev.identifier,
            }))
          );
          void autosaveRef.current?.flush();
        },
      });
      // Posted: the draft goes, and nothing saves it again. A draft this
      // opening couldn't read was never shown, so it stays.
      const ours = autosaveRef.current !== null;
      autosaveRef.current?.cancel();
      autosaveRef.current = null;
      if (draftName && ours) void clearRevDraft(draftName);
      const now = Date.now();
      const rows: RevRow[] = published.map((rev) => ({
        name,
        identifier: rev.identifier,
        created: now,
        ...(rev.batchId && {
          batchId: rev.batchId,
          batchIndex: rev.batchIndex,
        }),
      }));
      // Your gold ring shows at once, everywhere your avatar does, with the
      // whole set in its order, and stays bright until you watch it.
      addOwnPending(rows);
      // Fetched now, in order, so each plays at once when tapped. The node's
      // search can take minutes to list them, so the top bar's own check
      // can't yet.
      for (const row of rows) void prepareRev(row, { soon: true });
      // Offered to the feed too, as one Rev post, once the editor has gone.
      // The posters just published show in the offer straight away. It is
      // posted either way: an offer that can't be made is only a toast.
      let offered = false;
      if (offerToFeed && !revsHidden && published.length === items.length) {
        try {
          const offer: RevPostItem[] = published.map((rev, index) => {
            const { media: picked } = items[index];
            return {
              name,
              identifier: rev.identifier,
              createdAt: rev.document?.createdAt || now,
              type: picked.type,
              ...(picked.type === 'video' && picked.durationMs
                ? { durationMs: Math.round(picked.durationMs) }
                : {}),
              ...(picked.mimeType ? { mimeType: picked.mimeType } : {}),
              ...(rev.batchId && typeof rev.batchIndex === 'number'
                ? { batchId: rev.batchId, batchIndex: rev.batchIndex }
                : {}),
            };
          });
          setShareOffer({
            items: offer,
            posters: items.map((item) => URL.createObjectURL(item.poster.file)),
          });
          offered = true;
        } catch {
          offered = false;
        }
      }
      if (!offered) {
        showSuccess(
          rows.length === 1 ? 'Rev posted' : `${rows.length} Revs posted`
        );
      }
      refreshRevTray();
      leave();
    } catch (error) {
      // Nothing is lost: the set, and what was reserved for it, stay here
      // and in the draft. The Rev that needs looking at is shown.
      const index = (error as { revIndex?: unknown } | null)?.revIndex;
      if (typeof index === 'number' && index !== activeRef.current) {
        if (revsRef.current[index]) switchTo(index);
      }
      holdVideo(false);
      if (!isHubDecline(error)) {
        showError(
          errorText(
            error,
            several
              ? "These Revs couldn't be posted. Try again."
              : "This Rev couldn't be posted. Try again."
          )
        );
      }
    } finally {
      setProgress(null);
      // While it slides away, the button keeps saying "Posting".
      if (mountedRef.current && !closingRef.current) setPublishing(false);
    }
  };

  const filled =
    media && frame
      ? fillScale(media) > 1 &&
        Math.abs(frame.media.scale - fillScale(media)) < 0.01
      : false;
  const drawing = tool === 'draw';
  const overlayOpen = Boolean(textTarget) || (tool !== null && tool !== 'gif');
  const chromeHidden = Boolean(dragging) || binning > 0 || overlayOpen;
  const binOpen = Boolean(dragging) || binning > 0;
  const editingPoll = pollTarget
    ? layers.find(
        (item): item is Extract<RevLayer, { type: 'poll' }> =>
          item.id === pollTarget && item.type === 'poll'
      )
    : undefined;
  const placingPhoto = photoTarget
    ? layers.find(
        (item): item is RevImageLayer =>
          item.id === photoTarget && item.type === 'image'
      )
    : undefined;
  // Over the main photo or video, it is at the back under every other layer.
  const overMedia = stacked.filter(
    (item) => !(item.type === 'image' && item.behind)
  );
  const photoAt = placingPhoto && {
    behind: Boolean(placingPhoto.behind),
    front:
      !placingPhoto.behind &&
      stacked[stacked.length - 1]?.id === placingPhoto.id,
    back: !placingPhoto.behind && overMedia[0]?.id === placingPhoto.id,
  };

  // The photo was taken off meanwhile (Ctrl+Z): its sheet goes too.
  const photoGone = tool === 'photo' && !placingPhoto;
  useEffect(() => {
    if (photoGone) setTool(null);
  }, [photoGone]);

  /** What the confirm dialog says and does for each question. */
  const wordsFor = (question: Ask) => {
    const several = question.count > 1;
    const discardTitle = several
      ? `Discard these ${question.count} Revs?`
      : 'Discard this Rev?';
    const everything = several
      ? 'these Revs and everything on them'
      : 'your photo or video and everything on it';
    const Everything = `${everything[0].toUpperCase()}${everything.slice(1)}`;
    const closeKeeping = () => {
      void autosaveRef.current?.flush();
      leave();
    };
    // A stray Enter or Space mustn't lose anything for good.
    const losing = { confirmText: 'Discard', initialFocus: 'cancel' as const };
    switch (question.kind) {
      case 'discard':
        return {
          ...losing,
          title: discardTitle,
          message: question.drafts
            ? 'Your draft and everything on it will be deleted from this device.'
            : `${Everything} will be lost.`,
          onConfirm: discardDraft,
        };
      case 'close': {
        const { lostAt, reason } = question;
        if (reason === 'unkept' && lostAt.length < question.count) {
          return {
            ...losing,
            title: 'Close and lose some Revs?',
            message: `${revNames(lostAt)} ${lostAt.length === 1 ? "isn't" : "aren't"} kept on this device and will be lost.`,
            confirmText: 'Close',
            onConfirm: closeKeeping,
          };
        }
        const why = {
          unsupported: `This device can't keep drafts, so ${everything} will be lost.`,
          'signed-out': `${several ? 'These Revs were' : 'This Rev was'} started without a Qortal name, so ${several ? 'they' : 'it'} can't be kept as a draft. ${Everything} will be lost.`,
          blocked: `Your saved draft couldn't be opened, so ${several ? 'these Revs' : 'this Rev'} can't be kept without replacing it. ${Everything} will be lost.`,
          unkept: `${several ? 'They' : 'It'} couldn't be kept as a draft on this device, so ${everything} will be lost.`,
        };
        return {
          ...losing,
          title: discardTitle,
          message: why[reason],
          onConfirm: closeKeeping,
        };
      }
      case 'discard-edit':
        return {
          ...losing,
          title: 'Discard your changes?',
          message: 'Your Rev stays as it was posted.',
          onConfirm: leave,
        };
      case 'share-large':
        return {
          title: `Share ${question.count} Revs?`,
          message: `Together they come to about ${Math.round(question.bytes / (1024 * 1024))} MB. Uploading may take a while, and everyone who watches downloads them all. Keep Torq open until they're posted.`,
          confirmText: 'Share',
          confirmColor: 'primary' as const,
          onConfirm: () => void share(true),
        };
    }
  };
  // Kept while the dialog fades away, so its words don't change.
  const words = askedRef.current && wordsFor(askedRef.current);

  return (
    <EditorDialog
      ref={dialogRef}
      open={open}
      onClose={onDialogClose}
      fullScreen={phone}
      slotProps={{
        // The window's own motion replaces the default fade.
        transition: { appear: false },
        // The stage keeps its height under the keyboard; focusing a field
        // must not scroll it out of place.
        paper: {
          onScroll: (event: UIEvent<HTMLDivElement>) => {
            event.currentTarget.scrollTop = 0;
          },
        },
      }}
      aria-label={editing ? 'Edit Rev' : 'New Rev'}
      data-testid="rev-editor"
    >
      <input
        ref={inputRef}
        type="file"
        accept={REV_ACCEPT}
        multiple
        hidden
        onChange={onInputChange}
        data-testid="rev-file-input"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        onChange={onPhotoInputChange}
        data-testid="rev-photo-input"
      />

      {!current || !media || !edit || !frame ? (
        <PickScreen
          onDragOver={(event) => {
            event.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={onDrop}
        >
          <PickClose
            aria-label="Close"
            data-close-x="plain"
            onClick={() => void requestClose()}
          >
            <CloseIcon />
          </PickClose>
          {restoring ? (
            <Opening>
              <CircularProgress
                size={44}
                sx={{ color: '#fff' }}
                aria-label={editing ? 'Opening your Rev' : 'Opening your draft'}
              />
            </Opening>
          ) : (
            <PickCard
              data-drop={dropping ? 'true' : undefined}
              disabled={checking}
              onClick={() => inputRef.current?.click()}
            >
              {checking ? (
                <CircularProgress size={44} sx={{ color: '#fff' }} />
              ) : (
                <AddPhotoAlternateIcon />
              )}
              <Typography sx={{ fontSize: 19, fontWeight: 750 }}>
                {checking ? 'Checking…' : 'Choose a photo or video'}
              </Typography>
              <Typography
                sx={{ fontSize: 14, opacity: 0.72, lineHeight: 1.45 }}
              >
                Up to {REV_MAX_BATCH} at once. {REV_VIDEO_LIMIT_TEXT}
                {!phone && ' You can also drop or paste a photo here.'}
              </Typography>
            </PickCard>
          )}
          {trouble && (
            <DraftTroubleNote role="status">
              {TROUBLE_TEXT[trouble]} Starting a new Rev won't replace it.
              {/* What failed once may open now; a newer Torq's can't. */}
              {trouble !== 'newer' && !checking && (
                <ButtonBase onClick={retryDraft}>Try again</ButtonBase>
              )}
            </DraftTroubleNote>
          )}
        </PickScreen>
      ) : (
        <Screen>
          <StageArea ref={stageAreaRef} {...stageHandlers}>
            <RevStage
              // Each Rev has a stage of its own, so a video never carries
              // over to the next.
              key={current.id}
              media={{
                type: media.type,
                src: media.url,
                width: media.width,
                height: media.height,
              }}
              frame={frame}
              layers={stacked}
              photoSrc={(layer) => current.photos.get(layer.id)?.url}
              backdropSrc={media.type === 'video' ? media.stillUrl : undefined}
              // Silent while posting: Qortal's approval and the upload cover
              // the editor, and the sound would play on behind them.
              videoProps={{
                autoPlay: true,
                loop: true,
                muted: muted || publishing,
              }}
              drawing={
                <RevDrawCanvas
                  strokes={edit.strokes}
                  canvasRef={drawCanvasRef}
                  base={current.drawingBase}
                />
              }
              layerProps={(layer): LayerBoxProps => ({
                role: 'button',
                tabIndex: 0,
                'aria-label': layerLabel(layer),
                'data-fresh': fresh.includes(layer.id) ? 'true' : undefined,
                onKeyDown: (event) => {
                  if (publishing) return;
                  if (event.key === 'Enter') tapLayer(layer.id);
                  if (event.key === 'Delete' || event.key === 'Backspace') {
                    discardLayer(layer.id, false);
                  }
                },
              })}
              layerExtra={() => (
                <RotateHandle data-rev-handle="" aria-hidden>
                  <RotateRightIcon />
                </RotateHandle>
              )}
            />
          </StageArea>
          <Guide ref={verticalGuideRef} data-axis="vertical" aria-hidden />
          <Guide ref={horizontalGuideRef} data-axis="horizontal" aria-hidden />
          <AngleReadout ref={angleRef} aria-hidden />

          <TopBar
            data-hidden={chromeHidden ? 'true' : undefined}
            aria-hidden={chromeHidden || undefined}
            inert={chromeHidden}
          >
            <IconButton
              aria-label="Close"
              data-close-x="plain"
              aria-busy={closeWaiting || undefined}
              onClick={() => void requestClose()}
            >
              {/* A Rev picked just now is still being kept. */}
              {closeWaiting ? (
                <CircularProgress size={20} sx={{ color: '#fff' }} />
              ) : (
                <CloseIcon />
              )}
            </IconButton>
            <ToolGroup inert={publishing}>
              {canUndo && (
                <IconButton aria-label="Undo" onClick={undo} data-pop="">
                  <UndoIcon />
                </IconButton>
              )}
              {media.type === 'video' && (
                <IconButton
                  aria-label={muted ? 'Play sound' : 'Mute'}
                  onClick={() => setMuted((current) => !current)}
                >
                  {muted ? <VolumeOffIcon /> : <VolumeUpIcon />}
                </IconButton>
              )}
              <IconButton
                aria-label="Change background"
                onClick={cycleBackground}
              >
                <BackgroundDot
                  style={
                    frame.background === REV_DEFAULT_BACKGROUND
                      ? undefined
                      : { background: frame.background }
                  }
                />
              </IconButton>
              {fillScale(media) > 1.01 && (
                <IconButton
                  aria-label={
                    filled ? 'Fit the whole picture' : 'Fill the screen'
                  }
                  onClick={toggleFill}
                >
                  {filled ? <FitScreenIcon /> : <ZoomOutMapIcon />}
                </IconButton>
              )}
              <IconButton aria-label="Draw" onClick={() => setTool('draw')}>
                <BrushIcon />
              </IconButton>
              <IconButton
                aria-label="Add a sticker"
                onClick={() => {
                  if (roomForLayer()) setTool('stickers');
                }}
              >
                <RevStickersIcon />
              </IconButton>
              <IconButton aria-label="Add text" onClick={() => openText(null)}>
                <TextFieldsIcon />
              </IconButton>
            </ToolGroup>
          </TopBar>

          <BottomBar
            data-hidden={chromeHidden ? 'true' : undefined}
            aria-hidden={chromeHidden || undefined}
            // While the stage is held, a second finger landing here pinches
            // the picture rather than picking another Rev or sharing.
            inert={chromeHidden || stageHeld}
          >
            {canPutBack && (
              <BarRow>
                <RemovedNote role="status">
                  Rev removed
                  <ButtonBase onClick={undoRemove}>Undo</ButtonBase>
                </RemovedNote>
              </BarRow>
            )}
            {/* A published Rev being edited stays one Rev. */}
            {!editing && (
              <StripRow>
                <RevBatchStrip
                  items={revs.map((rev) => thumbOf(rev, thumbs))}
                  active={active}
                  max={REV_MAX_BATCH}
                  disabled={publishing}
                  adding={checking}
                  onSelect={selectRev}
                  onAdd={() => inputRef.current?.click()}
                  onRemove={removeRev}
                  onReorder={moveRev}
                />
                <IconButton
                  aria-label="Discard draft"
                  title="Discard draft"
                  disabled={publishing}
                  onClick={() =>
                    setAsk({
                      kind: 'discard',
                      count: revs.length,
                      drafts: autosaveRef.current !== null,
                    })
                  }
                >
                  <DeleteOutlineIcon />
                </IconButton>
              </StripRow>
            )}
            <BarRow>
              <LikeChoice
                aria-label={`Like button: ${likeEmoji ?? 'heart'}`}
                disabled={publishing}
                onClick={() => setTool('like')}
                data-testid="rev-like-choice"
              >
                <span className="choice" key={likeEmoji ?? 'heart'} aria-hidden>
                  {likeEmoji ?? <FavoriteIcon />}
                </span>
                Likes
              </LikeChoice>
              <ShareButton
                onClick={() => void share()}
                disabled={publishing || checking || closeWaiting || !auth?.name}
                data-testid="rev-share"
              >
                <QortalAvatar
                  name={auth?.name ?? undefined}
                  alt=""
                  aria-hidden
                  revRing={false}
                  sx={{ width: 30, height: 30, fontSize: 14 }}
                >
                  {auth?.name?.[0]?.toUpperCase()}
                </QortalAvatar>
                <ShareLabel
                  key={
                    publishing
                      ? progress
                        ? `preparing-${progress.done}`
                        : 'posting'
                      : 'share'
                  }
                >
                  {publishing ? (
                    <>
                      {progress
                        ? `Preparing ${progress.done + 1} of ${progress.total}`
                        : editing
                          ? 'Saving'
                          : 'Posting'}
                      <CircularProgress size={16} thickness={5} />
                    </>
                  ) : editing ? (
                    'Save Rev'
                  ) : revs.length > 1 ? (
                    `Share ${revs.length} Revs`
                  ) : (
                    'Share Rev'
                  )}
                </ShareLabel>
              </ShareButton>
            </BarRow>
          </BottomBar>

          <Trash
            // The gestures only drop into the bin while it shows, as when it
            // was only there during a drag.
            ref={binOpen ? trashRef : undefined}
            data-show={binOpen ? 'true' : undefined}
            data-over={dragging?.overTrash || binning > 0 ? 'true' : undefined}
            aria-hidden
            data-testid="rev-bin"
          >
            <DeleteOutlineIcon />
          </Trash>

          {textTarget && (
            <RevTextTool
              initial={textTarget.draft}
              stageScale={textTarget.scale}
              onDone={finishText}
              stageAreaRef={stageAreaRef}
              loadComposite={loadComposite}
              onPicking={holdVideo}
            />
          )}

          {drawing && (
            <RevDrawTool
              stageAreaRef={stageAreaRef}
              canvasRef={drawCanvasRef}
              strokes={edit.strokes}
              base={current.drawingBase}
              onStroke={(stroke) =>
                change((current) => ({
                  ...current,
                  strokes: [...current.strokes, stroke],
                }))
              }
              onUndo={undo}
              canUndo={canUndo}
              onDone={() => setTool(null)}
            />
          )}

          {tool === 'stickers' && (
            <RevStickerTray
              hasPoll={layers.some((item) => item.type === 'poll')}
              onPick={pickSticker}
              onClose={() => setTool(null)}
            />
          )}
          {tool === 'photo' && photoAt && (
            <RevPhotoSheet
              at={photoAt}
              onPlace={placePhoto}
              onRemove={() => {
                setTool(null);
                setPhotoTarget(null);
                if (placingPhoto) discardLayer(placingPhoto.id, false);
              }}
              onClose={() => {
                setTool(null);
                setPhotoTarget(null);
              }}
            />
          )}
          {tool === 'mention' && (
            <RevMentionPicker
              onPick={(name) => {
                setTool(null);
                addLayer({ type: 'mention', name, variant: 0 });
              }}
              onClose={() => setTool(null)}
            />
          )}
          {tool === 'link' && (
            <RevLinkPicker
              onPick={(url, post) => {
                setTool(null);
                addLink(url, post);
              }}
              onClose={() => setTool(null)}
            />
          )}
          {tool === 'poll' && (
            <RevPollTool
              initial={editingPoll}
              onDone={finishPoll}
              onClose={() => {
                setTool(null);
                setPollTarget(null);
              }}
            />
          )}
          {tool === 'like' && (
            <RevLikeEmojiPicker
              value={likeEmoji}
              onPick={(emoji) => {
                setLikeEmoji(emoji);
                setTool(null);
              }}
              onMore={() => setTool('like-more')}
              onClose={() => setTool(null)}
            />
          )}
          {(tool === 'emoji' || tool === 'like-more') && (
            <EmojiShade onPointerDown={(event) => event.stopPropagation()}>
              <IconButton
                aria-label="Close"
                data-close-x="plain"
                onClick={() => setTool(null)}
              >
                <CloseIcon />
              </IconButton>
              <EmojiPickerLoader
                onEmojiClick={(data: EmojiClickData) => {
                  setTool(null);
                  if (tool === 'emoji') {
                    addLayer({ type: 'emoji', emoji: data.emoji });
                  } else if (isRevLikeEmoji(data.emoji)) {
                    setLikeEmoji(data.emoji);
                  }
                }}
                autoFocusSearch={false}
                emojiStyle={'native' as EmojiStyle}
                theme={'dark' as Theme}
                width="100%"
                height="calc(100% - 48px)"
                lazyLoadEmojis
              />
            </EmojiShade>
          )}
          <GifPicker
            open={tool === 'gif'}
            onClose={() => setTool(null)}
            onSelect={(gif) => {
              setTool(null);
              addLayer({
                type: 'gif',
                gif: { name: gif.name, identifier: gif.identifier },
              });
            }}
          />
        </Screen>
      )}

      {words && (
        <ConfirmDialog
          open={Boolean(ask)}
          {...words}
          onCancel={() => setAsk(null)}
        />
      )}
    </EditorDialog>
  );
}
