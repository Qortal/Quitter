import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { REV_MAX_ACTIVE } from '../../constants/revs';
import { isHiddenUser } from '../../utils/contentFilters';
import type { RevDocument } from '../../utils/revLayers';
import { sortRevRows } from '../../utils/revOrder';
import type { RevRow } from '../../utils/revQdn';
import {
  hasUnseen,
  orderTrayUsers,
  pruneSeen,
  withOwnPending,
  type RevTrayUser,
} from '../../utils/revTray';
import { hiddenUsersAtom } from './settings';

/** The Rev editor is open. Every "New Rev" button sets this. */
export const revEditorOpenAtom = atom(false);

/** One of your published Revs, to change in the editor. */
export interface RevEditTarget {
  row: RevRow;
  /** As published, when it is at hand already. */
  document?: RevDocument;
}

/** Opens the editor on a published Rev of yours, to change it in place. */
export const revEditTargetAtom = atom<RevEditTarget | null>(null);

/** A person whose active Revs are all fetched and ready to play. */
export interface RevTrayEntry {
  name: string;
  /** Oldest first: the order they play in. */
  revs: RevRow[];
  newestAt: number;
  followed: boolean;
  own: boolean;
}

/** Written by the background fetcher (useRevTray). */
export const revTrayEntriesAtom = atom<RevTrayEntry[]>([]);

/**
 * Revs you posted from this device that the background fetcher hasn't
 * picked up yet. They count as yours at once, so your ring shows the moment
 * you post.
 */
export const revOwnPendingAtom = atom<RevRow[]>([]);

/**
 * Several Revs posted together count as yours at once, in one write, so the
 * ring and the top bar never show part of a set. Their order comes from
 * `withOwnPending`.
 */
export const addOwnPendingRevsAtom = atom(null, (get, set, rows: RevRow[]) => {
  if (!rows.length) return;
  const added = new Set(rows.map((row) => row.identifier));
  const pending = [
    ...get(revOwnPendingAtom).filter((item) => !added.has(item.identifier)),
    ...rows,
  ];
  // Only your newest 10 show, so older ones posted from here are let go.
  // They share this device's clock, so their times compare fairly.
  const newest = new Set(
    sortRevRows(pending, 'newest')
      .slice(0, REV_MAX_ACTIVE)
      .map((row) => row.identifier)
  );
  set(
    revOwnPendingAtom,
    pending.filter((row) => newest.has(row.identifier))
  );
});

/** A deleted Rev stops counting, even before the fetcher notices. */
export const forgetOwnPendingRevAtom = atom(
  null,
  (get, set, identifier: string) => {
    const pending = get(revOwnPendingAtom);
    if (!pending.some((row) => row.identifier === identifier)) return;
    set(
      revOwnPendingAtom,
      pending.filter((row) => row.identifier !== identifier)
    );
  }
);

export const REVS_SEEN_STORAGE_KEY = 'torq-revs-seen-v1';

/** Rev identifier → when it was watched on this device. */
export const revSeenAtom = atomWithStorage<Record<string, number>>(
  REVS_SEEN_STORAGE_KEY,
  {},
  undefined,
  { getOnInit: true }
);

export const markRevSeenAtom = atom(null, (get, set, identifier: string) => {
  const seen = get(revSeenAtom);
  if (seen[identifier]) return;
  set(revSeenAtom, pruneSeen({ ...seen, [identifier]: Date.now() }));
});

/** A deleted Rev leaves the top bar and every ring at once. */
export const dropRevAtom = atom(null, (get, set, identifier: string) => {
  const entries = get(revTrayEntriesAtom);
  if (
    entries.some((entry) =>
      entry.revs.some((row) => row.identifier === identifier)
    )
  ) {
    set(
      revTrayEntriesAtom,
      entries
        .map((entry) =>
          entry.revs.some((row) => row.identifier === identifier)
            ? {
                ...entry,
                revs: entry.revs.filter((row) => row.identifier !== identifier),
              }
            : entry
        )
        .filter((entry) => entry.revs.length > 0)
    );
  }
  set(forgetOwnPendingRevAtom, identifier);
});

/**
 * Your own Revs, and everyone else's in row order. Hiding someone takes
 * theirs out of the top bar, every ring, and what the viewer plays from
 * here at once, never your own.
 */
