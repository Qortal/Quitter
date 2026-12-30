import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  ButtonBase,
  CircularProgress,
  IconButton,
  InputBase,
  Popper,
} from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import CloseIcon from '@mui/icons-material/Close';
import FavoriteIcon from '@mui/icons-material/Favorite';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import { QortalAvatar } from '../QortalAvatar';
import { ReplyText, ReplyingTo, type RevSheetTab } from './RevReplies';
import { RevSuperLikers } from './RevSuperLikers';
import type { Liker } from '../../hooks/useLikes';
import type { RevReplyItem } from '../../hooks/useRevReplies';
import { useTextFieldSuggestions } from '../../hooks/useTextFieldSuggestions';
import {
  REV_REPLY_MAX_CHARS,
  type RevReplyTarget,
} from '../../utils/revReplies';
import { showFailure } from '../../utils/showFailure';
import { replyDateTitle, threadRevReplies } from '../../utils/revReplyThreads';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { formatSuperLikeQort, type SuperLiker } from '../../utils/superLikes';

export type RevPeekKind = 'likes' | 'replies';

const comeIn = keyframes({
  from: { opacity: 0, transform: 'translateX(-6px)' },
  to: { opacity: 1, transform: 'none' },
});

const Panel = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  width: 320,
  maxWidth: 'calc(100vw - 24px)',
  maxHeight: 'min(440px, calc(var(--torq-app-height, 100vh) - 32px))',
  overflow: 'hidden',
  borderRadius: 16,
  color: '#fff',
  backgroundColor: 'rgba(22, 22, 26, 0.94)',
  backdropFilter: 'blur(16px)',
  WebkitBackdropFilter: 'blur(16px)',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  boxShadow: '0 14px 36px rgba(0, 0, 0, 0.5)',
  animation: `${comeIn} 0.16s ease-out`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Head = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '11px 10px 11px 14px',
  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
  fontSize: 14.5,
  fontWeight: 750,
  '& .title': {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '& .icon': { display: 'grid', placeItems: 'center', fontSize: 18 },
  '& .icon svg': { fontSize: 18 },
});

const SeeAll = styled(ButtonBase)({
  flexShrink: 0,
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 13,
  fontWeight: 700,
  color: '#7cc4ff',
  '&:hover': { backgroundColor: 'rgba(124, 196, 255, 0.12)' },
});

const List = styled('div')({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  padding: '4px 0',
});

/** Scrolls a list, and nothing around it, just enough to show a row. */
function showInList(list: HTMLElement, row: Element) {
  const view = list.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  if (box.top < view.top) list.scrollTop -= view.top - box.top;
  else if (box.bottom > view.bottom) list.scrollTop += box.bottom - view.bottom;
}

const Gold = styled('div')({
  padding: '8px 14px 2px',
  fontSize: 12,
  fontWeight: 750,
  letterSpacing: 0.3,
  textTransform: 'uppercase',
  color: '#e6c56f',
});

const Divider = styled('div')({
  height: 1,
  margin: '4px 14px',
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
});

const Row = styled('div')({
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '8px 14px',
  '&[data-open]': { cursor: 'pointer' },
  '&[data-open]:hover': { backgroundColor: 'rgba(255, 255, 255, 0.06)' },
  '&[data-pending="true"]': { opacity: 0.6 },
  // An answer to a reply sits under it.
  '&[data-depth="1"]': { paddingLeft: 56 },
  // The reply being answered stands out while you write.
  '&[data-target="true"]': {
    backgroundColor: 'rgba(124, 196, 255, 0.1)',
    boxShadow: 'inset 3px 0 0 #7cc4ff',
  },
});

const ReplyButton = styled(ButtonBase)({
  flexShrink: 0,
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
  margin: '6px 10px 0',
  padding: '2px 3px 2px 10px',
  borderRadius: 999,
  fontSize: 12.5,
  color: 'rgba(255, 255, 255, 0.75)',
  backgroundColor: 'rgba(124, 196, 255, 0.12)',
  '& b': { color: '#fff' },
  '& .MuiIconButton-root': { padding: 2, color: 'rgba(255, 255, 255, 0.7)' },
});

