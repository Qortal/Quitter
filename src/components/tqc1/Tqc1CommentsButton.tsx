import { lazy, Suspense, useContext, useEffect, useState } from 'react';
import { alpha, styled } from '@mui/material/styles';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { threadKey } from '../../utils/tqc1';
import {
  ComposerConversationContext,
  usePostThreadSubject,
} from '../../hooks/usePostThread';
import { countTqc1Comments, onTqc1ThreadChange } from '../../utils/tqc1Qdn';
import {
  countOlderComments,
  type OlderCommentsSource,
} from '../../utils/olderComments';

const Tqc1CommentsPanel = lazy(() => import('./Tqc1CommentsPanel'));

/** The item whose Torq Standard comment thread a card shows. */
export interface Tqc1CommentsTarget {
  /** The thread's subject (docs/torq-standard-comments.md, section 2). */
  subject: string;
  /** Who publishes the item: their hide and pin records count. */
  subjectPublisher?: string | null;
  /** A short name for the item, for the panel's header. */
  title?: string;
  /** Comments its own app wrote before the standard, shown with the rest. */
  older?: OlderCommentsSource | null;
  /**
   * A SubWire article whose author the viewer can tip from its comments,
   * with words as a tipped comment, as SubWire does. author: the article's
   * publisher as published.
   */
  tip?: { app: 'subwire'; article: string; author: string } | null;
}

/**
 * How many comments an item has, its app's older ones included; null until
 * known. Counts again when a comment is posted, edited or deleted here.
 */
function useTqc1Count(target: Tqc1CommentsTarget | null | undefined) {
  const subject = target?.subject;
  const older = target?.older ?? null;
  const olderApp = older?.app;
  const olderId = older?.metadataIdentifier;
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!subject) return undefined;
    let alive = true;
    let S: string | null = null;
    const source: OlderCommentsSource | null =
      olderApp && olderId
        ? { app: olderApp, metadataIdentifier: olderId }
        : null;
    const load = () => {
      void Promise.all([
        countTqc1Comments(subject).catch(() => 0),
        source ? countOlderComments(source).catch(() => 0) : 0,
      ]).then(([own, before]) => {
        if (alive) setCount(own + before);
      });
    };
    load();
    void threadKey(subject).then((key) => {
      S = key;
    });
    const stop = onTqc1ThreadChange((changed) => {
      if (changed === S) load();
    });
    return () => {
      alive = false;
      stop();
    };
  }, [subject, olderApp, olderId]);
  return count;
}

/** The look of the like and SuperLike pills on Q-Tube cards. */
const Pill = styled('button')<{ $accent?: string }>(({ theme, $accent }) => {
  const accent = $accent || theme.palette.primary.main;
  return {
    alignItems: 'center',
    background: theme.palette.action.hover,
    border: '1px solid transparent',
    borderRadius: 999,
    color: theme.palette.text.primary,
    cursor: 'pointer',
    display: 'inline-flex',
    flexShrink: 0,
    font: 'inherit',
    fontSize: 12.5,
    fontWeight: 700,
    gap: theme.spacing(0.6),
    lineHeight: 1,
    padding: theme.spacing(0.7, 1.1),
    transition: 'background-color 140ms ease, transform 120ms ease',
    whiteSpace: 'nowrap',
    '@container (max-width: 420px)': {
      fontSize: 12,
      gap: theme.spacing(0.4),
      padding: theme.spacing(0.7),
    },
    '&:hover:not(:disabled)': {
      background: alpha(accent, theme.palette.mode === 'dark' ? 0.24 : 0.16),
    },
    '&:active:not(:disabled)': { transform: 'scale(0.96)' },
    '&:disabled': { cursor: 'default', opacity: 0.75 },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
    // The composer's switch, on: the conversation comes with the post.
    "&[aria-pressed='true']": {
      background: alpha(accent, theme.palette.mode === 'dark' ? 0.2 : 0.14),
      borderColor: alpha(accent, 0.55),
    },
  };
});

/** A card's comment count; a tap opens the thread with a box to comment. */
export function Tqc1CommentsButton({
  target,
  accent,
  disabled = false,
  active = true,
  inModal = false,
}: {
  target: Tqc1CommentsTarget;
  /** The card's brand colour, for the icon and the hover tint. */
  accent?: string;
  /** In the composer's preview: the count, nothing to press. */
  disabled?: boolean;
  /** False until the card is near the screen: counts nothing before. */
  active?: boolean;
  /** In a dialog: the comments open above it. */
  inModal?: boolean;
}) {
  // The post carries this thread: its own row shows the comments.
  const carried = usePostThreadSubject() === target.subject;
  // In the composer, the pill is the switch that brings them in.
  const composer = useContext(ComposerConversationContext);
  const count = useTqc1Count(active && !carried ? target : null);
  const [open, setOpen] = useState(false);
  const shown = composer?.shown;
  const publisher = target.subjectPublisher ?? null;
  // A card the post already carries (a Q-Tube video card) is not a choice,
  // but it keeps other cards from bringing theirs in by themselves.
  useEffect(
    () => shown?.(target.subject, publisher, carried),
    [carried, publisher, shown, target.subject]
  );
  if (carried) return null;
  if (composer) {
    const on = composer.chosen === target.subject;
    const counted =
      count === null
        ? 'Comments'
        : `${count} ${count === 1 ? 'comment' : 'comments'}`;
    return (
      <Pill
        type="button"
        data-testid="tqc1-bring-conversation"
        aria-pressed={on}
        aria-label={
          on
            ? `${counted} come with your post. Leave them out`
            : `Bring ${count === null ? 'the comments' : counted.toLowerCase()} into your post`
        }
        title={
          on
            ? 'Its comments, and replies to your post, are one conversation'
            : 'Bring its conversation into your post'
        }
        $accent={accent}
        onClick={(event) => {
          event.stopPropagation();
          composer.choose(
            on
              ? null
              : {
                  subject: target.subject,
                  publisher: target.subjectPublisher ?? null,
                }
          );
        }}
      >
        {on ? (
          <CheckRoundedIcon
            sx={{ color: accent || 'primary.main', fontSize: 15 }}
          />
        ) : (
          <ChatBubbleOutlineRoundedIcon
            sx={{ color: accent || 'primary.main', fontSize: 15 }}
          />
        )}
        {count === null ? '…' : count}
        <span>{on ? '· In your post' : '· Bring them in'}</span>
      </Pill>
    );
  }
  const label =
    count === null
      ? 'comments'
      : `${count} ${count === 1 ? 'comment' : 'comments'}`;
  return (
    <>
      <Pill
        type="button"
        data-testid="tqc1-comments-button"
        aria-label={`Open ${label}`}
        $accent={accent}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <ChatBubbleOutlineRoundedIcon
          sx={{ color: accent || 'primary.main', fontSize: 15 }}
        />
        {count === null ? '…' : count}
      </Pill>
      {open ? (
        <Suspense fallback={null}>
          <Tqc1CommentsPanel
            target={target}
            inModal={inModal}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
