import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import type { QortalMetadata } from 'qapp-core';
import {
  fetchRevReplies,
  publishRevReply,
  revReplyPrefix,
  type PublishRevReplyParams,
  type RevReply,
  type RevReplyTarget,
} from '../utils/revReplies';
import { searchQdnResources } from '../utils/qdnResourceSearch';
import { revPendingAtom } from '../state/global/revPending';

export interface RevReplyItem extends RevReply {
  /** Sent from here and still waiting for Hub. */
  pending?: boolean;
  /** A quick reaction waiting to be approved with the others (its id). */
  waiting?: string;
}

type RevKey = { name: string; identifier: string };
type Lists = Parameters<typeof searchQdnResources>[0];

const COUNT_LIMIT = 100;
const RELOAD_AFTER_MS = 30_000;

// Replies sent or deleted from this device, kept for the visit so a search
// the node hasn't caught up with yet doesn't undo them.
const sent = new Map<string, RevReply[]>();
const deleted = new Set<string>();
const loadedAt = new Map<string, number>();
// Tells open replies and counts when replies were sent from elsewhere.
const sentListeners = new Set<() => void>();
let sentVersion = 0;

function subscribeSent(listener: () => void) {
  sentListeners.add(listener);
  return () => {
    sentListeners.delete(listener);
  };
}

function sentSnapshot() {
  return sentVersion;
}

/** A reply published elsewhere (such as with a batch of reactions). */
export function rememberSentRevReply(reply: RevReply) {
  const list = sent.get(reply.revIdentifier) ?? [];
  if (list.some((item) => item.identifier === reply.identifier)) return;
  sent.set(reply.revIdentifier, [...list, reply]);
  sentVersion += 1;
  sentListeners.forEach((listener) => listener());
}

/** Forget everything kept for the visit. For tests. */
/**
 * Newest first, like comments under a video, so the list rests at its top,
 * where a downward drag puts the sheet away (the replies sheet and the
 * list beside the replies button). Replies still on their way
 * (sending, or waiting for approval) stay above the rest. Reversed first,
 * so of two sent at the same moment the later one is on top.
 */
export function newestFirst(replies: RevReplyItem[]): RevReplyItem[] {
  return [...replies]
    .reverse()
    .sort(
      (a, b) =>
        Number(Boolean(b.pending)) - Number(Boolean(a.pending)) ||
        b.createdAt - a.createdAt
    );
}

export function resetRevReplyCache() {
  sent.clear();
  deleted.clear();
  loadedAt.clear();
}

/**
 * Your quick reactions to one Rev that are waiting to be approved, shaped
 * as replies so they can sit at the end of the list.
 */
export function useWaitingRevReplies(
  revIdentifier: string,
  me: string | null | undefined
): RevReplyItem[] {
  const reactions = useAtomValue(revPendingAtom).reactions;
  return useMemo(
    () =>
      me
        ? reactions
            .filter((reaction) => reaction.revIdentifier === revIdentifier)
            .map((reaction) => ({
              name: me,
              identifier: `waiting-${reaction.id}`,
              revName: reaction.revName,
              revIdentifier: reaction.revIdentifier,
              text: reaction.emoji,
              createdAt: reaction.at,
              pending: true,
              waiting: reaction.id,
            }))
        : [],
    [reactions, revIdentifier, me]
  );
}

