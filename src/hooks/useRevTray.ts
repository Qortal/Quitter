import { useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useGlobal } from 'qapp-core';
import { REV_ACTIVE_WINDOW_MS, REV_MAX_ACTIVE } from '../constants/revs';
import { useFollowedNamesDB } from './useFollowingListDB';
import { hiddenUsersAtom, revsHiddenAtom } from '../state/global/settings';
import {
  revAnnouncementsAtom,
  revTrayEntriesAtom,
  type RevTrayEntry,
} from '../state/global/revs';
import { chunkFollowedNames } from '../utils/homeFeedSources';
import { isHiddenUser } from '../utils/contentFilters';
import { isMobileGoClient } from '../utils/qdnMemoryCache';
import { revRowsNewestAt, sortRevRows } from '../utils/revOrder';
import { searchRevRows, type RevRow } from '../utils/revQdn';
import {
  cancelAllRevDownloads,
  prepareRev,
  revGaveUp,
  type ReadyRev,
} from '../utils/revReadiness';
import { activeRevsByName } from '../utils/revTray';
import { afterStartup } from '../utils/startupSettled';

const POLL_MS = 60_000;
const POLL_MS_GO = 120_000;
/** People you don't follow whose Revs are fetched ahead, newest first. */
const OTHERS_FETCHED_AHEAD = 12;
/** Revs posted this long before Torq opened still count as new. */
const ANNOUNCE_GRACE_MS = 2 * 60_000;

const refreshListeners = new Set<() => void>();

/** Look for Revs now, such as right after posting one. */
export function refreshRevTray() {
  refreshListeners.forEach((listener) => listener());
}

interface Person {
  name: string;
  revs: RevRow[];
  own: boolean;
  followed: boolean;
  newestAt: number;
}

/**
 * Finds Revs from the last 7 days and fetches them in full in the
 * background. A person joins the top bar only once every one of their
 * Revs is on this node, so a tap plays at once. Mounted once, in Layout.
 */
