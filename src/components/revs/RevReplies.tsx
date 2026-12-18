import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ButtonBase,
  CircularProgress,
  IconButton,
  InputBase,
} from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import { showError } from 'qapp-core';
import { ConfirmDialog } from '../ConfirmDialog';
import { InlineAppChip, InlineMention } from '../InlineMentions';
import { QortalAvatar } from '../QortalAvatar';
import type { RevReplyItem } from '../../hooks/useRevReplies';
import { useTextFieldSuggestions } from '../../hooks/useTextFieldSuggestions';
import type { Liker } from '../../hooks/useLikes';
import type { SuperLiker } from '../../utils/superLikes';
import { RevSuperLikers } from './RevSuperLikers';
import { useQortalFullScreen } from '../../hooks/useQortalFullScreen';
import {
  releaseSpeed,
  shouldDismissSheet,
} from '../../hooks/useBottomSheetDrag';
import { formatNotificationTimestamp } from '../../utils/notifications';
import {
  REV_REPLY_MAX_CHARS,
  type RevReply,
  type RevReplyTarget,
} from '../../utils/revReplies';
import { replyDateTitle, threadRevReplies } from '../../utils/revReplyThreads';
import { splitRevText } from '../../utils/revText';
import { inlineAppLink } from '../../utils/appMentions';
import { openContentLink } from '../../utils/openContentLink';
import {
  REV_EASE_IN,
  REV_EASE_OUT,
  canAnimate,
  playMotion,
  releaseTiming,
  stopMotion,
} from '../../utils/revMotion';
import { showFailure } from '../../utils/showFailure';

export type RevSheetTab = 'replies' | 'likes';

const REV_QUICK_REACTIONS = ['🔥', '😍', '😂', '😮', '👏', '💯'];

/** Movement before a touch picks the sheet or the list, so taps stay taps. */
const AXIS_SLOP_PX = 6;

type DragSample = { y: number; at: number };

type TouchDrag = {
  id: number;
  x: number;
  y: number;
  /** Where the sheet's offset is measured from. */
  base: number;
  lastY: number;
  /** The list, when the touch began on it. */
  list: HTMLElement | null;
  /** Undecided until the finger moves, then moving the sheet or the list. */
  mode: 'undecided' | 'sheet' | 'list';
  /** Took over from the list partway; back up there, the list has it again. */
  handoff: boolean;
  offset: number;
  samples: DragSample[];
};

/** Up is resisted, down follows the finger. */
function sheetOffset(pulled: number): number {
  return pulled < 0 ? pulled / 6 : pulled;
}

/** Moves the sheet with the finger, taking it from any motion under way. */
function followFinger(sheet: HTMLElement, offset: number) {
  stopMotion(sheet);
  sheet.style.transform = `translateY(${offset}px)`;
}

/** Puts a sheet let go of short of closing back in place. */
function springBack(sheet: HTMLElement, offset: number) {
  void playMotion(
    sheet,
    [{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }],
    { duration: 300, easing: REV_EASE_OUT }
  );
  sheet.style.transform = '';
}

const rise = keyframes({
  from: { opacity: 0, transform: 'translateY(10px)' },
  to: { opacity: 1, transform: 'none' },
});

// The reply an alert was about glows for a moment once it's in view.
const glow = keyframes({
  '0%, 40%': { backgroundColor: 'rgba(124, 196, 255, 0.22)' },
  '100%': { backgroundColor: 'rgba(124, 196, 255, 0)' },
});

const fly = keyframes({
  '0%': { opacity: 0, transform: 'translate(-50%, 0) scale(0.6)' },
  '15%': { opacity: 1, transform: 'translate(-50%, -14px) scale(1.25)' },
  '100%': {
    opacity: 0,
    transform: 'translate(calc(-50% + var(--drift)), -190px) scale(1.7)',
  },
});

const Sheet = styled('section')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 8,
  height: 'min(72%, 620px)',
  display: 'flex',
  flexDirection: 'column',
  color: '#fff',
  backgroundColor: '#161619',
  borderRadius: '22px 22px 0 0',
  boxShadow: '0 -14px 40px rgba(0, 0, 0, 0.55)',
  paddingBottom: 'env(safe-area-inset-bottom)',
  // A touch anywhere on it can drag it down; only the list scrolls.
  touchAction: 'none',
});

const Grip = styled('div')({
  flexShrink: 0,
  cursor: 'grab',
  padding: '8px 12px 0',
});

const Handle = styled('div')({
  width: 40,
  height: 4.5,
  margin: '0 auto 6px',
  borderRadius: 3,
  backgroundColor: 'rgba(255, 255, 255, 0.28)',
});

const Header = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  paddingBottom: 8,
  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
  '& .MuiIconButton-root': { color: 'rgba(255, 255, 255, 0.85)' },
});

