import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ButtonBase,
  CircularProgress,
  IconButton,
  InputBase,
  Popper,
  useMediaQuery,
} from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import CloseIcon from '@mui/icons-material/Close';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { QortalAvatar } from '../QortalAvatar';
import { RevPoster } from './RevPoster';
import { ReplyText, ReplyingTo } from './RevReplies';
import { useRevRowReplies, type RevReplyItem } from '../../hooks/useRevReplies';
import { useTextFieldSuggestions } from '../../hooks/useTextFieldSuggestions';
import { compactCount } from '../../utils/compactCount';
import { formatNotificationTimestamp } from '../../utils/notifications';
import type { RevCounts } from '../../utils/revCounts';
import type { RevRow } from '../../utils/revQdn';
import { REV_REPLY_MAX_CHARS } from '../../utils/revReplies';
import {
  replyDateTitle,
  threadRevReplies,
  type RevReplyLine,
} from '../../utils/revReplyThreads';
import { showFailure } from '../../utils/showFailure';

/** The grid's narrow layout, as on a phone (as in RevOverview). */
const PHONE = '@media (max-width: 600px)';

const OPEN_MS = 140;
const CLOSE_MS = 160;

/** A reply that is only an emoji or two: a quick reaction. */
const REACTION =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️){1,12}$/u;

function isReaction(text: string): boolean {
  const clean = text.trim();
  return Boolean(clean) && !/^[\d#*]+$/.test(clean) && REACTION.test(clean);
}

function plural(count: number, one: string, many: string): string {
  return `${compactCount(count)} ${count === 1 ? one : many}`;
}

const dropIn = keyframes({
  from: { opacity: 0, transform: 'translateY(-4px)' },
  to: { opacity: 1, transform: 'none' },
});

// After the row's last Rev, as tall as one: its likes and replies, folded.
const Summary = styled('div')({
  height: 'calc(var(--rev-tile) * 16 / 9)',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 4,
  padding: 6,
  borderRadius: 10,
  backgroundColor: 'rgba(255, 255, 255, 0.06)',
  border: '1px solid rgba(255, 255, 255, 0.09)',
  '&[data-open="true"]': {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  [PHONE]: {
    gridColumn: '1 / -1',
    height: 'auto',
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 3,
    borderRadius: 12,
  },
});

const countLook = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 1,
  padding: '8px 4px',
  borderRadius: 10,
  font: 'inherit',
  fontSize: 12,
  lineHeight: 1.2,
  color: '#fff',
  '& svg': { fontSize: 20 },
  '& b': {
    fontSize: 15,
    fontWeight: 750,
    fontVariantNumeric: 'tabular-nums',
  },
  '& .label': { opacity: 0.7 },
  '&:hover, &:focus-visible, &[aria-expanded="true"]': {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  [PHONE]: {
    flexDirection: 'row',
    gap: 5,
    padding: '5px 10px',
    borderRadius: 999,
    fontSize: 13,
    '& svg': { fontSize: 16 },
    '& b': { fontSize: 13 },
  },
} as const;

// Likes: rest the mouse on it, or tap it, to see who reacted.
const Likes = styled(ButtonBase)({
  ...countLook,
  '& svg': { ...countLook['& svg'], color: '#ff3b5c' },
  '&.Mui-disabled': { color: '#fff' },
});

// The replies' count, which unfolds them under the row.
const Toggle = styled(ButtonBase)({
  ...countLook,
  '& .chev': { transition: 'transform 0.2s ease', opacity: 0.8 },
  '&[aria-expanded="true"] .chev': { transform: 'rotate(180deg)' },
  [PHONE]: { ...countLook[PHONE], paddingRight: 6 },
  '@media (prefers-reduced-motion: reduce)': {
    '& .chev': { transition: 'none' },
  },
});

const stillMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The replies, unfolded under the row: a reading width, not the row's.
const Thread = styled('div')({
  gridColumn: '1 / -1',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  width: '100%',
  maxWidth: 640,
  borderRadius: 12,
  backgroundColor: 'rgba(255, 255, 255, 0.06)',
  border: '1px solid rgba(255, 255, 255, 0.09)',
  animation: `${dropIn} 0.16s ease-out`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const List = styled('div')({
  // Short enough that the reply box under it fits on screen too.
  maxHeight: 'min(400px, 48vh)',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  padding: '2px 0',
});

// One Rev's replies, hung off a thumbnail of the Rev.
const Group = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  columnGap: 10,
  padding: '8px 10px',
  '& + &': { borderTop: '1px solid rgba(255, 255, 255, 0.07)' },
  '&:hover .thumb, &:focus-within .thumb': {
    boxShadow: '0 0 0 2px #8ab4ff',
  },
});

const Thumb = styled(ButtonBase)({
  position: 'sticky',
  top: 0,
  alignSelf: 'start',
  width: 36,
  height: 64,
  overflow: 'hidden',
  borderRadius: 7,
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
});

const GroupHead = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 22,
  fontSize: 12.5,
  color: 'rgba(255, 255, 255, 0.6)',
  '& b': { color: '#fff', fontWeight: 700 },
  '& .reply': { marginLeft: 'auto' },
});

