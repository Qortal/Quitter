import {
  useEffect,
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
import { styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { QortalAvatar } from '../QortalAvatar';
import { ReplyText } from './RevReplies';
import { useRevRowReplies, type RevReplyItem } from '../../hooks/useRevReplies';
import { compactCount } from '../../utils/compactCount';
import { formatNotificationTimestamp } from '../../utils/notifications';
import type { RevCounts } from '../../utils/revCounts';
import type { RevRow } from '../../utils/revQdn';
import { REV_REPLY_MAX_CHARS } from '../../utils/revReplies';
import { showFailure } from '../../utils/showFailure';

/** The grid's narrow layout, as on a phone (as in RevOverview). */
const REV_GRID_PHONE = '(max-width: 600px)';
const PHONE = `@media ${REV_GRID_PHONE}`;

const OPEN_MS = 140;
const CLOSE_MS = 160;

/** A reply that is only an emoji or two: a quick reaction. */
const REACTION =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️){1,12}$/u;

function isReaction(text: string): boolean {
  const clean = text.trim();
  return Boolean(clean) && !/^[\d#*]+$/.test(clean) && REACTION.test(clean);
}

const Panel = styled('div')({
  gridColumn: 'span 3',
  // As tall as a Rev beside it.
  height: 'calc(var(--rev-tile) * 16 / 9)',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  overflow: 'hidden',
  borderRadius: 12,
  backgroundColor: 'rgba(255, 255, 255, 0.06)',
  border: '1px solid rgba(255, 255, 255, 0.09)',
  [PHONE]: {
    gridColumn: '1 / -1',
    height: 'auto',
    '&:not([data-open="true"]) .body': { display: 'none' },
  },
});

const Head = styled('div')({
  flexShrink: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 8px 4px',
  fontSize: 13,
  borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
  '& .toggle': { display: 'none' },
  [PHONE]: {
    padding: '4px 6px',
    '& .toggle': { display: 'inline-flex' },
    '[data-open="false"] > &': { borderBottom: 'none' },
  },
});

const countLook = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 8px',
  borderRadius: 999,
  font: 'inherit',
  color: '#fff',
  '& b': { fontWeight: 750, fontVariantNumeric: 'tabular-nums' },
  '& .label': { opacity: 0.7 },
  '& svg': { fontSize: 16 },
} as const;

// Likes: rest the mouse on it, or tap it, to see who reacted.
const Likes = styled(ButtonBase)({
  ...countLook,
  '& svg': { fontSize: 16, color: '#ff3b5c' },
  '&:hover, &:focus-visible, &[aria-expanded="true"]': {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  '&.Mui-disabled': { color: '#fff' },
});

const Replies = styled('span')(countLook);

const Toggle = styled(ButtonBase)({
  marginLeft: 'auto',
  gap: 2,
  padding: '4px 6px 4px 10px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 650,
  color: 'rgba(255, 255, 255, 0.8)',
  '& svg': { fontSize: 18, transition: 'transform 0.2s ease' },
  '&[aria-expanded="true"] svg': { transform: 'rotate(180deg)' },
});

const Body = styled('div')({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
});

const List = styled('div')({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  padding: '4px 0',
  [PHONE]: { maxHeight: 300 },
});

const Item = styled('div')({
  display: 'flex',
  gap: 8,
  padding: '5px 10px',
  '&[data-pending="true"]': { opacity: 0.6 },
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
  height: '100%',
  minHeight: 64,
  padding: '8px 12px',
  fontSize: 12.5,
  textAlign: 'center',
  color: 'rgba(255, 255, 255, 0.6)',
});

const Composer = styled('form')({
  flexShrink: 0,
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
}

/**
 * A row's likes and replies, after its last Rev: who liked or reacted (on
 * hover, or a tap), the replies with what they say, and a box to reply.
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
}: RevRowPanelProps) {
  const phone = useMediaQuery(REV_GRID_PHONE);
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const owner = revs[0]?.name ?? '';
  const own = Boolean(me && me === owner);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [inView, setInView] = useState(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [reactionsAt, setReactionsAt] = useState<HTMLElement | null>(null);
  const reactionsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Replies load once the row comes into view.
  useEffect(() => {
    const node = panelRef.current;
    if (!node || inView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setInView(true);
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(
    () => () => {
      if (reactionsTimer.current) clearTimeout(reactionsTimer.current);
    },
    []
  );

  const { replies, failed, reload, send } = useRevRowReplies(revs, inView);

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

  let likeTotal = 0;
  let replyTotal = 0;
  for (const row of revs) {
    likeTotal += counts[row.identifier]?.likes ?? 0;
    replyTotal += counts[row.identifier]?.replies ?? 0;
  }
  const shownReplies = (replies ?? []).filter((reply) => !reply.pending);
  if (replies) replyTotal = shownReplies.length;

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

  const submit = () => {
    const value = text.trim();
    if (!value || !aimed) return;
    setText('');
    send({ name: aimed.name, identifier: aimed.identifier }, value).catch(
      (error: unknown) => {
        // Put the words back so nothing typed is lost.
        setText((current) => (current ? current : value));
        showFailure(
          error,
          "Your reply couldn't be sent. Try again.",
          'Rev reply'
        );
      }
    );
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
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

  const replyTo = (reply: RevReplyItem) => {
    setTarget(reply.revIdentifier);
    if (reply.name !== me) {
      setText((current) =>
        current.includes(`@${reply.name}`)
          ? current
          : `@${reply.name} ${current}`
      );
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const revIndex = (identifier: string) =>
    revs.findIndex((row) => row.identifier === identifier);

  const placeholder = !aimed
    ? 'Reply…'
    : several
      ? own
        ? `Reply on your ${revLabel(aimed)} Rev…`
        : `Reply to ${owner}'s ${revLabel(aimed)} Rev…`
      : own
        ? 'Reply…'
        : `Reply to ${owner}…`;

  const expanded = !phone || open;
  const likesLabel = `${compactCount(likeTotal)} ${likeTotal === 1 ? 'like' : 'likes'}`;
  const repliesLabel = `${compactCount(replyTotal)} ${replyTotal === 1 ? 'reply' : 'replies'}`;

  return (
    <Panel
      ref={panelRef}
      role="region"
      aria-label={`Likes and replies on ${owner}'s Revs`}
      data-open={phone ? String(open) : undefined}
      data-testid="rev-row-panel"
    >
      <Head>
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
              setReactionsAt((current) => (current ? null : button));
            }}
          >
            <FavoriteIcon />
            <b>{countsLoaded ? compactCount(likeTotal) : '–'}</b>
            <span className="label">{likeTotal === 1 ? 'like' : 'likes'}</span>
          </Likes>
        )}
        <Replies role="img" aria-label={repliesLabel}>
          <ChatBubbleOutlineIcon />
          <b>{replies || countsLoaded ? compactCount(replyTotal) : '–'}</b>
          <span className="label">
            {replyTotal === 1 ? 'reply' : 'replies'}
          </span>
        </Replies>
        <Toggle
          className="toggle"
          aria-expanded={open ? 'true' : 'false'}
          aria-label={open ? 'Hide replies' : 'Show replies'}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Hide' : replyTotal ? 'Read' : 'Reply'}
          <ExpandMoreIcon />
        </Toggle>
      </Head>

      {expanded && (
        <Body className="body">
          <List>
            {replies && replies.length > 0 ? (
              replies.map((reply) => {
                const at = revIndex(reply.revIdentifier);
                const row = revs[at];
                return (
                  <Item
                    key={reply.identifier}
                    data-pending={reply.pending ? 'true' : undefined}
                    data-testid="rev-row-reply"
                  >
                    <QortalAvatar
                      name={reply.name}
                      alt=""
                      aria-hidden
                      revRing={false}
                      sx={{ width: 26, height: 26, fontSize: 12, mt: '2px' }}
                    >
                      {reply.name[0]?.toUpperCase()}
                    </QortalAvatar>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Meta>
                        <Name onClick={() => onOpenProfile(reply.name)}>
                          {reply.name}
                        </Name>
                        <span>
                          {reply.pending
                            ? 'Sending…'
                            : formatNotificationTimestamp(reply.createdAt)}
                        </span>
                        {several && row && (
                          <Small
                            title={`Play this Rev`}
                            aria-label={`Play the ${revLabel(row)} Rev`}
                            onClick={() => onPlay(at)}
                          >
                            on {revLabel(row)}
                          </Small>
                        )}
                        {me && !reply.pending && (
                          <Small
                            aria-label={`Reply to ${reply.name}`}
                            onClick={() => replyTo(reply)}
                          >
                            Reply
                          </Small>
                        )}
                      </Meta>
                      <Said>
                        <ReplyText
                          text={reply.text}
                          onMention={onOpenProfile}
                        />
                      </Said>
                    </div>
                  </Item>
                );
              })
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
          {me && aimed && (
            <Composer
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
                onChange={(event) =>
                  setText(
                    Array.from(event.target.value)
                      .slice(0, REV_REPLY_MAX_CHARS)
                      .join('')
                  )
                }
                onKeyDown={onKeyDown}
                placeholder={placeholder}
                inputProps={{ 'aria-label': placeholder.replace('…', '') }}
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
        </Body>
      )}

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
                aria-label={[reaction.liked ? 'liked' : '', ...reaction.emojis]
                  .filter(Boolean)
                  .join(' ')}
              >
                {reaction.liked && <FavoriteIcon />}
                {reaction.emojis.join(' ')}
              </span>
            </Reactor>
          ))}
        </Card>
      </Popper>
    </Panel>
  );
}