export const revTrayAtom = atom((get) => {
  const seen = get(revSeenAtom);
  const hiddenUsers = get(hiddenUsersAtom);
  const entries = withOwnPending(
    get(revTrayEntriesAtom),
    get(revOwnPendingAtom)
  ).filter((entry) => entry.own || !isHiddenUser(entry.name, hiddenUsers));
  const withSeen = (entry: RevTrayEntry): RevTrayUser => ({
    name: entry.name,
    revs: entry.revs,
    newestAt: entry.newestAt,
    followed: entry.followed,
    unseen: hasUnseen(entry.revs, seen),
  });
  const own = entries.find((entry) => entry.own);
  return {
    own: own ? withSeen(own) : null,
    others: orderTrayUsers(entries.filter((entry) => !entry.own).map(withSeen)),
  };
});

/** What the Rev viewer should play. */
export interface RevViewerRequest {
  /** People to play through, in order, each with their Revs. */
  people: { name: string; revs: RevRow[] }[];
  /**
   * `people` is one person's days instead, oldest first. Each day plays from
   * its first Rev and runs on into the next, as one more Rev, so a day picked
   * on their calendar plays on through the days after it.
   */
  days?: boolean;
  /** Where to start. Defaults to the first unwatched Rev of the first person. */
  startName?: string;
  startIdentifier?: string;
  /** Opened from a qortal://APP/Torq/rev/… link: closing goes back Home. */
  fromLink?: boolean;
  /**
   * Picked on the All Revs grid: closing a Rev, or reaching the end, goes
   * back to the grid, and only the grid's own close leaves the Revs.
   */
  backToGrid?: boolean;
  /**
   * Open on the All Revs grid itself (the Rev mark on a post): the grid is
   * home from the start, and nothing plays until a Rev is picked.
   */
  openGrid?: boolean;
  /** Open the replies sheet straight away (from a reply notification). */
  openReplies?: boolean;
  /** With openReplies: the reply to scroll to and light up. */
  showReply?: string;
  /**
   * Open the replies or likes sheet straight away, such as from a tile's
   * counts; `focus` puts the cursor in the reply box.
   */
  openSheet?: { tab: 'replies' | 'likes'; focus?: boolean };
  /**
   * Screen point (client px) of the avatar that was tapped. The viewer grows
   * out of it and shrinks back into it on close.
   */
  origin?: { x: number; y: number };
  /**
   * Told of each Rev as it comes on, such as for a profile's calendar to
   * follow the days played, and be on the day it stopped on at the end.
   */
  onShow?: (row: RevRow) => void;
}

/** The centre of an element on screen, for RevViewerRequest.origin. */
export function revOriginOf(
  element: Element | null | undefined
): RevViewerRequest['origin'] {
  const box = element?.getBoundingClientRect();
  if (!box || (!box.width && !box.height)) return undefined;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Where a closing viewer shrinks to: the avatar it grew from, or, after
 * moving on to someone else, that person's bubble in the Home row if it is
 * on screen. Nowhere (it slides away) otherwise.
 */
export function revClosingPoint(
  name: string | undefined,
  startName: string | undefined,
  origin: RevViewerRequest['origin']
): RevViewerRequest['origin'] {
  if (!name || name === startName) return origin;
  const bubble = Array.from(
    document.querySelectorAll('[data-rev-bubble]')
  ).find((element) => element.getAttribute('data-rev-bubble') === name);
  return onScreen(revOriginOf(bubble));
}

/**
 * Where a closing viewer of someone's days shrinks to once it has played on
 * past the day it grew from: the day it stopped on (a dayKey), if their
 * calendar shows it. Nowhere (it slides away) otherwise.
 */
export function revDayClosingPoint(key: string): RevViewerRequest['origin'] {
  const day = Array.from(document.querySelectorAll('[data-rev-day]')).find(
    (element) => element.getAttribute('data-rev-day') === key
  );
  return onScreen(revOriginOf(day));
}

function onScreen(
  point: RevViewerRequest['origin']
): RevViewerRequest['origin'] {
  if (
    !point ||
    point.x < 0 ||
    point.y < 0 ||
    point.x > window.innerWidth ||
    point.y > window.innerHeight
  ) {
    return undefined;
  }
  return point;
}

export const revViewerAtom = atom<RevViewerRequest | null>(null);

/** Newly ready Revs from people you follow, for the "New Rev from" pop-up. */
export interface RevAnnouncement {
  name: string;
  identifier: string;
}

export const revAnnouncementsAtom = atom<RevAnnouncement[]>([]);