const Item = styled('div')({
  display: 'flex',
  gap: 8,
  padding: '5px 10px',
  '[data-grouped] &': { padding: '5px 0' },
  '&[data-pending="true"]': { opacity: 0.6 },
  // An answer to a reply sits under it.
  '&[data-depth="1"]': { marginLeft: 34 },
  // The reply being answered stands out while you write.
  '&[data-target="true"]': {
    borderRadius: 8,
    backgroundColor: 'rgba(124, 196, 255, 0.1)',
    boxShadow: 'inset 3px 0 0 #7cc4ff',
  },
});

const Aiming = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  margin: '4px 8px 0',
  padding: '2px 3px 2px 10px',
  borderRadius: 999,
  fontSize: 12.5,
  color: 'rgba(255, 255, 255, 0.75)',
  backgroundColor: 'rgba(124, 196, 255, 0.12)',
  '& b': { color: '#fff' },
  '& .MuiIconButton-root': { padding: 2, color: 'rgba(255, 255, 255, 0.7)' },
});

const Meta = styled('div')({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  columnGap: 6,
  fontSize: 12,
  lineHeight: '18px',
  color: 'rgba(255, 255, 255, 0.55)',
});

const Name = styled(ButtonBase)({
  maxWidth: '100%',
  font: 'inherit',
  fontSize: 12.5,
  fontWeight: 700,
  color: '#fff',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  display: 'block',
  '&:hover, &:focus-visible': { textDecoration: 'underline' },
});

const Small = styled(ButtonBase)({
  font: 'inherit',
  fontSize: 12,
  fontWeight: 650,
  color: 'rgba(255, 255, 255, 0.6)',
  '&:hover, &:focus-visible': { color: '#fff' },
});

const Said = styled('div')({
  fontSize: 13.5,
  lineHeight: 1.35,
  color: '#fff',
  overflowWrap: 'anywhere',
  '& p': { margin: 0 },
  '& button': {
    padding: 0,
    border: 0,
    font: 'inherit',
    color: '#8ab4ff',
    background: 'none',
    cursor: 'pointer',
  },
});

const Quiet = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 64,
  padding: '8px 12px',
  fontSize: 12.5,
  textAlign: 'center',
  color: 'rgba(255, 255, 255, 0.6)',
});