const Composer = styled('form')({
  flexShrink: 0,
  display: 'flex',
  alignItems: 'flex-end',
  gap: 4,
  margin: '8px 10px 10px',
  padding: '2px 3px 2px 12px',
  borderRadius: 20,
  border: '1.5px solid rgba(255, 255, 255, 0.2)',
  '&:focus-within': {
    borderColor: 'rgba(255, 255, 255, 0.5)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  '& .MuiInputBase-root': { flex: 1, color: '#fff', fontSize: 13.5 },
  '& textarea': { padding: '6px 0', lineHeight: 1.3 },
  '& textarea::placeholder': { color: 'rgba(255, 255, 255, 0.55)', opacity: 1 },
});

const Send = styled(IconButton)({
  flexShrink: 0,
  width: 28,
  height: 28,
  marginBottom: 1,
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

const Name = styled(ButtonBase)({
  minWidth: 0,
  maxWidth: '100%',
  fontSize: 14,
  fontWeight: 700,
  color: '#fff',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  justifyContent: 'flex-start',
  '&:hover': { textDecoration: 'underline' },
});

const Meta = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  minWidth: 0,
  '& .when': {
    flexShrink: 0,
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.55)',
  },
});

// A reply's text, a few lines of it: the replies sheet has the rest.
const Said = styled('div')({
  '& p': {
    margin: '1px 0 0',
    fontSize: 13.5,
    lineHeight: 1.35,
    display: '-webkit-box',
    WebkitLineClamp: 4,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
});

const Quiet = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  padding: '22px 18px',
  textAlign: 'center',
  fontSize: 13.5,
  color: 'rgba(255, 255, 255, 0.7)',
  '& strong': { color: '#fff', fontSize: 14.5 },
});

const Prompt = styled(ButtonBase)({
  margin: '6px 12px 12px',
  padding: '9px 14px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 700,
  color: '#fff',
  backgroundColor: 'rgba(255, 255, 255, 0.12)',
  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.2)' },
});

function Avatar({ name }: { name: string }) {
  return (
    <QortalAvatar
      name={name}
      alt=""
      aria-hidden
      revRing={false}
      sx={{ width: 32, height: 32, fontSize: 14, flexShrink: 0 }}
    >
      {name[0]?.toUpperCase()}
    </QortalAvatar>
  );
}

export interface RevPeekProps {
  kind: RevPeekKind;
  anchor: HTMLElement;
  /** Inside the viewer's dialog, so its focus trap leaves the panel alone. */
  container: HTMLElement | null;
  /**
   * Where it opens: beside the button in the player (the default), above
   * it in the feed, where the post's other buttons sit to its right.
   */
  placement?: 'beside' | 'above';
  own: boolean;
  /** Whoever made the Rev. */
  revName: string;
  /** Signed in with a name, so a reply can be written. */
  canReply: boolean;
  likers: Liker[];
  likeCount: number;
  likesLoading: boolean;
  likeEmoji?: string;
  superLikers: SuperLiker[];
  replies: RevReplyItem[] | null;
  replyCount: number | null;
  repliesFailed: boolean;
  onRetry: () => void;
  /** Sends a reply to the Rev, or to one of its replies (`replyTo`). */
  onSend: (text: string, replyTo?: RevReplyTarget) => Promise<void>;
  onOpenProfile: (name: string) => void;
  onOpenTag?: (tag: string) => void;
  onOpenLink?: (url: string) => void;
  onOpenSheet: (tab: RevSheetTab, focus: boolean) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  /**
   * True while a reply is being written here (the box has the keyboard or
   * words in it): the list then stays when the mouse leaves it.
   */
  onHold?: (held: boolean) => void;
}

/**
 * Who liked a Rev, or its replies, in a panel to the right of the button the
 * mouse is over. A desktop has room there, beside the Rev, and a reply can
 * be written there too; the sheet is for phones.
 */
export function RevPeek(props: RevPeekProps) {
  const {
    kind,
    anchor,
    container,
    placement = 'beside',
    onPointerEnter,
    onPointerLeave,
  } = props;
  const above = placement === 'above';
  return (
    <Popper
      open
      anchorEl={anchor}
      container={container}
      placement={above ? 'top-start' : 'right-end'}
      modifiers={[
        { name: 'offset', options: { offset: above ? [0, 8] : [0, 14] } },
        {
          name: 'preventOverflow',
          options: { padding: 12, altAxis: true, tether: false },
        },
        {
          name: 'flip',
          options: {
            fallbackPlacements: above ? ['bottom-start'] : ['left-end'],
          },
        },
      ]}
      style={{ zIndex: 30 }}
    >
      <Panel
        role="dialog"
        aria-label={kind === 'likes' ? 'Likes' : 'Replies'}
        data-testid={`rev-peek-${kind}`}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        // Not a tap on the Rev or around it.
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        {kind === 'likes' ? <Likes {...props} /> : <Replies {...props} />}
      </Panel>
    </Popper>
  );
}