function merge(fetched: RevReply[], revIdentifier: string): RevReply[] {
  const byId = new Map<string, RevReply>();
  for (const reply of [...fetched, ...(sent.get(revIdentifier) ?? [])]) {
    if (!deleted.has(reply.identifier)) byId.set(reply.identifier, reply);
  }
  return [...byId.values()].sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Replies to one Rev. The count comes from one search as soon as the Rev
 * shows; the replies themselves are fetched only once `load` is true (the
 * sheet is open).
 */
export function useRevReplies(rev: RevKey | null, load: boolean) {
  const { auth, identifierOperations, lists } = useGlobal();
  const name = rev?.name ?? '';
  const identifier = rev?.identifier ?? '';
  const [count, setCount] = useState<number | null>(null);
  const [replies, setReplies] = useState<RevReplyItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const pendingCount = useRef(0);
  const current = useRef(identifier);
  current.current = identifier;
  const repliesRef = useRef(replies);
  repliesRef.current = replies;
  const sentChanges = useSyncExternalStore(subscribeSent, sentSnapshot);

  // A different Rev starts from scratch. A load still on its way for the
  // last one ends without a word, so it mustn't leave this one waiting.
  useEffect(() => {
    setCount(null);
    setReplies(null);
    setFailed(false);
    setLoading(false);
  }, [identifier]);

  useEffect(() => {
    if (!identifier || !identifierOperations) return;
    let alive = true;
    void (async () => {
      try {
        const prefix = await revReplyPrefix(identifierOperations, identifier);
        const rows = await searchQdnResources(lists as unknown as Lists, {
          service: 'DOCUMENT',
          identifier: prefix,
          prefix: true,
          mode: 'ALL',
          limit: COUNT_LIMIT,
        });
        if (!alive) return;
        const found = new Set(
          rows
            .map((row) => (row as { identifier?: string }).identifier)
            .filter(
              (id): id is string => typeof id === 'string' && !deleted.has(id)
            )
        );
        for (const reply of sent.get(identifier) ?? []) {
          if (!deleted.has(reply.identifier)) found.add(reply.identifier);
        }
        setCount(found.size);
      } catch {
        // The count is a nicety; the sheet still loads.
      }
    })();
    return () => {
      alive = false;
    };
  }, [identifier, identifierOperations, lists, sentChanges]);

  // Replies sent from elsewhere join a list that is already open.
  useEffect(() => {
    if (!sentChanges || !identifier) return;
    setReplies((previous) =>
      previous
        ? [
            ...merge(
              previous.filter((reply) => !reply.pending),
              identifier
            ),
            ...previous.filter((reply) => reply.pending),
          ]
        : previous
    );
  }, [sentChanges, identifier]);

  const reload = useCallback(async () => {
    if (!name || !identifier || !identifierOperations) return;
    setLoading(true);
    setFailed(false);
    try {
      const last = loadedAt.get(identifier) ?? 0;
      const fetched = await fetchRevReplies(
        lists as unknown as Lists,
        identifierOperations,
        { name, identifier },
        { fresh: Date.now() - last > RELOAD_AFTER_MS }
      );
      loadedAt.set(identifier, Date.now());
      if (current.current !== identifier) return;
      const merged = merge(fetched, identifier);
      setReplies((previous) => [
        ...merged,
        // Replies still on their way to Hub stay at the end.
        ...(previous ?? []).filter((reply) => reply.pending),
      ]);
      setCount(merged.length);
    } catch {
      if (current.current === identifier) setFailed(true);
    } finally {
      if (current.current === identifier) setLoading(false);
    }
  }, [name, identifier, identifierOperations, lists]);

  useEffect(() => {
    if (load && replies === null && !loading && !failed) void reload();
  }, [load, replies, loading, failed, reload]);

  /**
   * Sends a reply, to the Rev or to one of its replies. Throws if it
   * couldn't be published, so the text stays.
   */
  const send = useCallback(
    async (text: string, replyTo?: RevReplyTarget) => {
      if (!auth?.name) throw new Error('A Qortal name is required to reply');
      if (!name || !identifier) return;
      const revIdentifier = identifier;
      // The list never loaded (it failed): once this is sent, load it, so
      // the others' replies show with it instead of this one alone.
      const unloaded = repliesRef.current === null;
      const placeholder: RevReplyItem = {
        name: auth.name,
        identifier: `pending-${++pendingCount.current}`,
        revName: name,
        revIdentifier,
        text: text.trim(),
        createdAt: Date.now(),
        pending: true,
        ...(replyTo && { replyTo }),
      };
      setReplies((previous) => [...(previous ?? []), placeholder]);
      try {
        const reply = await publishRevReply({
          userName: auth.name,
          identifierOperations:
            identifierOperations as unknown as PublishRevReplyParams['identifierOperations'],
          rev: { name, identifier: revIdentifier },
          text,
          replyTo,
        });
        sent.set(revIdentifier, [...(sent.get(revIdentifier) ?? []), reply]);
        if (current.current !== revIdentifier) return;
        setReplies((previous) =>
          (previous ?? []).map((item) =>
            item.identifier === placeholder.identifier ? reply : item
          )
        );
        setCount((value) => (value ?? 0) + 1);
        if (unloaded) void reload();
      } catch (error) {
        if (current.current === revIdentifier) {
          setReplies((previous) => {
            const rest = (previous ?? []).filter(
              (item) => item.identifier !== placeholder.identifier
            );
            // Still not loaded: the sheet keeps saying so.
            return unloaded && !rest.length ? null : rest;
          });
        }
        throw error;
      }
    },
    [auth?.name, name, identifier, identifierOperations, reload]
  );

  /** Deletes one of your own replies from QDN. */
  const remove = useCallback(
    async (reply: RevReply) => {
      await lists.deleteResource([
        {
          name: reply.name,
          service: 'DOCUMENT',
          identifier: reply.identifier,
        } as unknown as QortalMetadata,
      ]);
      deleted.add(reply.identifier);
      if (current.current !== reply.revIdentifier) return;
      setReplies((previous) =>
        (previous ?? []).filter((item) => item.identifier !== reply.identifier)
      );
      setCount((value) => (value ? value - 1 : 0));
    },
    [lists]
  );

  return { count, replies, loading, failed, reload, send, remove };
}

/**
 * Replies to a row of Revs on the All Revs grid, all together, fetched once
 * `load` is true (the row is in view). A reply sent from here joins the
 * replies kept for the visit, so the Rev's own list shows it too.
 */
export function useRevRowReplies(revs: RevKey[], load: boolean) {
  const { auth, identifierOperations, lists } = useGlobal();
  const key = revs.map((rev) => rev.identifier).join('\n');
  const revsRef = useRef(revs);
  revsRef.current = revs;
  const keyRef = useRef(key);
  keyRef.current = key;
  const [fetched, setFetched] = useState<Record<string, RevReply[]> | null>(
    null
  );
  const [sending, setSending] = useState<RevReplyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const pendingCount = useRef(0);
  const sentChanges = useSyncExternalStore(subscribeSent, sentSnapshot);

  useEffect(() => {
    setFetched(null);
    setFailed(false);
    setLoading(false);
  }, [key]);

  const reload = useCallback(async () => {
    if (!key || !identifierOperations) return;
    const startedFor = key;
    setLoading(true);
    setFailed(false);
    const results = await Promise.allSettled(
      revsRef.current.map(async (rev) => {
        const last = loadedAt.get(rev.identifier) ?? 0;
        const replies = await fetchRevReplies(
          lists as unknown as Lists,
          identifierOperations,
          rev,
          { fresh: Date.now() - last > RELOAD_AFTER_MS }
        );
        loadedAt.set(rev.identifier, Date.now());
        return [rev.identifier, replies] as const;
      })
    );
    if (keyRef.current !== startedFor) return;
    const found = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : []
    );
    // Some Revs' replies are better than none; all failing says so.
    if (!found.length) setFailed(true);
    else setFetched(Object.fromEntries(found));
    setLoading(false);
  }, [key, identifierOperations, lists]);

  useEffect(() => {
    if (load && fetched === null && !loading && !failed) void reload();
  }, [load, fetched, loading, failed, reload]);

  const replies = useMemo<RevReplyItem[] | null>(() => {
    if (!fetched && !failed) return null;
    const merged = revsRef.current.flatMap((rev) =>
      merge(fetched?.[rev.identifier] ?? [], rev.identifier)
    );
    return newestFirst([...merged, ...sending]);
    // The replies kept for the visit change with sentChanges; key stands
    // for the Revs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetched, failed, sending, sentChanges, key]);

  /**
   * Sends a reply to one of the row's Revs, or to one of its replies.
   * Throws if it couldn't be.
   */
  const send = useCallback(
    async (rev: RevKey, text: string, replyTo?: RevReplyTarget) => {
      if (!auth?.name) throw new Error('A Qortal name is required to reply');
      const placeholder: RevReplyItem = {
        name: auth.name,
        identifier: `pending-row-${++pendingCount.current}`,
        revName: rev.name,
        revIdentifier: rev.identifier,
        text: text.trim(),
        createdAt: Date.now(),
        pending: true,
        ...(replyTo && { replyTo }),
      };
      setSending((previous) => [...previous, placeholder]);
      try {
        const reply = await publishRevReply({
          userName: auth.name,
          identifierOperations:
            identifierOperations as unknown as PublishRevReplyParams['identifierOperations'],
          rev,
          text,
          replyTo,
        });
        rememberSentRevReply(reply);
      } finally {
        setSending((previous) =>
          previous.filter((item) => item.identifier !== placeholder.identifier)
        );
      }
    },
    [auth?.name, identifierOperations]
  );

  return { replies, loading, failed, reload, send };
}