const Composer = styled('form')({
  flexShrink: 0,
  // Scrolled to, it keeps a little room under it.
  scrollMarginBottom: 16,
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  margin: '4px 8px 8px',
  padding: '2px 3px 2px 12px',
  borderRadius: 20,
  border: '1.5px solid rgba(255, 255, 255, 0.2)',
  '&:focus-within': {
    borderColor: 'rgba(255, 255, 255, 0.5)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  '& .MuiInputBase-root': { flex: 1, color: '#fff', fontSize: 13.5 },
  '& textarea': { padding: '5px 0', lineHeight: 1.3 },
  '& textarea::placeholder': { color: 'rgba(255, 255, 255, 0.55)', opacity: 1 },
});

const Send = styled(IconButton)({
  flexShrink: 0,
  width: 28,
  height: 28,
  color: '#0b0b0c',
  backgroundColor: '#fff',
  '&:hover': { backgroundColor: '#e8e8e8' },
  '&.Mui-disabled': {
    color: '#0b0b0c',
    backgroundColor: '#fff',
    opacity: 0.25,
  },
  '& svg': { fontSize: 17 },
});

const Card = styled('div')({
  width: 260,
  maxHeight: 320,
  overflowY: 'auto',
  padding: '8px 0',
  borderRadius: 12,
  color: '#fff',
  backgroundColor: 'rgba(24, 24, 28, 0.97)',
  border: '1px solid rgba(255, 255, 255, 0.12)',
  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
  '& h4': {
    margin: 0,
    padding: '2px 12px 6px',
    fontSize: 12.5,
    fontWeight: 700,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  '& .more': {
    padding: '4px 12px',
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.55)',
  },
});

const Reactor = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '4px 12px',
  '& .what': {
    marginLeft: 'auto',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    fontSize: 15,
  },
  '& .what svg': { fontSize: 15, color: '#ff3b5c' },
});

interface Reaction {
  name: string;
  liked: boolean;
  emojis: string[];
  at: number;
}

export interface RevRowPanelProps {
  /** The row's Revs, as the grid shows them. */
  revs: RevRow[];
  counts: Record<string, RevCounts>;
  countsLoaded: boolean;
  countsFailed: boolean;
  me?: string | null;
  /** Where the list of who reacted goes, so it stays in the viewer. */
  container: HTMLElement | null;
  /** How a Rev is named in the row: its age, or its time of day. */
  revLabel: (row: RevRow) => string;
  onPlay: (rev: number) => void;
  onOpenProfile: (name: string) => void;
  /** Marks the row's Rev that replies are being read or written on. */
  onLink?: (identifier: string | null) => void;
  /**
   * Reply on one of the row's Revs, picked from its tile's menu: unfolds the
   * replies with the box aimed at that Rev. A new object asks again.
   */
  replyRequest?: { identifier: string } | null;
  /** Opens a #tag's page, from a tag in a reply. */
  onOpenTag?: (tag: string) => void;
  /** Opens a qortal:// link in a reply. */
  onOpenLink?: (url: string) => void;
}

/**
 * A row's likes and replies. After its last Rev: the likes (who reacted, on
 * hover or a tap) and the replies' count, which unfolds the replies under the
 * row, each Rev's beside a picture of it, with a box to reply.
 */
