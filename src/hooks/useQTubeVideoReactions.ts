import { useCallback, useEffect, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  forgetQTubeVideoStats,
  loadQTubeVideoStats,
  publishQTubeLike,
  sendQTubeSuperLike,
  type QTubeSuperLikeStage,
  type QTubeVideoStats,
} from '../utils/qtubeStats';
import {
  unfinishedQTubeKey,
  unfinishedQTubeSuperLikesAtom,
  withoutKey,
} from '../state/global/superLikes';
import { showFailure } from '../utils/showFailure';
import { isHubDecline } from '../utils/hubDecline';
import { recordError } from '../utils/errorLog';

export const NO_QTUBE_STATS: QTubeVideoStats = {
  likes: 0,
  likers: [],
  likesCapped: false,
  superLikes: 0,
  superLikeQort: 0,
  superLikers: [],
  viewerLiked: false,
  likeIdentifier: '',
};

export const QTUBE_PREVIEW_HINT = 'Works once the post is published';

/**
 * A Q-Tube video's likes and SuperLikes, read and written the way Q-Tube
 * does: for its card's pills, and for a post that carries the video's
 * conversation. A payment that went out without its SuperLike is kept on
 * this device, and the dialog then only finishes it with that same payment.
 * An empty channel loads nothing.
 */
