import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import type { useRevReplies, RevReplyItem } from '../../hooks/useRevReplies';
import { openContentLink } from '../../utils/openContentLink';
import { preloadRevViewer } from './revChunks';

const loadPeek = () => import('./RevPeek');
const RevPeek = lazy(() =>
  loadPeek().then((module) => ({ default: module.RevPeek }))
);

/** As in the player: a short rest opens the list, a short way off it closes. */
const OPEN_MS = 180;
const CLOSE_MS = 160;

// The list's own panel, as RevPeek marks it.
const PANEL = '[data-testid="rev-peek-replies"]';

export interface RevRepliesHoverOptions {
  /** The Rev the replies are to; without one the button is left as it is. */
  rev: { name: string; identifier: string } | null;
  me?: string | null;
  /** The Rev's replies, loaded once `onOpenChange` says the list is open. */
  replies: ReturnType<typeof useRevReplies>;
  /** Your emoji reactions still on their way. */
  waiting: RevReplyItem[];
  onOpenChange: (open: boolean) => void;
  /** All the replies, in the player; `focus` puts the keyboard in its box. */
  onOpenAll: (focus: boolean) => void;
  onOpenProfile: (name: string) => void;
  onOpenTag?: (tag: string) => void;
}

/** Handlers for the replies button. */
export type RevRepliesSpot = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerEnter' | 'onPointerLeave' | 'onPointerDown'
>;

export interface RevRepliesHover {
  spot: RevRepliesSpot;
  /** The list, while it shows. */
  panel: ReactNode;
}

const NO_SPOT: RevRepliesSpot = {};

/**
 * A post that is a Rev: a mouse resting on its replies button shows the
 * Rev's replies above it, the same list as beside the player's replies
 * button, where a reply can be written or answered. A finger keeps the tap,
 * which opens them in the player.
 */
export function useRevRepliesHover({
  rev,
  me,
  replies,
  waiting,
  onOpenChange,
  onOpenAll,
  onOpenProfile,
  onOpenTag,
}: RevRepliesHoverOptions): RevRepliesHover {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const timer = useRef(0);
  // A reply being written in the list: it stays when the mouse leaves.
  const held = useRef(false);

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const open = Boolean(rev && anchor);
  useEffect(() => {
    onOpenChangeRef.current(open);
  }, [open]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Escape, or a click anywhere else, puts it away, even mid-reply.
  useEffect(() => {
    if (!anchor) return;
    const putAway = () => {
      window.clearTimeout(timer.current);
      held.current = false;
      setAnchor(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') putAway();
    };
    const onDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (anchor.contains(target) || target?.closest(PANEL)) return;
      putAway();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [anchor]);

  const keep = () => window.clearTimeout(timer.current);
  const leave = () => {
    window.clearTimeout(timer.current);
    if (held.current) return;
    timer.current = window.setTimeout(() => setAnchor(null), CLOSE_MS);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    held.current = false;
    setAnchor(null);
  };

  if (!rev) return { spot: NO_SPOT, panel: null };

  const spot: RevRepliesSpot = {
    onPointerEnter: (event) => {
      // The player may open from here: its files start loading.
      preloadRevViewer();
      if (event.pointerType !== 'mouse') return;
      const element = event.currentTarget;
      window.clearTimeout(timer.current);
      void loadPeek();
      timer.current = window.setTimeout(() => setAnchor(element), OPEN_MS);
    },
    onPointerLeave: (event) => {
      if (event.pointerType === 'mouse') leave();
    },
    // A press on the button opens the player: the list goes.
    onPointerDown: close,
  };

  // Your reactions waiting for approval count, as in the player.
  const saved = replies.replies
    ? replies.replies.filter((reply) => !reply.pending).length
    : replies.count;
  const replyCount =
    saved === null && !waiting.length ? null : (saved ?? 0) + waiting.length;

  const panel = anchor ? (
    <Suspense fallback={null}>
      <RevPeek
        kind="replies"
        anchor={anchor}
        container={null}
        placement="above"
        own={rev.name === me}
        revName={rev.name}
        canReply={Boolean(me)}
        likers={[]}
        likeCount={0}
        likesLoading={false}
        superLikers={[]}
        replies={replies.replies ? [...replies.replies, ...waiting] : null}
        replyCount={replyCount}
        repliesFailed={replies.failed}
        onRetry={() => void replies.reload()}
        onSend={replies.send}
        onOpenProfile={(name) => {
          close();
          onOpenProfile(name);
        }}
        onOpenTag={
          onOpenTag
            ? (tag) => {
                close();
                onOpenTag(tag);
              }
            : undefined
        }
        onOpenLink={(url) => {
          close();
          void openContentLink(url);
        }}
        onOpenSheet={(_tab, focus) => {
          close();
          onOpenAll(focus);
        }}
        onPointerEnter={keep}
        onPointerLeave={leave}
        onHold={(writing) => {
          held.current = writing;
          if (writing) window.clearTimeout(timer.current);
        }}
      />
    </Suspense>
  ) : null;

  return { spot, panel };
}