export function useRevTray() {
  const { auth, lists, identifierOperations } = useGlobal();
  const revsHidden = useAtomValue(revsHiddenAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const fetchFollowedNames = useFollowedNamesDB();
  const setEntries = useSetAtom(revTrayEntriesAtom);
  const setAnnouncements = useSetAtom(revAnnouncementsAtom);

  // Read through refs, so a changed list or helper does not restart the loop.
  const listsRef = useRef(lists);
  listsRef.current = lists;
  const operationsRef = useRef(identifierOperations);
  operationsRef.current = identifierOperations;
  const hiddenRef = useRef(hiddenUsers);
  hiddenRef.current = hiddenUsers;
  const followedRef = useRef(fetchFollowedNames);
  followedRef.current = fetchFollowedNames;
  // Set while the loop runs: takes newly hidden people out of the top bar.
  const dropHiddenRef = useRef<(() => void) | null>(null);

  const me = auth?.name || '';
  const ready = Boolean(me && identifierOperations && lists);

  useEffect(() => {
    // Each start begins empty: another account's Revs must not show as
    // yours, or linger, until the first check is done.
    setEntries([]);
    setAnnouncements([]);
    if (!ready || revsHidden) return;

    let cancelled = false;
    let timer: number | undefined;
    let cycleId = 0;
    const startedAt = Date.now();
    const shown = new Map<string, RevTrayEntry>();
    const announced = new Set<string>();
    const latestCycle = new Map<string, number>();

    const publish = () => {
      if (!cancelled) setEntries([...shown.values()]);
    };

    const isHidden = (name: string) =>
      name !== me && isHiddenUser(name, hiddenRef.current);

    dropHiddenRef.current = () => {
      const before = shown.size;
      for (const name of [...shown.keys()]) {
        if (isHidden(name)) shown.delete(name);
      }
      if (shown.size !== before) publish();
    };

    const settle = (
      person: Person,
      cycle: number,
      results: (ReadyRev | null)[]
    ) => {
      // A later check already has newer news about this person, or they
      // were hidden while their Revs came down.
      if (
        cancelled ||
        latestCycle.get(person.name) !== cycle ||
        isHidden(person.name)
      ) {
        return;
      }
      const ready = results.filter((rev): rev is ReadyRev => Boolean(rev));
      const stillComing = person.revs.some(
        (row, index) => !results[index] && !revGaveUp(row.identifier)
      );
      const current = shown.get(person.name);
      // A newcomer shows once all of their Revs are in. Someone already
      // showing gains each new Rev as soon as it is ready.
      if (!ready.length || (!current && stillComing)) return;

      // The rows this search found, not the ones the download cache kept: a
      // Rev opened from a link first is cached without its time or place.
      const revs = sortRevRows(
        person.revs.filter((_, index) => Boolean(results[index])),
        'oldest'
      );
      if (person.followed && !person.own) {
        const fresh = revs.filter(
          (row) =>
            row.created >= startedAt - ANNOUNCE_GRACE_MS &&
            !announced.has(row.identifier) &&
            !current?.revs.some((rev) => rev.identifier === row.identifier)
        );
        fresh.forEach((row) => announced.add(row.identifier));
        if (fresh.length) {
          setAnnouncements((list) => [
            ...list,
            ...fresh.map((row) => ({
              name: row.name,
              identifier: row.identifier,
            })),
          ]);
        }
      }
      shown.set(person.name, {
        name: person.name,
        revs,
        newestAt: revRowsNewestAt(revs),
        followed: person.followed,
        own: person.own,
      });
      publish();
    };

    const check = async () => {
      // qapp-core's lists take its own search type; Torq's wrapper is looser.
      const lists = listsRef.current as unknown as Parameters<
        typeof searchRevRows
      >[0];
      const operations = operationsRef.current;
      if (!lists || !operations) return;
      const cycle = ++cycleId;
      const followed = await followedRef.current().catch(() => []);
      const followedSet = new Set(followed);
      const after = Date.now() - REV_ACTIVE_WINDOW_MS;
      const searches = [
        searchRevRows(lists, operations, {
          name: me,
          after,
          limit: REV_MAX_ACTIVE,
          fresh: true,
        }),
        searchRevRows(lists, operations, { after, fresh: true }),
        ...chunkFollowedNames(followed).map((names) =>
          searchRevRows(lists, operations, { names, after, fresh: true })
        ),
      ];
      const rows = (await Promise.allSettled(searches)).flatMap((result) =>
        result.status === 'fulfilled' ? result.value : []
      );
      if (cancelled) return;

      const byName = activeRevsByName(rows);
      for (const name of [...byName.keys()]) {
        if (isHidden(name)) byName.delete(name);
      }

      // Revs that expired or were deleted leave; so do people with none left.
      let changed = false;
      for (const [name, entry] of [...shown]) {
        const active = byName.get(name) ?? [];
        const kept = entry.revs.filter((rev) =>
          active.some((row) => row.identifier === rev.identifier)
        );
        if (kept.length === entry.revs.length) continue;
        changed = true;
        if (kept.length) {
          shown.set(name, {
            ...entry,
            revs: kept,
            newestAt: revRowsNewestAt(kept),
          });
        } else {
          shown.delete(name);
        }
      }
      if (changed) publish();

      const people: Person[] = [...byName].map(([name, revs]) => ({
        name,
        revs,
        own: name === me,
        followed: followedSet.has(name),
        newestAt: revRowsNewestAt(revs),
      }));
      const newest = (a: Person, b: Person) => b.newestAt - a.newestAt;
      const queue = [
        ...people.filter((person) => person.own),
        ...people
          .filter((person) => !person.own && person.followed)
          .sort(newest),
        ...people
          .filter((person) => !person.own && !person.followed)
          .sort(newest)
          .slice(0, OTHERS_FETCHED_AHEAD),
      ];
      for (const person of queue) {
        latestCycle.set(person.name, cycle);
        // Not awaited: one slow video must not hold up the next check.
        void Promise.all(person.revs.map((row) => prepareRev(row))).then(
          (results) => settle(person, cycle, results)
        );
      }
    };

    const loop = async () => {
      window.clearTimeout(timer);
      if (!document.hidden) {
        try {
          await check();
        } catch (error) {
          console.warn('Could not check for Revs', error);
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(
          loop,
          isMobileGoClient() ? POLL_MS_GO : POLL_MS
        );
      }
    };

    // The first check, and the Revs it fetches in full, wait until the
    // open's first page of posts is in.
    const cancelFirst = afterStartup(() => void loop());
    const refresh = () => {
      cancelFirst();
      void loop();
    };
    refreshListeners.add(refresh);
    return () => {
      cancelled = true;
      cancelFirst();
      window.clearTimeout(timer);
      refreshListeners.delete(refresh);
      dropHiddenRef.current = null;
      // Revs were turned off, or another account took over: nothing keeps
      // downloading for a top bar that is gone.
      cancelAllRevDownloads();
    };
  }, [me, ready, revsHidden, setEntries, setAnnouncements]);

  // Hiding someone takes them out of the top bar at once, not at the next
  // check.
  useEffect(() => {
    dropHiddenRef.current?.();
  }, [hiddenUsers]);
}