export function useQTubeVideoReactions({
  channel,
  metadataIdentifier,
  visible,
  preview = false,
  onSuperLikeDone,
}: {
  channel: string;
  metadataIdentifier: string;
  /** False until the video is near the screen: loads nothing before. */
  visible: boolean;
  /** In the composer: the counts as they stand, nothing to press. */
  preview?: boolean;
  /** The SuperLike dialog closed: sent, or not. */
  onSuperLikeDone?: (sent: boolean) => void;
}) {
  const { auth } = useGlobal();
  const viewer = (auth as { name?: string } | null)?.name || '';
  const [stats, setStats] = useState<QTubeVideoStats | null>(null);
  const [liking, setLiking] = useState(false);
  const [superLikeOpen, setSuperLikeOpen] = useState(false);
  const [unfinishedAll, setUnfinishedAll] = useAtom(
    unfinishedQTubeSuperLikesAtom
  );
  const unfinishedKey = viewer
    ? unfinishedQTubeKey(viewer, channel, metadataIdentifier)
    : '';
  const unfinished = unfinishedKey ? unfinishedAll[unfinishedKey] : undefined;
  const doneRef = useRef(onSuperLikeDone);
  doneRef.current = onSuperLikeDone;

  const reload = useCallback(
    (fresh = false) => {
      if (!channel || !metadataIdentifier) return Promise.resolve();
      if (fresh) forgetQTubeVideoStats(channel, metadataIdentifier);
      return loadQTubeVideoStats(channel, metadataIdentifier, viewer).then(
        setStats,
        () => setStats((current) => current ?? NO_QTUBE_STATS)
      );
    },
    [channel, metadataIdentifier, viewer]
  );

  useEffect(() => {
    setStats(null);
  }, [channel, metadataIdentifier]);

  useEffect(() => {
    if (!visible || !channel || !metadataIdentifier) return;
    void reload();
  }, [channel, metadataIdentifier, reload, visible]);

  // A video not published yet has nothing to count.
  const shownStats = stats ?? (metadataIdentifier ? null : NO_QTUBE_STATS);

  const ownVideo =
    Boolean(viewer) && viewer.toLowerCase() === channel.toLowerCase();
  const likeBlocked = preview
    ? QTUBE_PREVIEW_HINT
    : !viewer
      ? 'Sign in with a Qortal name to like on Q-Tube'
      : ownVideo
        ? 'This is your video'
        : !stats?.likeIdentifier
          ? 'Likes are still loading'
          : '';

  const toggleLike = async () => {
    if (!stats || liking || likeBlocked) return;
    const before = stats;
    const liked = !before.viewerLiked;
    setStats({
      ...before,
      viewerLiked: liked,
      likes: Math.max(0, before.likes + (liked ? 1 : -1)),
      likers: liked
        ? [viewer, ...before.likers.filter((name) => name !== viewer)]
        : before.likers.filter((name) => name !== viewer),
    });
    setLiking(true);
    try {
      await publishQTubeLike(viewer, before.likeIdentifier, liked);
      forgetQTubeVideoStats(channel, metadataIdentifier);
      showSuccess(liked ? 'Liked on Q-Tube' : 'Like removed');
    } catch (error) {
      setStats(before);
      showFailure(error, "Couldn't save your like. Try again.", 'Q-Tube like');
    } finally {
      setLiking(false);
    }
  };

  const openSuperLike = () => {
    if (preview) return;
    if (!viewer) {
      showError('Sign in with a Qortal name to SuperLike.');
      return;
    }
    setSuperLikeOpen(true);
  };

  const sendSuperLike = async (
    amount: number,
    comment: string,
    onStage: (stage: QTubeSuperLikeStage) => void
  ) => {
    const key = unfinishedKey;
    const paid = unfinished
      ? {
          signature: unfinished.signature,
          amount: unfinished.amount,
          paidAt: unfinished.paidAt,
        }
      : null;
    let reached: QTubeSuperLikeStage | null = paid ? 'publishing' : null;
    const sentAmount = paid ? paid.amount : amount;
    try {
      await sendQTubeSuperLike(
        {
          viewer,
          channel,
          metadataIdentifier,
          amount: sentAmount,
          comment,
          paid,
        },
        {
          onStage: (stage) => {
            reached = stage;
            onStage(stage);
          },
          // Kept the moment the QORT goes, before Hub asks for the comment.
          onPaid: (payment) =>
            setUnfinishedAll((current) => ({
              ...current,
              [key]: {
                viewer,
                channel,
                metadataIdentifier,
                signature: payment.signature,
                amount: payment.amount,
                comment,
                paidAt: payment.paidAt,
              },
            })),
        }
      );
      setUnfinishedAll((current) => withoutKey(current, key));
      setSuperLikeOpen(false);
      showSuccess(`SuperLike sent to ${channel}`);
      // The payment needs a moment on chain before Q-Tube's check sees it.
      setStats((current) =>
        current
          ? {
              ...current,
              superLikes: current.superLikes + 1,
              superLikeQort: current.superLikeQort + sentAmount,
              superLikers: [
                {
                  name: viewer,
                  identifier: '',
                  amount: sentAmount,
                  created: Date.now(),
                  message: comment.trim(),
                },
                ...current.superLikers,
              ],
            }
          : current
      );
      window.setTimeout(() => void reload(true), 20_000);
      doneRef.current?.(true);
    } catch (error) {
      if (reached === 'publishing') {
        // Paid, so it's said even after a decline: the next try only publishes.
        if (!isHubDecline(error)) recordError(error, 'Q-Tube SuperLike');
        // The message as typed goes with the finished one.
        setUnfinishedAll((current) =>
          current[key]
            ? { ...current, [key]: { ...current[key], comment } }
            : current
        );
        showError(
          `The QORT reached ${channel}, but the SuperLike wasn’t published. Press Finish SuperLike to try again.`
        );
      } else {
        showFailure(
          error,
          "The SuperLike wasn't sent. Try again.",
          'Q-Tube SuperLike'
        );
      }
    }
  };

  return {
    viewer,
    stats,
    shownStats,
    ownVideo,
    likeBlocked,
    liking,
    toggleLike,
    unfinished,
    openSuperLike,
    /** Props for QTubeSuperLikeDialog, which needs only the video's title. */
    superLikeDialog: {
      open: superLikeOpen,
      channel,
      unfinished,
      onClose: () => {
        setSuperLikeOpen(false);
        doneRef.current?.(false);
      },
      onSend: sendSuperLike,
      onForget: () =>
        setUnfinishedAll((current) => withoutKey(current, unfinishedKey)),
    },
  };
}
