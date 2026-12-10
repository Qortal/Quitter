import { lazy, Suspense, useEffect, useState } from 'react';
import { alpha, styled } from '@mui/material/styles';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import { threadKey } from '../../utils/tqc1';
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
  };
});

/** A card's comment count; a tap opens the thread with a box to comment. */
export function Tqc1CommentsButton({
  target,
  accent,
  disabled = false,
  active = true,
}: {
  target: Tqc1CommentsTarget;
  /** The card's brand colour, for the icon and the hover tint. */
  accent?: string;
  /** In the composer's preview: the count, nothing to press. */
  disabled?: boolean;
  /** False until the card is near the screen: counts nothing before. */
  active?: boolean;
}) {
  const count = useTqc1Count(active ? target : null);
  const [open, setOpen] = useState(false);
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
          <Tqc1CommentsPanel target={target} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
