import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { EnumCollisionStrength, useGlobal, usePublish } from 'qapp-core';
import { publishReply } from '../utils/postQdn';
import {
  addOptimisticReply,
  confirmOptimisticReply,
  createOptimisticReply,
  optimisticRepliesAtom,
  removeOptimisticReply,
} from '../state/global/optimisticReplies';
import { cachedHashString } from '../utils/qdnResourceSearch';
import { useAtomEntry } from './useAtomEntry';
import { feedCountsReady } from '../utils/feedCounts';
import {
  groupSuperLikers,
  loadPostSuperLikes,
  loadSuperLikeMessage,
  mergeSuperLikes,
  peekPostSuperLikes,
  buildSuperLikeResource,
  publishSuperLike,
  sendSuperLikePayment,
  superLikePublished,
  SUPER_LIKE_WINDOW_MS,
  type HashFn,
  type SuperLiker,
  type SuperLikeRecord,
} from '../utils/superLikes';
import {
  addOwnSuperLike,
  dropOwnSuperLike,
  ownSuperLikesAtom,
  superLikeBurstAtom,
  unfinishedSuperLikesAtom,
  type UnfinishedSuperLike,
} from '../state/global/superLikes';
import { FriendlyError } from '../utils/friendlyError';
import { loadQTubeSuperLikeMessage } from '../utils/qtubeStats';
import { SUPER_LIKE_BASE } from '../constants/qdn';

/** The identifier hash SuperLikes are named with (the one likes use). */
export function useSuperLikeHash(): HashFn | null {
  const { identifierOperations } = useGlobal();
  return useMemo(() => {
    if (!identifierOperations) return null;
    return (value: string) =>
      cachedHashString(
        identifierOperations as unknown as Parameters<
          typeof cachedHashString
        >[0],
        value,
        EnumCollisionStrength.HIGH
      );
  }, [identifierOperations]);
}

export interface UseSuperLikesResult {
  /** One per person, the most recent first. */
  supporters: SuperLiker[];
  /** QORT in all. */
  total: number;
  /** Whether the viewer has SuperLiked this post. */
  viewerSuperLiked: boolean;
  loaded: boolean;
}