function Likes({
  own,
  likers,
  likeCount,
  likesLoading,
  likeEmoji,
  superLikers,
  onOpenProfile,
  onOpenSheet,
}: RevPeekProps) {
  const superTotal = superLikers.reduce((sum, liker) => sum + liker.total, 0);
  const title = likeCount
    ? likeCount === 1
      ? 'Liked by 1 person'
      : `Liked by ${likeCount} people`
    : superLikers.length
      ? 'SuperLikes'
      : 'Likes';
  const empty = !likers.length && !superLikers.length;
  return (
    <>
      <Head>
        <span className="icon" aria-hidden>
          {likeEmoji || <FavoriteIcon sx={{ color: '#ff3b5c' }} />}
        </span>
        <span className="title">{title}</span>
        {!empty && (
          <SeeAll onClick={() => onOpenSheet('likes', false)}>See all</SeeAll>
        )}
      </Head>
      {empty && likesLoading ? (
        <Quiet aria-busy>
          <CircularProgress
            size={22}
            sx={{ color: '#fff' }}
            aria-label="Loading likes"
          />
        </Quiet>
      ) : empty ? (
        <Quiet>
          <strong>No likes yet</strong>
          <span>
            {own
              ? 'When people like this Rev, they show here.'
              : 'Double-tap a Rev to like it.'}
          </span>
        </Quiet>
      ) : (
        <List data-sheet-scroll>
          {superLikers.length > 0 && (
            <>
              <Gold>SuperLikes · {formatSuperLikeQort(superTotal)} QORT</Gold>
              <RevSuperLikers
                supporters={superLikers}
                onOpenProfile={onOpenProfile}
              />
              {likers.length > 0 && <Divider />}
            </>
          )}
          {likers.map((liker) => (
            <Row key={liker.userName} style={{ alignItems: 'center' }}>
              <Avatar name={liker.userName} />
              <Name onClick={() => onOpenProfile(liker.userName)}>
                {liker.userName}
              </Name>
            </Row>
          ))}
        </List>
      )}
    </>
  );
}

