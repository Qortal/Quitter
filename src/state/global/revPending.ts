/**
 * Likes and quick reactions given while watching Revs, waiting to be saved
 * to QDN. Each one would otherwise be its own Hub approval; instead they
 * stack up here and go out together in one request when the viewer closes,
 * or from Notifications later. Kept on this device per account, so nothing
 * is lost if Torq closes first.
 */
import { atom, type Getter, type Setter } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export interface PendingRevLike {
  revIdentifier: string;
  revName: string;
  /** True to like, false to take a saved like back. */
  liked: boolean;
  at: number;
  /** The Rev's own like emoji, to show with it; the heart when missing. */
  emoji?: string;
}

/** A Rev as liking needs it. */
export interface LikedRev {
  identifier: string;
  name: string;
  likeEmoji?: string;
}

export interface PendingRevReaction {
  id: string;
  revIdentifier: string;
  revName: string;
  emoji: string;
  at: number;
}

export interface PendingRevActions {
  /** Rev identifier → the like it should end up with. */
  likes: Record<string, PendingRevLike>;
  reactions: PendingRevReaction[];
}

export const EMPTY_PENDING: PendingRevActions = { likes: {}, reactions: [] };

export const REV_PENDING_STORAGE_KEY = 'torq-rev-pending-v1';

/** Account name → what that account has waiting. */
export const revPendingStoreAtom = atomWithStorage<
  Record<string, PendingRevActions>
>(REV_PENDING_STORAGE_KEY, {}, undefined, { getOnInit: true });

/** The signed-in name the queue belongs to (set in Layout). */
export const revPendingOwnerAtom = atom('');

/** What was kept on this device, read defensively. */
function readKept(value: unknown): PendingRevActions {
  if (!value || typeof value !== 'object') return EMPTY_PENDING;
  const { likes, reactions } = value as Partial<PendingRevActions>;
  return {
    likes:
      likes && typeof likes === 'object' && !Array.isArray(likes) ? likes : {},
    reactions: Array.isArray(reactions) ? reactions : [],
  };
}

export const revPendingAtom = atom((get) => {
  const kept = get(revPendingStoreAtom);
  const owner = get(revPendingOwnerAtom);
  return owner && kept && typeof kept === 'object'
    ? readKept(kept[owner])
    : EMPTY_PENDING;
});

export function pendingTotal(actions: PendingRevActions): number {
  return Object.keys(actions.likes).length + actions.reactions.length;
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** "2 likes · 1 reaction", for what is waiting. */
export function describeRevPending(actions: PendingRevActions): string {
  const likes = Object.values(actions.likes);
  const liked = likes.filter((like) => like.liked).length;
  const unliked = likes.length - liked;
  return [
    liked ? plural(liked, 'like', 'likes') : '',
    unliked ? plural(unliked, 'unlike', 'unlikes') : '',
    actions.reactions.length
      ? plural(actions.reactions.length, 'reaction', 'reactions')
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export const revPendingCountAtom = atom((get) =>
  pendingTotal(get(revPendingAtom))
);

/**
 * Flips the like on one Rev from what its heart shows now. A like only waits
 * here while it differs from what is on QDN, so flipping it back drops it
 * instead of queueing an undo.
 */
export function toggleLike(
  actions: PendingRevActions,
  rev: LikedRev,
  shown: boolean,
  now = Date.now()
): PendingRevActions {
  const waiting = actions.likes[rev.identifier];
  const saved = waiting ? !waiting.liked : shown;
  const wanted = !shown;
  const likes = { ...actions.likes };
  if (wanted === saved) {
    delete likes[rev.identifier];
  } else {
    likes[rev.identifier] = {
      revIdentifier: rev.identifier,
      revName: rev.name,
      liked: wanted,
      at: now,
      ...(rev.likeEmoji && { emoji: rev.likeEmoji }),
    };
  }
  return { ...actions, likes };
}

/** Takes out what was saved, keeping anything added since. */
export function withoutSaved(
  actions: PendingRevActions,
  saved: { likes: PendingRevLike[]; reactions: PendingRevReaction[] }
): PendingRevActions {
  const likes = { ...actions.likes };
  for (const like of saved.likes) {
    const current = likes[like.revIdentifier];
    if (current && current.at === like.at) delete likes[like.revIdentifier];
  }
  const done = new Set(saved.reactions.map((reaction) => reaction.id));
  return {
    likes,
    reactions: actions.reactions.filter((reaction) => !done.has(reaction.id)),
  };
}

function update(
  get: Getter,
  set: Setter,
  change: (actions: PendingRevActions) => PendingRevActions
) {
  const owner = get(revPendingOwnerAtom);
  if (!owner) return;
  const store = get(revPendingStoreAtom);
  const next = change(get(revPendingAtom));
  const rest = { ...store };
  if (pendingTotal(next)) rest[owner] = next;
  else delete rest[owner];
  set(revPendingStoreAtom, rest);
}

export const toggleRevLikeAtom = atom(
  null,
  (get, set, { rev, shown }: { rev: LikedRev; shown: boolean }) =>
    update(get, set, (actions) => toggleLike(actions, rev, shown))
);

let reactionCounter = 0;

export const addRevReactionAtom = atom(
  null,
  (
    get,
    set,
    { rev, emoji }: { rev: { identifier: string; name: string }; emoji: string }
  ) => {
    const now = Date.now();
    update(get, set, (actions) => ({
      ...actions,
      reactions: [
        ...actions.reactions,
        {
          id: `${now}-${++reactionCounter}`,
          revIdentifier: rev.identifier,
          revName: rev.name,
          emoji,
          at: now,
        },
      ],
    }));
  }
);

/** Takes back one quick reaction before it is saved. */
export const cancelRevReactionAtom = atom(null, (get, set, id: string) =>
  update(get, set, (actions) => ({
    ...actions,
    reactions: actions.reactions.filter((reaction) => reaction.id !== id),
  }))
);

export const clearSavedRevPendingAtom = atom(
  null,
  (
    get,
    set,
    saved: { likes: PendingRevLike[]; reactions: PendingRevReaction[] }
  ) => update(get, set, (actions) => withoutSaved(actions, saved))
);

export const discardRevPendingAtom = atom(null, (get, set) =>
  update(get, set, () => EMPTY_PENDING)
);

/**
 * The summary of what is waiting. `auto` asks Hub for approval as soon as
 * it opens (after watching); otherwise it waits for a tap (Notifications).
 */
export const revPendingSummaryAtom = atom<{ auto: boolean } | null>(null);