/** SuperLikes on a post, your own showing as soon as you send them. */
export function useSuperLikes(
  postId: string,
  author: string,
  enabled: boolean
): UseSuperLikesResult {
  const { auth } = useGlobal();
  const viewer = auth?.name || '';
  const hash = useSuperLikeHash();
  const own = useAtomEntry(ownSuperLikesAtom, postId);
  const [shownPost, setShownPost] = useState(postId);
  const [remote, setRemote] = useState<SuperLikeRecord[]>(
    () => peekPostSuperLikes(postId) ?? []
  );
  const [loaded, setLoaded] = useState(() =>
    Boolean(peekPostSuperLikes(postId))
  );

  if (shownPost !== postId) {
    setShownPost(postId);
    setRemote(peekPostSuperLikes(postId) ?? []);
    setLoaded(Boolean(peekPostSuperLikes(postId)));
  }

  useEffect(() => {
    if (!enabled || !postId || !author || !hash) return;
    let cancelled = false;
    void (async () => {
      // The feed may be finding every loaded post's SuperLikes in one search.
      await feedCountsReady();
      const records = await loadPostSuperLikes(postId, author, hash);
      if (cancelled) return;
      setRemote(records);
      setLoaded(true);
    })().catch((error) => {
      console.error('Error loading SuperLikes:', error);
      if (!cancelled) setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, postId, author, hash]);

  return useMemo(() => {
    const supporters = groupSuperLikers(mergeSuperLikes(remote, own));
    const viewerKey = viewer.toLowerCase();
    return {
      supporters,
      total: supporters.reduce((sum, liker) => sum + liker.total, 0),
      viewerSuperLiked: Boolean(
        viewerKey &&
          supporters.some((liker) => liker.name.toLowerCase() === viewerKey)
      ),
      loaded,
    };
  }, [remote, own, viewer, loaded]);
}

/**
 * The messages SuperLikes were sent with, read once `enabled`: undefined
 * while one loads, '' when it had none. Your own are known already.
 */
export function useSuperLikeMessages(
  records: SuperLikeRecord[],
  enabled: boolean
) {
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  const key = records.map((record) => record.identifier).join('\n');
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    for (const record of records) {
      if (record.message != null || record.identifier.startsWith('pending-')) {
        continue;
      }
      // A Q-Tube SuperLike, counted with a post that carries its video.
      const load = record.identifier.startsWith(SUPER_LIKE_BASE)
        ? loadQTubeSuperLikeMessage
        : loadSuperLikeMessage;
      load(record.name, record.identifier).then(
        (message) => {
          if (alive) {
            setLoaded((current) => ({
              ...current,
              [record.identifier]: message,
            }));
          }
        },
        () => {
          if (alive) {
            setLoaded((current) => ({ ...current, [record.identifier]: '' }));
          }
        }
      );
    }
    return () => {
      alive = false;
    };
    // The identifiers say everything the records do here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return (record: SuperLikeRecord): string | undefined =>
    record.message ?? loaded[record.identifier];
}

const SHINE_MS = 1400;

/** True for a moment after a SuperLike lands on this post, to light it up. */
export function useSuperLikeShine(postId: string): boolean {
  const burst = useAtomEntry(superLikeBurstAtom, postId) ?? 0;
  const seen = useRef(burst);
  const [shine, setShine] = useState(false);
  useEffect(() => {
    if (burst === seen.current) return;
    seen.current = burst;
    setShine(true);
    const timer = window.setTimeout(() => setShine(false), SHINE_MS);
    return () => window.clearTimeout(timer);
  }, [burst]);
  return shine;
}

export type SuperLikeStage = 'paying' | 'publishing';

export interface SendSuperLikeInput {
  postId: string;
  author: string;
  /**
   * Post the message as a reply too (the default). Not for a Rev: its
   * message stays in the SuperLike's own document.
   */
  asReply?: boolean;
  amount: number;
  emoji: string;
  message: string;
}

/**
 * A paid SuperLike still waiting to be published by this viewer. It stays
 * until it is published or the viewer lets it go: even once too late to
 * count, pressing SuperLike again must never pay again by itself.
 */
export function usableUnfinished(
  unfinished: UnfinishedSuperLike | undefined,
  viewer?: string | null
): UnfinishedSuperLike | undefined {
  if (!unfinished) return undefined;
  if (
    viewer &&
    unfinished.viewer &&
    unfinished.viewer.toLowerCase() !== viewer.toLowerCase()
  ) {
    return undefined;
  }
  return unfinished;
}

/** Whether a SuperLike paid then still counts if published now. */
export function unfinishedStillCounts(
  unfinished: Pick<UnfinishedSuperLike, 'paidAt'>,
  now = Date.now()
): boolean {
  // Leave a minute for Hub's approval, so it lands inside the window.
  return now - unfinished.paidAt < SUPER_LIKE_WINDOW_MS - 60_000;
}

// Posts with a SuperLike still waiting for Hub. The dialog can be closed
// while Hub asks, so a second send for the post must wait, or it pays twice.
const sendingSuperLikes = new Set<string>();

/**
 * Pay, then publish. Your SuperLike shows on the post the moment Hub accepts
 * the payment. If the second request fails, the payment is kept so the next
 * try only publishes.
 */
export function useSendSuperLike() {
  const { auth } = useGlobal();
  const hash = useSuperLikeHash();
  const setOwn = useSetAtom(ownSuperLikesAtom);
  const setBursts = useSetAtom(superLikeBurstAtom);
  const unfinishedByPost = useAtomValue(unfinishedSuperLikesAtom);
  const setUnfinished = useSetAtom(unfinishedSuperLikesAtom);

  const { identifierOperations, lists } = useGlobal();
  const { publishMultipleResources } = usePublish();
  const setOptimisticReplies = useSetAtom(optimisticRepliesAtom);

  /**
   * A message is also a reply to the post, so it can be replied to, liked
   * and counted like any other. The SuperLike's document goes out with it,
   * in the same approval. The reply leaves out the marker that notifies the
   * author of replies: the SuperLike notification already shows the message.
   */
  const publishWithReply = useCallback(
    async (details: Parameters<typeof buildSuperLikeResource>[0]) => {
      const { resource, record } = await buildSuperLikeResource(details);
      const tag = {
        signature: record.signature,
        emoji: record.emoji,
        ...(record.amount != null ? { amount: record.amount } : {}),
        identifier: record.identifier,
      };
      const optimistic = createOptimisticReply({
        parentId: details.postId,
        parentName: details.author,
        userName: details.viewer,
        text: record.message || '',
        superLike: tag,
      });
      setOptimisticReplies((list) => addOptimisticReply(list, optimistic));
      try {
        const replyId = await publishReply({
          text: record.message || '',
          media: [],
          identifierOperations,
          addNewResources: lists.addNewResources,
          userName: details.viewer,
          replyToPostIdentifier: details.postId,
          replyToPostName: details.author,
          publishMultipleResources,
          extraData: { superLike: tag },
          notifyParent: false,
          alsoPublish: [resource],
        });
        setOptimisticReplies((list) =>
          confirmOptimisticReply(list, optimistic.id, replyId)
        );
      } catch (error) {
        setOptimisticReplies((list) =>
          removeOptimisticReply(list, optimistic.id)
        );
        throw error;
      }
      superLikePublished(record);
      return record;
    },
    [
      identifierOperations,
      lists,
      publishMultipleResources,
      setOptimisticReplies,
    ]
  );

  const forgetUnfinished = useCallback(
    (postId: string) =>
      setUnfinished((current) => {
        if (!current[postId]) return current;
        const next = { ...current };
        delete next[postId];
        return next;
      }),
    [setUnfinished]
  );

  const sendNow = useCallback(
    async (
      input: SendSuperLikeInput,
      onStage?: (stage: SuperLikeStage) => void
    ): Promise<SuperLikeRecord> => {
      const viewer = auth?.name;
      if (!viewer)
        throw new FriendlyError('Sign in with a Qortal name to SuperLike.');
      if (!hash) throw new FriendlyError('Torq is still starting. Try again.');
      if (viewer.toLowerCase() === input.author.toLowerCase()) {
        throw new FriendlyError("You can't SuperLike your own post.");
      }

      const unfinished = usableUnfinished(
        unfinishedByPost[input.postId],
        viewer
      );
      let signature = unfinished?.signature;
      let amount = unfinished?.amount ?? input.amount;
      if (!signature) {
        onStage?.('paying');
        signature = await sendSuperLikePayment({
          author: input.author,
          amount: input.amount,
        });
        amount = Math.floor(input.amount);
        const paid: UnfinishedSuperLike = {
          postId: input.postId,
          author: input.author,
          signature,
          amount,
          emoji: input.emoji,
          message: input.message,
          paidAt: Date.now(),
          viewer,
        };
        setUnfinished((current) => ({ ...current, [input.postId]: paid }));
      }

      const shown: SuperLikeRecord = {
        name: viewer,
        identifier: `pending-${signature}`,
        postId: input.postId,
        author: input.author,
        signature,
        emoji: input.emoji,
        created: Date.now(),
        amount,
        message: input.message.trim(),
        pending: true,
      };
      setOwn((current) => addOwnSuperLike(current, shown));
      setBursts((current) => ({
        ...current,
        [input.postId]: (current[input.postId] ?? 0) + 1,
      }));

      onStage?.('publishing');
      const details = {
        viewer,
        postId: input.postId,
        author: input.author,
        signature,
        amount,
        emoji: input.emoji,
        message: input.message,
        hash,
      };
      try {
        const record =
          input.message.trim() && input.asReply !== false
            ? await publishWithReply(details)
            : await publishSuperLike(details);
        setOwn((current) =>
          addOwnSuperLike(current, { ...record, created: shown.created })
        );
        forgetUnfinished(input.postId);
        return record;
      } catch (error) {
        setOwn((current) => dropOwnSuperLike(current, input.postId, signature));
        throw error;
      }
    },
    [
      auth?.name,
      forgetUnfinished,
      hash,
      publishWithReply,
      setBursts,
      setOwn,
      setUnfinished,
      unfinishedByPost,
    ]
  );

  const send = useCallback(
    async (
      input: SendSuperLikeInput,
      onStage?: (stage: SuperLikeStage) => void
    ): Promise<SuperLikeRecord> => {
      if (sendingSuperLikes.has(input.postId)) {
        throw new FriendlyError(
          'Your last SuperLike on this post is still waiting for Hub. Approve or decline it there first.'
        );
      }
      sendingSuperLikes.add(input.postId);
      try {
        return await sendNow(input, onStage);
      } finally {
        sendingSuperLikes.delete(input.postId);
      }
    },
    [sendNow]
  );

  return { send, unfinishedByPost, forgetUnfinished };
}