const TabButton = styled(ButtonBase)({
  gap: 6,
  padding: '7px 14px',
  borderRadius: 999,
  fontSize: 14.5,
  fontWeight: 700,
  color: 'rgba(255, 255, 255, 0.62)',
  transition:
    'background-color 0.2s ease, color 0.2s ease, transform 0.12s ease',
  '&:active': { transform: 'scale(0.95)' },
  '&[aria-selected="true"]': {
    color: '#fff',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  '& .count': { fontWeight: 600, opacity: 0.75 },
});

const Scroll = styled('div')({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  touchAction: 'pan-y',
  padding: '6px 0 10px',
});

const Row = styled('div')({
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '9px 14px',
  animation: `${rise} 0.24s cubic-bezier(0.22, 1, 0.36, 1) both`,
  '&[data-pending="true"]': { opacity: 0.6 },
  // An answer to a reply sits under it, with a line back to it.
  '&[data-depth="1"]': {
    position: 'relative',
    padding: '6px 14px 6px 58px',
    '&::before': {
      content: '""',
      position: 'absolute',
      left: 30,
      top: 0,
      bottom: 0,
      width: 2,
      borderRadius: 1,
      backgroundColor: 'rgba(255, 255, 255, 0.12)',
    },
  },
  // The reply being answered stands out while you write.
  '&[data-target="true"]': {
    backgroundColor: 'rgba(124, 196, 255, 0.1)',
    boxShadow: 'inset 3px 0 0 #7cc4ff',
  },
  '&[data-shown="true"]': {
    animation: `${rise} 0.24s cubic-bezier(0.22, 1, 0.36, 1) both, ${glow} 2.4s ease-out 0.3s both`,
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

/** "Replying to @name" over an answer to a reply. */
const ReplyingToLine = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 3,
  marginTop: 1,
  fontSize: 12.5,
  color: 'rgba(255, 255, 255, 0.55)',
  '& > svg': { fontSize: 15, transform: 'scaleX(-1)' },
  '& [data-torq-mention]': { color: '#7cc4ff' },
  '& [data-torq-mention]:hover': { color: '#a9d8ff' },
});

/** "Replying to" and the person answered, with their picture, as posts do. */
export function ReplyingTo({
  name,
  onOpenProfile,
}: {
  name: string;
  onOpenProfile: (name: string) => void;
}) {
  return (
    <ReplyingToLine>
      <ReplyRoundedIcon aria-hidden />
      Replying to{' '}
      <InlineMention
        name={name}
        onClick={(event) => {
          event.stopPropagation();
          onOpenProfile(name);
        }}
      />
    </ReplyingToLine>
  );
}

const ReplyButton = styled(ButtonBase)({
  marginLeft: 2,
  padding: '1px 6px',
  borderRadius: 6,
  fontSize: 12.5,
  fontWeight: 700,
  color: 'rgba(255, 255, 255, 0.7)',
  '&:hover': { color: '#fff', backgroundColor: 'rgba(255, 255, 255, 0.08)' },
});

const Aiming = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  margin: '6px 12px 0',
  padding: '3px 4px 3px 12px',
  borderRadius: 999,
  fontSize: 13,
  color: 'rgba(255, 255, 255, 0.75)',
  backgroundColor: 'rgba(124, 196, 255, 0.12)',
  '& b': { color: '#fff' },
  '& .MuiIconButton-root': { padding: 3, color: 'rgba(255, 255, 255, 0.7)' },
});

const Body = styled('div')({ flex: 1, minWidth: 0 });

const Meta = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 13,
  color: 'rgba(255, 255, 255, 0.6)',
});

const NameButton = styled(ButtonBase)({
  fontSize: 14,
  fontWeight: 750,
  color: '#fff',
  '&:hover': { textDecoration: 'underline' },
});

const AuthorChip = styled('span')({
  padding: '1px 7px',
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 750,
  letterSpacing: 0.2,
  color: '#0b0b0c',
  backgroundColor: '#3ddc84',
});

const Text = styled('p')({
  margin: '2px 0 0',
  fontSize: 15,
  lineHeight: 1.4,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  '& button': {
    font: 'inherit',
    fontWeight: 650,
    color: '#7cc4ff',
    padding: 0,
    border: 0,
    background: 'none',
    cursor: 'pointer',
    overflowWrap: 'anywhere',
  },
  // The post chips, in colours that read on the dark replies whatever
  // theme Hub has.
  '& [data-torq-mention]': { color: '#7cc4ff' },
  '& [data-torq-mention]:hover': { color: '#a9d8ff' },
  '& [data-torq-inline-app]': {
    color: '#7cc4ff',
    backgroundColor: 'rgba(124, 196, 255, 0.14)',
  },
  '& [data-torq-inline-app]:hover, & [data-torq-inline-app]:focus-visible': {
    backgroundColor: 'rgba(124, 196, 255, 0.24)',
  },
});

const Empty = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  height: '100%',
  minHeight: 140,
  padding: '0 32px',
  textAlign: 'center',
  color: 'rgba(255, 255, 255, 0.7)',
  animation: `${rise} 0.3s ease-out both`,
  '& svg': { fontSize: 38, opacity: 0.55, marginBottom: 4 },
  '& strong': { color: '#fff', fontSize: 16 },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