export function RevRowPanel({
  revs,
  counts,
  countsLoaded,
  countsFailed,
  me,
  container,
  revLabel,
  onPlay,
  onOpenProfile,
  onLink,
  replyRequest,
  onOpenTag,
  onOpenLink,
}: RevRowPanelProps) {
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const threadId = useId();
  const owner = revs[0]?.name ?? '';
  const own = Boolean(me && me === owner);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLFormElement | null>(null);
  const [open, setOpen] = useState(false);
  // Replies load once wanted: unfolded, or to list who reacted.
  const [wanted, setWanted] = useState(false);
  const [text, setText] = useState('');
  const suggestions = useTextFieldSuggestions({
    onChange: setText,
    maxLength: REV_REPLY_MAX_CHARS,
  });
  const inputRef = suggestions.fieldRef;
  const [target, setTarget] = useState<string | null>(null);
  // The reply being answered; none answers the Rev.
  const [answering, setAnswering] = useState<RevReplyItem | null>(null);
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  // The box takes the keyboard once it is on screen.
  const [focusWanted, setFocusWanted] = useState(false);
  const [reactionsAt, setReactionsAt] = useState<HTMLElement | null>(null);
  const reactionsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (reactionsTimer.current) clearTimeout(reactionsTimer.current);
    },
    []
  );

  const { replies, loading, failed, reload, send } = useRevRowReplies(
    revs,
    wanted
  );

  const newest = useMemo(
    () =>
      revs.reduce<RevRow | undefined>(
        (best, row) =>
          !best || (row.created || 0) >= (best.created || 0) ? row : best,
        undefined
      ),
    [revs]
  );
  const aimed =
    revs.find((row) => row.identifier === target) ?? newest ?? revs[0];
  const several = revs.length > 1;

  // The Rev above to mark: one whose replies the mouse is on, or the one
  // being replied to.
  const linked = open
    ? (pointedAt ?? (writing && aimed ? aimed.identifier : null))
    : null;
  const onLinkRef = useRef(onLink);
  onLinkRef.current = onLink;
  useEffect(() => {
    onLinkRef.current?.(linked);
  }, [linked]);
  useEffect(() => () => onLinkRef.current?.(null), []);

  let likeTotal = 0;
  let replyTotal = 0;
  for (const row of revs) {
    likeTotal += counts[row.identifier]?.likes ?? 0;
    replyTotal += counts[row.identifier]?.replies ?? 0;
  }
  if (replies) replyTotal = replies.filter((reply) => !reply.pending).length;

  // The reply being answered went away (deleted): answer its Rev instead.
  const answered =
    answering &&
    replies?.some((reply) => reply.identifier === answering.identifier)
      ? answering
      : null;

  // Each Rev's replies as a conversation (first on top, answers under what
  // they answer), in the order the row shows the Revs.
  const groups = useMemo(() => {
    if (!replies) return null;
    const byRev = new Map<string, RevReplyItem[]>();
    for (const reply of replies) {
      const list = byRev.get(reply.revIdentifier);
      if (list) list.push(reply);
      else byRev.set(reply.revIdentifier, [reply]);
    }
    return revs.flatMap((row, index) => {
      const list = byRev.get(row.identifier);
      return list
        ? [{ row, index, replies: list, lines: threadRevReplies(list) }]
        : [];
    });
  }, [replies, revs]);

  // Likes and quick reactions, one line a person, newest first.
  const reactions = useMemo(() => {
    const byName = new Map<string, Reaction>();
    const entry = (name: string) => {
      let found = byName.get(name);
      if (!found) {
        found = { name, liked: false, emojis: [], at: 0 };
        byName.set(name, found);
      }
      return found;
    };
    for (const row of revs) {
      for (const liker of counts[row.identifier]?.likers ?? []) {
        const found = entry(liker.name);
        found.liked = true;
        found.at = Math.max(found.at, liker.at);
      }
    }
    for (const reply of replies ?? []) {
      if (reply.pending || !isReaction(reply.text)) continue;
      const found = entry(reply.name);
      const emoji = reply.text.trim();
      if (!found.emojis.includes(emoji)) found.emojis.push(emoji);
      found.at = Math.max(found.at, reply.createdAt);
    }
    return [...byName.values()].sort((a, b) => b.at - a.at);
  }, [revs, counts, replies]);

  const showReactions = (anchor: HTMLElement, delay: number) => {
    if (reactionsTimer.current) clearTimeout(reactionsTimer.current);
    reactionsTimer.current = setTimeout(() => setReactionsAt(anchor), delay);
    setWanted(true);
  };
  const hideReactions = () => {
    if (reactionsTimer.current) clearTimeout(reactionsTimer.current);
    reactionsTimer.current = setTimeout(() => setReactionsAt(null), CLOSE_MS);
  };
  const keepReactions = () => {
    if (reactionsTimer.current) clearTimeout(reactionsTimer.current);
  };
  const mouse = (event: ReactPointerEvent) =>
    canHover && event.pointerType === 'mouse';

  // Unfolded at the foot of the grid, the replies are scrolled up into view,
  // down to the reply box at their foot: once on unfolding, and again when
  // the replies come in and make the section taller.
  const loaded = replies !== null;
  useEffect(() => {
    if (!open) return;
    (composerRef.current ?? threadRef.current)?.scrollIntoView?.({
      block: 'nearest',
      behavior: stillMotion() ? 'auto' : 'smooth',
    });
  }, [open, loaded]);

  // Reply, from a tile's menu: unfold, aim at that Rev, and start writing.
  useEffect(() => {
    if (!replyRequest) return;
    setWanted(true);
    setOpen(true);
    setTarget(replyRequest.identifier);
    setAnswering(null);
    setFocusWanted(true);
  }, [replyRequest]);

  // After the unfolding above scrolled the thread in, so the box is in view.
  useEffect(() => {
    if (!focusWanted || !open) return;
    const input = inputRef.current;
    if (!input) return;
    setFocusWanted(false);
    input.focus({ preventScroll: true });
    (composerRef.current ?? input).scrollIntoView?.({ block: 'nearest' });
  }, [focusWanted, inputRef, open]);

  const submit = () => {
    const value = text.trim();
    if (!value || !aimed) return;
    const to = answered;
    setText('');
    setAnswering(null);
    send(
      { name: aimed.name, identifier: aimed.identifier },
      value,
      to ? { name: to.name, identifier: to.identifier } : undefined
    ).catch((error: unknown) => {
      // Put the words back so nothing typed is lost.
      setText((current) => (current ? current : value));
      setAnswering((current) => current ?? to);
      showFailure(
        error,
        "Your reply couldn't be sent. Try again.",
        'Rev reply'
      );
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    // An open @ or # list takes its keys first.
    suggestions.onKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && answered) {
      // Back to answering the Rev, with the grid left open.
      event.stopPropagation();
      setAnswering(null);
      return;
    }
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape' && text) {
      // Escape leaves the words alone instead of closing the grid.
      event.stopPropagation();
      inputRef.current?.blur();
    }
  };

  // Reply on a reply: the box (and the bar over it) come into view to write.
  const write = () =>
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      composerRef.current?.scrollIntoView?.({
        block: 'nearest',
        behavior: stillMotion() ? 'auto' : 'smooth',
      });
    });

  const replyTo = (reply: RevReplyItem) => {
    setTarget(reply.revIdentifier);
    setAnswering(reply);
    write();
  };

  const placeholder = !aimed
    ? 'Reply…'
    : answered
      ? `Reply to ${answered.name}…`
      : several
        ? own
          ? `Reply on your ${revLabel(aimed)} Rev…`
          : `Reply to ${owner}'s ${revLabel(aimed)} Rev…`
        : own
          ? 'Reply…'
          : `Reply to ${owner}…`;

  const likesLabel = plural(likeTotal, 'like', 'likes');
  const repliesLabel = plural(replyTotal, 'reply', 'replies');

  const replyItem = ({ reply, depth, to }: RevReplyLine<RevReplyItem>) => (
    <Item
      key={reply.identifier}
      data-depth={depth}
      data-pending={reply.pending ? 'true' : undefined}
      data-target={
        answered?.identifier === reply.identifier ? 'true' : undefined
      }
      data-testid="rev-row-reply"
    >
      <QortalAvatar
        name={reply.name}
        alt=""
        aria-hidden
        revRing={false}
        sx={
          depth
            ? { width: 22, height: 22, fontSize: 11, mt: '2px' }
            : { width: 26, height: 26, fontSize: 12, mt: '2px' }
        }
      >
        {reply.name[0]?.toUpperCase()}
      </QortalAvatar>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Meta>
          <Name onClick={() => onOpenProfile(reply.name)}>{reply.name}</Name>
          <span title={replyDateTitle(reply.createdAt)}>
            {reply.pending
              ? 'Sending…'
              : formatNotificationTimestamp(reply.createdAt)}
          </span>
          {me && !reply.pending && (
            <Small
              aria-label={`Reply to ${reply.name}`}
              onClick={() => replyTo(reply)}
            >
              Reply
            </Small>
          )}
        </Meta>
        {to && <ReplyingTo name={to} onOpenProfile={onOpenProfile} />}
        <Said>
          <ReplyText
            text={reply.text}
            onMention={onOpenProfile}
            onTag={onOpenTag}
            onLink={onOpenLink}
          />
        </Said>
      </div>
    </Item>
  );

  return (
    <>
      <Summary
        role="group"
        aria-label={`Likes and replies on ${owner}'s Revs`}
        data-open={open ? 'true' : undefined}
        data-testid="rev-row-panel"
      >
        {!countsFailed && (
          <Likes
            aria-label={
              countsLoaded ? `${likesLabel}. Who reacted` : 'Counting likes'
            }
            aria-expanded={reactionsAt ? 'true' : 'false'}
            aria-haspopup="dialog"
            disabled={!countsLoaded}
            onPointerEnter={(event) => {
              if (mouse(event)) showReactions(event.currentTarget, OPEN_MS);
            }}
            onPointerLeave={(event) => {
              if (mouse(event)) hideReactions();
            }}
            onClick={(event) => {
              // Read now: React has let go of the event by the update.
              const button = event.currentTarget;
              keepReactions();
              setWanted(true);
              setReactionsAt((current) => (current ? null : button));
            }}
          >
            <FavoriteIcon />
            <b>{countsLoaded ? compactCount(likeTotal) : '–'}</b>
            <span className="label">{likeTotal === 1 ? 'like' : 'likes'}</span>
          </Likes>
        )}
        <Toggle
          aria-label={repliesLabel}
          aria-expanded={open ? 'true' : 'false'}
          aria-controls={open ? threadId : undefined}
          title={open ? 'Hide the replies' : 'Show the replies'}
          onPointerEnter={(event) => {
            // The mouse on its way to a tap: start fetching them.
            if (mouse(event)) setWanted(true);
          }}
          onClick={() => {
            setWanted(true);
            setOpen((value) => !value);
          }}
        >
          <ChatBubbleOutlineIcon />
          <b>{replies || countsLoaded ? compactCount(replyTotal) : '–'}</b>
          <span className="label">
            {replyTotal === 1 ? 'reply' : 'replies'}
          </span>
          <ExpandMoreIcon className="chev" />
        </Toggle>

        <Popper
          open={Boolean(reactionsAt)}
          anchorEl={reactionsAt}
          container={container}
          placement="bottom-start"
          modifiers={[
            { name: 'offset', options: { offset: [0, 6] } },
            { name: 'preventOverflow', options: { padding: 12 } },
            { name: 'flip', options: { fallbackPlacements: ['top-start'] } },
          ]}
          style={{ zIndex: 30 }}
        >
          <Card
            role="dialog"
            aria-label={`Who reacted to ${owner}'s Revs`}
            data-testid="rev-row-reactions"
            onPointerEnter={(event) => {
              if (mouse(event)) keepReactions();
            }}
            onPointerLeave={(event) => {
              if (mouse(event)) hideReactions();
            }}
          >
            <h4>
              {reactions.length
                ? `${reactions.length} ${reactions.length === 1 ? 'person' : 'people'} reacted`
                : loading
                  ? 'Who reacted'
                  : 'No likes or reactions yet'}
            </h4>
            {reactions.map((reaction) => (
              <Reactor key={reaction.name}>
                <QortalAvatar
                  name={reaction.name}
                  alt=""
                  aria-hidden
                  revRing={false}
                  sx={{ width: 26, height: 26, fontSize: 12 }}
                >
                  {reaction.name[0]?.toUpperCase()}
                </QortalAvatar>
                <Name
                  onClick={() => {
                    setReactionsAt(null);
                    onOpenProfile(reaction.name);
                  }}
                >
                  {reaction.name}
                </Name>
                <span
                  className="what"
                  aria-label={[
                    reaction.liked ? 'liked' : '',
                    ...reaction.emojis,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {reaction.liked && <FavoriteIcon />}
                  {reaction.emojis.join(' ')}
                </span>
              </Reactor>
            ))}
            {loading && !replies && (
              <div className="more">Looking for reactions…</div>
            )}
          </Card>
        </Popper>
      </Summary>

      {open && (
        <Thread
          ref={threadRef}
          id={threadId}
          role="region"
          aria-label={`Replies on ${owner}'s Revs`}
          data-testid="rev-row-thread"
        >
          <List>
            {groups && groups.length > 0 ? (
              several ? (
                groups.map((group) => {
                  const label = revLabel(group.row);
                  const shown = group.replies.filter((r) => !r.pending).length;
                  return (
                    <Group
                      key={group.row.identifier}
                      data-grouped
                      data-testid="rev-row-group"
                      onPointerEnter={() => setPointedAt(group.row.identifier)}
                      onPointerLeave={() => setPointedAt(null)}
                    >
                      <Thumb
                        className="thumb"
                        title="Play this Rev"
                        aria-label={`Play the ${label} Rev`}
                        onClick={() => onPlay(group.index)}
                      >
                        <RevPoster row={group.row} />
                      </Thumb>
                      <div>
                        <GroupHead>
                          <span>
                            On the <b>{label}</b> Rev ·{' '}
                            {plural(shown, 'reply', 'replies')}
                          </span>
                          {me && (
                            <Small
                              className="reply"
                              aria-label={`Reply on the ${label} Rev`}
                              onClick={() => {
                                setTarget(group.row.identifier);
                                setAnswering(null);
                                write();
                              }}
                            >
                              Reply
                            </Small>
                          )}
                        </GroupHead>
                        {group.lines.map(replyItem)}
                      </div>
                    </Group>
                  );
                })
              ) : (
                groups.flatMap((group) => group.lines.map(replyItem))
              )
            ) : failed ? (
              <Quiet>
                Replies didn't load.
                <Small onClick={() => void reload()}>Try again</Small>
              </Quiet>
            ) : replies ? (
              <Quiet>
                {own
                  ? 'No replies yet.'
                  : `No replies yet. Be the first to reply to ${owner}.`}
              </Quiet>
            ) : (
              <Quiet aria-busy="true">
                <CircularProgress
                  size={18}
                  sx={{ color: 'rgba(255, 255, 255, 0.6)' }}
                  aria-label="Loading replies"
                />
              </Quiet>
            )}
          </List>
          {me && aimed && answered && (
            <Aiming data-testid="rev-row-aiming">
              <ReplyRoundedIcon
                aria-hidden
                sx={{ fontSize: 16, transform: 'scaleX(-1)' }}
              />
              <span style={{ flex: 1, minWidth: 0 }}>
                Replying to <b>{answered.name}</b>
              </span>
              <IconButton
                aria-label="Reply to the Rev instead"
                data-close-x="plain"
                size="small"
                onClick={() => setAnswering(null)}
              >
                <CloseIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Aiming>
          )}
          {me && aimed && (
            <Composer
              ref={composerRef}
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <InputBase
                inputRef={inputRef}
                multiline
                maxRows={3}
                value={text}
                onChange={(event) => {
                  setText(
                    Array.from(event.target.value)
                      .slice(0, REV_REPLY_MAX_CHARS)
                      .join('')
                  );
                  suggestions.follow();
                }}
                onKeyDown={onKeyDown}
                onFocus={() => setWriting(true)}
                onBlur={() => setWriting(false)}
                placeholder={placeholder}
                inputProps={{
                  ...suggestions.inputProps,
                  'aria-label': placeholder.replace('…', ''),
                }}
              />
              <Send
                type="submit"
                aria-label="Send reply"
                disabled={!text.trim()}
              >
                <ArrowUpwardIcon />
              </Send>
            </Composer>
          )}
          {suggestions.menu}
        </Thread>
      )}
    </>
  );
}