function Replies({
  own,
  revName,
  canReply,
  replies,
  replyCount,
  repliesFailed,
  onRetry,
  onSend,
  onOpenProfile,
  onOpenTag,
  onOpenLink,
  onOpenSheet,
  onHold,
}: RevPeekProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // The reply being answered; none answers the Rev.
  const [replyingTo, setReplyingTo] = useState<RevReplyItem | null>(null);
  const suggestions = useTextFieldSuggestions({
    onChange: setText,
    maxLength: REV_REPLY_MAX_CHARS,
  });
  const inputRef = suggestions.fieldRef;

  // Writing keeps the list open when the mouse wanders off it.
  const held = focused || text.trim().length > 0;
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;
  useEffect(() => {
    onHoldRef.current?.(held);
  }, [held]);
  useEffect(() => () => onHoldRef.current?.(false), []);

  // A conversation: the first reply on top, answers under what they answer.
  const ordered = replies ? threadRevReplies(replies) : null;
  const count = ordered ? ordered.length : replyCount;
  const title = count
    ? count === 1
      ? '1 reply'
      : `${count} replies`
    : 'Replies';

  // The reply being answered went away (deleted): answer the Rev instead.
  const target =
    replyingTo &&
    replies?.some((reply) => reply.identifier === replyingTo.identifier)
      ? replyingTo
      : null;

  // What you send shows where it lands. Only the list scrolls: over a post
  // the panel is part of the page and follows its button, so scrollIntoView
  // would take the page along, away to other posts.
  const sentNewest =
    ordered?.reduce<RevReplyItem | null>(
      (newest, { reply }) =>
        reply.pending &&
        !reply.waiting &&
        (!newest || reply.createdAt >= newest.createdAt)
          ? reply
          : newest,
      null
    )?.identifier ?? null;
  useLayoutEffect(() => {
    if (!sentNewest) return;
    const list = listRef.current;
    if (!list) return;
    const row = Array.from(list.querySelectorAll('[data-reply-id]')).find(
      (item) => item.getAttribute('data-reply-id') === sentNewest
    );
    if (row) showInList(list, row);
  }, [sentNewest]);

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    const to = target;
    setText('');
    setReplyingTo(null);
    onSend(
      value,
      to ? { name: to.name, identifier: to.identifier } : undefined
    ).catch((error: unknown) => {
      // Put the words back so nothing typed is lost.
      setText((current) => (current ? current : value));
      setReplyingTo((current) => current ?? to);
      showFailure(
        error,
        "Your reply couldn't be sent. Try again.",
        'Rev reply'
      );
    });
  };

  const answer = (reply: RevReplyItem) => {
    setReplyingTo(reply);
    inputRef.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    // An open @ or # list takes its keys first.
    suggestions.onKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && target) {
      // Back to answering the Rev, with the list left open.
      event.stopPropagation();
      setReplyingTo(null);
    } else if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  };

  const placeholder = target
    ? `Reply to ${target.name}…`
    : own
      ? 'Reply…'
      : `Reply to ${revName}…`;

  return (
    <>
      <Head>
        <span className="icon" aria-hidden>
          <ChatBubbleOutlineIcon />
        </span>
        <span className="title">{title}</span>
        {ordered && ordered.length > 0 && (
          <SeeAll onClick={() => onOpenSheet('replies', false)}>See all</SeeAll>
        )}
      </Head>
      {ordered === null ? (
        repliesFailed ? (
          <Quiet>
            <strong>Replies didn't load</strong>
            <Prompt onClick={onRetry}>Try again</Prompt>
          </Quiet>
        ) : (
          <Quiet aria-busy>
            <CircularProgress
              size={22}
              sx={{ color: '#fff' }}
              aria-label="Loading replies"
            />
          </Quiet>
        )
      ) : ordered.length ? (
        <List ref={listRef} data-sheet-scroll>
          {ordered.map(({ reply, depth, to }) => (
            <Row
              key={reply.identifier}
              data-open=""
              data-reply-id={reply.identifier}
              data-depth={depth}
              data-pending={reply.pending ? 'true' : undefined}
              data-target={
                target?.identifier === reply.identifier ? 'true' : undefined
              }
              onClick={(event) => {
                // The name, a mention, a chip or Reply does its own thing.
                if (
                  (event.target as HTMLElement).closest('button, [role="link"]')
                ) {
                  return;
                }
                onOpenSheet('replies', false);
              }}
            >
              <Avatar name={reply.name} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <Meta>
                  <Name onClick={() => onOpenProfile(reply.name)}>
                    {reply.name}
                  </Name>
                  <span
                    className="when"
                    title={replyDateTitle(reply.createdAt)}
                  >
                    {reply.waiting
                      ? 'Waiting for approval'
                      : reply.pending
                        ? 'Sending…'
                        : reply.createdAt
                          ? formatNotificationTimestamp(reply.createdAt)
                          : ''}
                  </span>
                  {canReply && !reply.pending && !reply.waiting && (
                    <ReplyButton
                      aria-label={`Reply to ${reply.name}`}
                      onClick={() => answer(reply)}
                    >
                      Reply
                    </ReplyButton>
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
            </Row>
          ))}
        </List>
      ) : (
        <Quiet>
          <strong>No replies yet</strong>
          {!own && <span>Be the first to reply to {revName}.</span>}
        </Quiet>
      )}
      {canReply && target && (
        <Aiming data-testid="rev-peek-aiming">
          <ReplyRoundedIcon
            aria-hidden
            sx={{ fontSize: 16, transform: 'scaleX(-1)' }}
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
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Aiming>
      )}
      {canReply && (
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
            onChange={(event) => {
              setText(
                Array.from(event.target.value)
                  .slice(0, REV_REPLY_MAX_CHARS)
                  .join('')
              );
              suggestions.follow();
            }}
            onKeyDown={onKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={placeholder}
            inputProps={{
              ...suggestions.inputProps,
              'aria-label': placeholder.replace('…', ''),
            }}
          />
          <Send type="submit" aria-label="Send reply" disabled={!text.trim()}>
            <ArrowUpwardIcon />
          </Send>
        </Composer>
      )}
      {suggestions.menu}
    </>
  );
}