// Some replies are showing (such as one just sent), but the rest didn't load.
const LoadFailed = styled('div')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  margin: '0 14px 6px',
  padding: '6px 8px 6px 14px',
  borderRadius: 12,
  fontSize: 13.5,
  color: 'rgba(255, 255, 255, 0.75)',
  backgroundColor: 'rgba(255, 255, 255, 0.07)',
  '& .MuiButtonBase-root': {
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 13.5,
    fontWeight: 700,
    color: '#fff',
  },
});

const Reactions = styled('div')({
  position: 'relative',
  flexShrink: 0,
  display: 'flex',
  justifyContent: 'space-around',
  padding: '6px 10px 2px',
  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
});

const ReactionButton = styled(ButtonBase)({
  width: 44,
  height: 44,
  borderRadius: '50%',
  fontSize: 27,
  transition: 'transform 0.16s cubic-bezier(0.34, 1.56, 0.64, 1)',
  '&:hover': { transform: 'translateY(-3px) scale(1.12)' },
  '&:active': { transform: 'scale(0.86)' },
});

const Flying = styled('span')({
  position: 'absolute',
  bottom: 10,
  fontSize: 30,
  pointerEvents: 'none',
  animation: `${fly} 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: 0 },
});

const Composer = styled('form')({
  flexShrink: 0,
  display: 'flex',
  alignItems: 'flex-end',
  gap: 8,
  padding: '8px 12px 10px',
});

const Field = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'flex-end',
  gap: 6,
  padding: '4px 6px 4px 14px',
  borderRadius: 22,
  border: '1.5px solid rgba(255, 255, 255, 0.22)',
  transition: 'border-color 0.2s ease, background-color 0.2s ease',
  '&:focus-within': {
    borderColor: 'rgba(255, 255, 255, 0.55)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  '& .MuiInputBase-root': { flex: 1, color: '#fff', fontSize: 15.5 },
  '& textarea': { padding: '6px 0', lineHeight: 1.35 },
  '& textarea::placeholder': { color: 'rgba(255, 255, 255, 0.55)', opacity: 1 },
});

const Remaining = styled('span')({
  alignSelf: 'center',
  fontSize: 12,
  fontVariantNumeric: 'tabular-nums',
  color: 'rgba(255, 255, 255, 0.6)',
  '&[data-low="true"]': { color: '#ff8a80' },
});

const Send = styled(IconButton)({
  flexShrink: 0,
  width: 34,
  height: 34,
  color: '#0b0b0c',
  backgroundColor: '#fff',
  transition:
    'transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease',
  '&:hover': { backgroundColor: '#e8e8e8' },
  '&:active': { transform: 'scale(0.88)' },
  '&.Mui-disabled': {
    color: '#0b0b0c',
    backgroundColor: '#fff',
    opacity: 0,
    transform: 'scale(0.6)',
  },
});

const Note = styled('p')({
  margin: 0,
  padding: '0 16px 10px',
  fontSize: 12,
  color: 'rgba(255, 255, 255, 0.45)',
  textAlign: 'center',
});

interface ReplyTextProps {
  text: string;
  onMention: (name: string) => void;
  /** Opens a #tag's page; without it tags are plain words. */
  onTag?: (tag: string) => void;
  /** Opens a qortal:// link; without it the link opens in a new tab. */
  onLink?: (url: string) => void;
}

// qortal:// links: an @ pick of a Q-App, website or widget goes in as one.
const QORTAL_LINK = /qortal:\/\/[^\s<>"']+/gi;

/**
 * A reply's words, written as posts show them: @name with the person's
 * picture, a Q-App, website or widget with its icon and title, #tags.
 */
export function ReplyText({ text, onMention, onTag, onLink }: ReplyTextProps) {
  const open = (url: string) =>
    onLink ? onLink(url) : void openContentLink(url);
  const words = (part: string, key: string) =>
    splitRevText(part).map((segment, index) =>
      segment.kind === 'mention' ? (
        <InlineMention
          key={`${key}-${index}`}
          name={segment.name}
          onClick={(event) => {
            event.stopPropagation();
            onMention(segment.name);
          }}
        />
      ) : segment.kind === 'tag' && onTag ? (
        <button
          key={`${key}-${index}`}
          type="button"
          onClick={() => onTag(segment.tag)}
        >
          {segment.value}
        </button>
      ) : (
        <Fragment key={`${key}-${index}`}>{segment.value}</Fragment>
      )
    );
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(QORTAL_LINK)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(...words(text.slice(last, start), `w${last}`));
    const app = inlineAppLink(match[0]);
    if (app) {
      nodes.push(
        <InlineAppChip
          key={`a${start}`}
          url={app.url}
          name={app.name}
          service={app.service}
          identifier={app.identifier}
          onOpen={(event) => {
            event.preventDefault();
            event.stopPropagation();
            open(app.url);
          }}
        />
      );
      if (app.trail) nodes.push(app.trail);
    } else {
      nodes.push(
        <button key={`l${start}`} type="button" onClick={() => open(match[0])}>
          {match[0]}
        </button>
      );
    }
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(...words(text.slice(last), `w${last}`));
  return <Text>{nodes}</Text>;
}

const NO_SUPERLIKERS: SuperLiker[] = [];

export interface RevRepliesSheetProps {
  /** The Rev's poster. */
  revName: string;
  me?: string | null;
  tab: RevSheetTab;
  onTabChange: (tab: RevSheetTab) => void;
  replies: RevReplyItem[] | null;
  replyCount: number | null;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** Sends a reply to the Rev, or to one of its replies (`replyTo`). */
  onSend: (text: string, replyTo?: RevReplyTarget) => Promise<void>;
  /**
   * A quick reaction. When given, it waits to be approved with your likes
   * instead of asking Hub straight away.
   */
  onReact?: (emoji: string) => void;
  /** Takes back a quick reaction still waiting for approval. */
  onCancelWaiting?: (reply: RevReplyItem) => void;
  onDelete: (reply: RevReply) => Promise<void>;
  likers: Liker[];
  likeCount: number;
  /** The Rev's own like emoji; the heart when missing. */
  likeEmoji?: string;
  /** Who sent QORT with a SuperLike, above the likes. */
  superLikers?: SuperLiker[];
  /** Put the cursor in the reply box once open. */
  focusComposer?: boolean;
  /** A reply to scroll to and light up once loaded (from an alert). */
  showReply?: string;
  /** Set by the viewer to slide the sheet away; onClosed follows. */
  closing: boolean;
  onRequestClose: () => void;
  onClosed: () => void;
  onOpenProfile: (name: string) => void;
  /** Opens a #tag's page. */
  onOpenTag?: (tag: string) => void;
  /** Opens a qortal:// link in a reply. */
  onOpenLink?: (url: string) => void;
}

/**
 * The sheet that rises over a Rev: its replies with a box to add one, and
 * who liked it. Dragging it down (with a mouse, by the top), or tapping the
 * Rev above, puts it away.
 */
export function RevRepliesSheet({
  revName,
  me,
  tab,
  onTabChange,
  replies,
  replyCount,
  loading,
  failed,
  onRetry,
  onSend,
  onReact,
  onCancelWaiting,
  onDelete,
  likers,
  likeCount,
  likeEmoji,
  superLikers = NO_SUPERLIKERS,
  focusComposer = false,
  showReply,
  closing,
  onRequestClose,
  onClosed,
  onOpenProfile,
  onOpenTag,
  onOpenLink,
}: RevRepliesSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState('');
  // The reply being answered; none answers the Rev.
  const [replyingTo, setReplyingTo] = useState<RevReplyItem | null>(null);
  const suggestions = useTextFieldSuggestions({
    onChange: setText,
    maxLength: REV_REPLY_MAX_CHARS,
  });
  const inputRef = suggestions.fieldRef;
  const [flying, setFlying] = useState<
    { id: number; emoji: string; left: number; drift: number }[]
  >([]);
  const [confirming, setConfirming] = useState<RevReply | null>(null);
  // Android Back in GO answers the delete question with Cancel, leaving the
  // replies open; the Rev under them keeps the whole screen.
  useQortalFullScreen(Boolean(confirming), () => setConfirming(null));
  const flyCount = useRef(0);
  const leaving = useRef(false);
  const dragRef = useRef<{
    id: number;
    y: number;
    offset: number;
    samples: DragSample[];
  } | null>(null);
  const touchRef = useRef<TouchDrag | null>(null);
  const own = Boolean(me && me === revName);

  /**
   * Slides down and out. From a drag (`speed` in px/ms) it carries on at
   * the finger's speed instead of starting slowly again.
   */
  const slideAway = (from = 0, speed?: number) => {
    if (leaving.current) return;
    leaving.current = true;
    // The keyboard goes down with the sheet.
    inputRef.current?.blur();
    const sheet = sheetRef.current;
    const timing =
      speed === undefined
        ? { duration: 240, easing: REV_EASE_IN }
        : releaseTiming((sheet?.offsetHeight ?? 0) * 1.05 - from, speed);
    void playMotion(
      sheet,
      [
        { transform: `translateY(${from}px)` },
        { transform: 'translateY(105%)' },
      ],
      { ...timing, commit: true }
    ).then(onClosed);
  };

  // Rises with a soft spring when it opens.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!canAnimate(sheet)) return;
    void playMotion(
      sheet,
      [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
      { duration: 420, easing: REV_EASE_OUT }
    );
  }, []);

  useEffect(() => {
    if (closing) slideAway();
    // slideAway only reads refs and the latest onClosed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  useEffect(() => {
    if (!focusComposer || tab !== 'replies') return;
    const frame = requestAnimationFrame(() =>
      inputRef.current?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(frame);
  }, [focusComposer, inputRef, tab]);

  // A conversation: the first reply on top, answers under what they answer.
  const lines = replies ? threadRevReplies(replies) : null;

  // Each tab opens at its top, where a downward drag puts the sheet away.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [tab]);

  // What you send shows where it lands: at the foot, or under the reply it
  // answers.
  const sentNewest =
    lines?.reduce<RevReplyItem | null>(
      (newest, { reply }) =>
        reply.pending && (!newest || reply.createdAt >= newest.createdAt)
          ? reply
          : newest,
      null
    )?.identifier ?? null;
  useLayoutEffect(() => {
    if (!sentNewest) return;
    const rows = scrollRef.current?.querySelectorAll('[data-reply-id]') ?? [];
    Array.from(rows)
      .find((row) => row.getAttribute('data-reply-id') === sentNewest)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [sentNewest]);

  // An alert's reply comes into view once, when it has loaded.
  const shownReply = useRef<string | null>(null);
  const showReady = Boolean(
    showReply && lines?.some(({ reply }) => reply.identifier === showReply)
  );
  useLayoutEffect(() => {
    if (!showReply || !showReady || shownReply.current === showReply) return;
    shownReply.current = showReply;
    const rows = scrollRef.current?.querySelectorAll('[data-reply-id]') ?? [];
    Array.from(rows)
      .find((row) => row.getAttribute('data-reply-id') === showReply)
      ?.scrollIntoView?.({ block: 'center' });
  }, [showReply, showReady]);

  // The reply being answered went away (deleted): answer the Rev instead.
  const target =
    replyingTo &&
    replies?.some((reply) => reply.identifier === replyingTo.identifier)
      ? replyingTo
      : null;

  const send = async (value: string, to: RevReplyItem | null) => {
    const clean = value.trim();
    if (!clean) return;
    try {
      await onSend(
        clean,
        to ? { name: to.name, identifier: to.identifier } : undefined
      );
    } catch (error) {
      // Put the words back so nothing typed is lost.
      setText((current) => (current ? current : value));
      setReplyingTo((current) => current ?? to);
      showFailure(
        error,
        "Your reply couldn't be sent. Try again.",
        'Rev reply'
      );
    }
  };

  const submit = () => {
    const value = text;
    if (!value.trim()) return;
    setText('');
    setReplyingTo(null);
    void send(value, target);
  };

  const answer = (reply: RevReplyItem) => {
    setReplyingTo(reply);
    inputRef.current?.focus({ preventScroll: true });
  };

  const react = (emoji: string, button: HTMLElement) => {
    const id = ++flyCount.current;
    const box = button.getBoundingClientRect();
    const parent = button.parentElement?.getBoundingClientRect();
    const left = parent ? box.left - parent.left + box.width / 2 : 0;
    const drift = Math.round((Math.random() - 0.5) * 60);
    setFlying((items) => [...items, { id, emoji, left, drift }]);
    if (onReact) onReact(emoji);
    else void send(emoji, null);
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onRequestClose();
    }
  };

  const onComposerKeyDown = (event: ReactKeyboardEvent) => {
    // An open @ or # list takes its keys first.
    suggestions.onKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && target) {
      // Back to answering the Rev, with the sheet left open.
      event.stopPropagation();
      setReplyingTo(null);
      return;
    }
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  };

  /** Lets go of a drag `offset` px down: far or fast enough, it slides away. */
  const letGo = (offset: number, samples: DragSample[]) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const speed = releaseSpeed(samples, performance.now());
    if (offset > 0 && shouldDismissSheet(offset, speed)) {
      slideAway(offset, speed);
      return;
    }
    springBack(sheet, offset);
  };
  const letGoRef = useRef(letGo);
  letGoRef.current = letGo;

  // On a phone the whole sheet drags down to put it away. The list scrolls
  // first: a downward drag moves the sheet only once the list is at its top,
  // even partway through the same drag. Touch events, as only a touchmove
  // can stop the list scrolling.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    // The rest of a touch goes to the element it began on, even once that
    // leaves the page (the spinner swapped for the list, a sent reply's row
    // replaced) and nothing reaches the sheet. So a drag listens there.
    let held: GlobalEventHandlers | null = null;

    const find = (touches: TouchList, id: number) => {
      for (let index = 0; index < touches.length; index++) {
        if (touches[index].identifier === id) return touches[index];
      }
      return null;
    };

    /** Ends the drag under way, if any, and stops listening for it. */
    const release = () => {
      const drag = touchRef.current;
      touchRef.current = null;
      held?.removeEventListener('touchmove', onTouchMove);
      held?.removeEventListener('touchend', onTouchEnd);
      held?.removeEventListener('touchcancel', onTouchCancel);
      held = null;
      return drag;
    };

    const drop = () => {
      const drag = release();
      if (drag?.mode === 'sheet') springBack(sheet, drag.offset);
    };

    const onTouchStart = (event: TouchEvent) => {
      // The grip's pointer drag gives way to this one.
      dragRef.current = null;
      // A second finger puts the sheet back.
      drop();
      if (event.touches.length !== 1 || leaving.current) return;
      // A page element, or the SVG of an icon.
      const target =
        event.target instanceof HTMLElement ||
        event.target instanceof SVGElement
          ? event.target
          : null;
      // In the reply box a drag selects words instead.
      if (!target || target.closest('input, textarea')) return;
      const point = event.touches[0];
      const list = scrollRef.current;
      touchRef.current = {
        id: point.identifier,
        x: point.clientX,
        y: point.clientY,
        base: point.clientY,
        lastY: point.clientY,
        list: list?.contains(target) ? list : null,
        mode: 'undecided',
        handoff: false,
        offset: 0,
        samples: [],
      };
      held = target;
      held.addEventListener('touchmove', onTouchMove, { passive: false });
      held.addEventListener('touchend', onTouchEnd);
      held.addEventListener('touchcancel', onTouchCancel);
    };

    const onTouchMove = (event: TouchEvent) => {
      const drag = touchRef.current;
      const point = drag && find(event.touches, drag.id);
      if (!drag || !point) return;
      if (leaving.current) {
        release();
        return;
      }
      const { clientX, clientY } = point;
      const downward = clientY > drag.lastY;
      drag.lastY = clientY;
      if (drag.mode === 'undecided') {
        const dx = clientX - drag.x;
        const dy = clientY - drag.y;
        if (Math.abs(dx) < AXIS_SLOP_PX && Math.abs(dy) < AXIS_SLOP_PX) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          // A sideways swipe is left to whatever is under it.
          release();
          return;
        }
        // Up, or down while it isn't at its top, the list scrolls.
        drag.mode =
          drag.list && (dy < 0 || drag.list.scrollTop > 0) ? 'list' : 'sheet';
      } else if (drag.mode === 'list') {
        if (!downward || !drag.list || drag.list.scrollTop > 0) return;
        // The list has reached its top: the sheet carries on from here.
        drag.mode = 'sheet';
        drag.handoff = true;
        drag.base = clientY;
      }
      if (drag.mode !== 'sheet') return;
      const pulled = clientY - drag.base;
      if (drag.handoff && drag.list) {
        // Pushed back above where it took over: the list scrolls again.
        if (pulled < 0) {
          drag.mode = 'list';
          drag.handoff = false;
          drag.samples = [];
          sheet.style.transform = '';
          return;
        }
        // The list's own scroll is still under way: it stays at its top
        // while the sheet moves.
        drag.list.scrollTop = 0;
      }
      if (event.cancelable) event.preventDefault();
      drag.offset = sheetOffset(pulled);
      drag.samples = [
        ...drag.samples.slice(-10),
        { y: clientY, at: performance.now() },
      ];
      followFinger(sheet, drag.offset);
    };

    const onTouchEnd = (event: TouchEvent) => {
      const drag = touchRef.current;
      if (!drag || !find(event.changedTouches, drag.id)) return;
      release();
      if (drag.mode === 'sheet') letGoRef.current(drag.offset, drag.samples);
    };

    const onTouchCancel = (event: TouchEvent) => {
      const drag = touchRef.current;
      if (drag && find(event.changedTouches, drag.id)) drop();
    };

    // Chrome lets a touchmove stop the list scrolling only when the touch
    // began over a listener that may do so, so the sheet keeps one. The
    // drag itself follows the touched element's events (see `held`).
    const holdScroll = () => undefined;

    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', holdScroll, { passive: false });
    return () => {
      release();
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', holdScroll);
    };
  }, []);

  // With a mouse, dragging the top of the sheet down puts it away. A touch
  // is followed by its touch events above, which take over from this.
  const onGripDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as Element).closest('button')) return;
    if (touchRef.current || leaving.current) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      id: event.pointerId,
      y: event.clientY,
      offset: 0,
      samples: [{ y: event.clientY, at: performance.now() }],
    };
  };

  const onGripMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || drag.id !== event.pointerId || !sheet) return;
    drag.offset = sheetOffset(event.clientY - drag.y);
    drag.samples = [
      ...drag.samples.slice(-10),
      { y: event.clientY, at: performance.now() },
    ];
    followFinger(sheet, drag.offset);
  };

  const onGripUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.id !== event.pointerId) return;
    letGo(drag.offset, drag.samples);
  };

  const remaining = REV_REPLY_MAX_CHARS - Array.from(text).length;
  const repliesLabel = replies ? replies.length : replyCount;

  return (
    <Sheet
      ref={sheetRef}
      role="dialog"
      aria-label={tab === 'likes' ? 'Likes' : 'Replies'}
      data-testid="rev-replies-sheet"
      onKeyDown={onKeyDown}
    >
      <Grip
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
      >
        <Handle aria-hidden />
        <Header>
          <div
            role="tablist"
            aria-label="Rev activity"
            style={{ display: 'flex', gap: 4 }}
          >
            <TabButton
              role="tab"
              aria-selected={tab === 'replies'}
              onClick={() => onTabChange('replies')}
            >
              Replies
              {repliesLabel ? (
                <span className="count">{repliesLabel}</span>
              ) : null}
            </TabButton>
            <TabButton
              role="tab"
              aria-selected={tab === 'likes'}
              onClick={() => onTabChange('likes')}
            >
              Likes
              {likeCount ? <span className="count">{likeCount}</span> : null}
            </TabButton>
          </div>
          <span style={{ flex: 1 }} />
          <IconButton
            aria-label="Close replies"
            data-close-x="plain"
            onClick={onRequestClose}
          >
            <CloseIcon />
          </IconButton>
        </Header>
      </Grip>

      <Scroll ref={scrollRef} data-sheet-scroll role="tabpanel">
        {tab === 'likes' ? (
          likers.length || superLikers.length ? (
            <>
              <RevSuperLikers
                supporters={superLikers}
                onOpenProfile={onOpenProfile}
              />
              {likers.map((liker, index) => (
                <Row
                  key={liker.userName}
                  style={{ animationDelay: `${Math.min(index, 8) * 25}ms` }}
                >
                  <QortalAvatar
                    name={liker.userName}
                    alt=""
                    aria-hidden
                    sx={{ width: 34, height: 34, fontSize: 15 }}
                  >
                    {liker.userName[0]?.toUpperCase()}
                  </QortalAvatar>
                  <Body sx={{ alignSelf: 'center' }}>
                    <NameButton onClick={() => onOpenProfile(liker.userName)}>
                      {liker.userName}
                    </NameButton>
                  </Body>
                  {likeEmoji ? (
                    <span
                      aria-hidden
                      style={{
                        alignSelf: 'center',
                        fontSize: 20,
                        lineHeight: 1,
                      }}
                    >
                      {likeEmoji}
                    </span>
                  ) : (
                    <FavoriteIcon
                      sx={{
                        color: '#ff3b5c',
                        alignSelf: 'center',
                        fontSize: 20,
                      }}
                    />
                  )}
                </Row>
              ))}
            </>
          ) : (
            <Empty>
              {likeEmoji ? (
                <span aria-hidden style={{ fontSize: 34, lineHeight: 1 }}>
                  {likeEmoji}
                </span>
              ) : (
                <FavoriteIcon />
              )}
              <strong>No likes yet</strong>
              <span>
                {own
                  ? 'When people like this Rev, they show here.'
                  : 'Double-tap a Rev to like it.'}
              </span>
            </Empty>
          )
        ) : lines === null ? (
          failed ? (
            <Empty>
              <strong>Replies didn't load</strong>
              <ButtonBase
                onClick={onRetry}
                sx={{
                  mt: 1,
                  px: 2,
                  py: 0.75,
                  borderRadius: 999,
                  fontWeight: 700,
                  border: '1.5px solid rgba(255,255,255,0.4)',
                }}
              >
                Try again
              </ButtonBase>
            </Empty>
          ) : (
            <Empty aria-busy={loading}>
              <CircularProgress
                size={26}
                sx={{ color: '#fff' }}
                aria-label="Loading replies"
              />
            </Empty>
          )
        ) : (
          <>
            {failed && (
              <LoadFailed>
                Other replies didn't load
                <ButtonBase onClick={onRetry}>Try again</ButtonBase>
              </LoadFailed>
            )}
            {lines.length ? (
              lines.map(({ reply, depth, to }, index) => (
                <Row
                  key={reply.identifier}
                  data-reply-id={reply.identifier}
                  data-depth={depth}
                  data-pending={reply.pending ? 'true' : undefined}
                  data-target={
                    target?.identifier === reply.identifier ? 'true' : undefined
                  }
                  data-shown={
                    showReply === reply.identifier ? 'true' : undefined
                  }
                  style={{
                    animationDelay: `${Math.min(index, 8) * 25}ms`,
                  }}
                >
                  <QortalAvatar
                    name={reply.name}
                    alt=""
                    aria-hidden
                    sx={
                      depth
                        ? { width: 26, height: 26, fontSize: 12 }
                        : { width: 34, height: 34, fontSize: 15 }
                    }
                  >
                    {reply.name[0]?.toUpperCase()}
                  </QortalAvatar>
                  <Body>
                    <Meta>
                      <NameButton onClick={() => onOpenProfile(reply.name)}>
                        {reply.name}
                      </NameButton>
                      {reply.name === revName && (
                        <AuthorChip>Author</AuthorChip>
                      )}
                      <span title={replyDateTitle(reply.createdAt)}>
                        {reply.waiting
                          ? 'Waiting for approval'
                          : reply.pending
                            ? 'Sending…'
                            : reply.createdAt
                              ? formatNotificationTimestamp(reply.createdAt)
                              : ''}
                      </span>
                      {me && !reply.pending && !reply.waiting && (
                        <ReplyButton
                          aria-label={`Reply to ${reply.name}`}
                          onClick={() => answer(reply)}
                        >
                          Reply
                        </ReplyButton>
                      )}
                    </Meta>
                    {to && (
                      <ReplyingTo name={to} onOpenProfile={onOpenProfile} />
                    )}
                    <ReplyText
                      text={reply.text}
                      onMention={onOpenProfile}
                      onTag={onOpenTag}
                      onLink={onOpenLink}
                    />
                  </Body>
                  {reply.waiting && onCancelWaiting && (
                    <IconButton
                      aria-label="Take back reaction"
                      data-close-x="plain"
                      size="small"
                      onClick={() => onCancelWaiting(reply)}
                      sx={{ color: 'rgba(255, 255, 255, 0.5)' }}
                    >
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  )}
                  {me && reply.name === me && !reply.pending && (
                    <IconButton
                      aria-label="Delete reply"
                      size="small"
                      onClick={() => setConfirming(reply)}
                      sx={{
                        color: 'rgba(255, 255, 255, 0.5)',
                        '&:hover': { color: '#ff8a80' },
                      }}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  )}
                </Row>
              ))
            ) : (
              <Empty>
                <ChatBubbleOutlineIcon />
                <strong>No replies yet</strong>
                <span>
                  {own
                    ? 'When people reply to this Rev, their replies show here.'
                    : `Be the first to reply to ${revName}.`}
                </span>
              </Empty>
            )}
          </>
        )}
      </Scroll>

      {tab === 'replies' &&
        (me ? (
          <>
            {!own && (
              <Reactions role="group" aria-label="Quick reactions">
                {REV_QUICK_REACTIONS.map((emoji) => (
                  <ReactionButton
                    key={emoji}
                    aria-label={`React ${emoji}`}
                    onClick={(event) => react(emoji, event.currentTarget)}
                  >
                    {emoji}
                  </ReactionButton>
                ))}
                {flying.map((item) => (
                  <Flying
                    key={item.id}
                    aria-hidden
                    style={
                      {
                        left: item.left,
                        '--drift': `${item.drift}px`,
                      } as CSSProperties
                    }
                    onAnimationEnd={() =>
                      setFlying((items) =>
                        items.filter((entry) => entry.id !== item.id)
                      )
                    }
                  >
                    {item.emoji}
                  </Flying>
                ))}
              </Reactions>
            )}
            {target && (
              <Aiming data-testid="rev-reply-aiming">
                <ReplyRoundedIcon
                  aria-hidden
                  sx={{ fontSize: 17, transform: 'scaleX(-1)' }}
                />
                <span style={{ flex: 1, minWidth: 0 }}>
                  Replying to <b>{target.name}</b>
                </span>
                <IconButton
                  aria-label="Reply to the Rev instead"
                  data-close-x="plain"
                  size="small"
                  onClick={() => setReplyingTo(null)}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Aiming>
            )}
            <Composer
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <QortalAvatar
                name={me}
                alt=""
                aria-hidden
                sx={{ width: 32, height: 32, fontSize: 14, mb: '3px' }}
              >
                {me[0]?.toUpperCase()}
              </QortalAvatar>
              <Field>
                <InputBase
                  inputRef={inputRef}
                  multiline
                  maxRows={4}
                  value={text}
                  onChange={(event) => {
                    setText(
                      Array.from(event.target.value)
                        .slice(0, REV_REPLY_MAX_CHARS)
                        .join('')
                    );
                    suggestions.follow();
                  }}
                  onKeyDown={onComposerKeyDown}
                  placeholder={
                    target
                      ? `Reply to ${target.name}…`
                      : own
                        ? 'Reply…'
                        : `Reply to ${revName}…`
                  }
                  inputProps={{
                    ...suggestions.inputProps,
                    'aria-label': 'Reply',
                    enterKeyHint: 'send',
                  }}
                />
                {remaining <= 40 && (
                  <Remaining data-low={remaining <= 10 ? 'true' : undefined}>
                    {remaining}
                  </Remaining>
                )}
                <Send
                  type="submit"
                  aria-label="Send reply"
                  disabled={!text.trim()}
                >
                  <ArrowUpwardIcon fontSize="small" />
                </Send>
              </Field>
            </Composer>
            <Note>Replies are public on QDN.</Note>
            {/* Inside the sheet, so the list's taps stop where the sheet's do. */}
            {suggestions.menu}
          </>
        ) : (
          <Note sx={{ pt: 1.5 }}>Sign in with a Qortal name to reply.</Note>
        ))}

      <ConfirmDialog
        open={Boolean(confirming)}
        title="Delete this reply?"
        message="It will be removed from QDN for everyone."
        confirmText="Delete"
        onConfirm={() => {
          const reply = confirming;
          setConfirming(null);
          if (!reply) return;
          onDelete(reply).catch(() =>
            showError("The reply couldn't be deleted. Try again.")
          );
        }}
        onCancel={() => setConfirming(null)}
      />
    </Sheet>
  );
}
