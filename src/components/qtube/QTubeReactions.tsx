import { useCallback, useEffect, useState } from 'react';
import { Box, CircularProgress, Skeleton } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import ThumbUpRoundedIcon from '@mui/icons-material/ThumbUpRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { useAtom } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import {
  forgetQTubeVideoStats,
  formatQort,
  loadQTubeVideoStats,
  publishQTubeLike,
  sendQTubeSuperLike,
  type QTubeSuperLikeStage,
  type QTubeVideoStats,
} from '../../utils/qtubeStats';
import {
  unfinishedQTubeKey,
  unfinishedQTubeSuperLikesAtom,
  withoutKey,
} from '../../state/global/superLikes';
import { QTubeSuperLikeDialog } from '../QTubeSuperLikeDialog';
import {
  QTubeLikersTooltip,
  QTubeSuperLikersTooltip,
} from '../QTubeReactionsTooltip';
import { showFailure } from '../../utils/showFailure';
import { isHubDecline } from '../../utils/hubDecline';
import { recordError } from '../../utils/errorLog';

export const QTUBE_RED = '#e23d3d';
export const SUPER_LIKE_GOLD = '#E4B83F';

const StatButton = styled('button')<{ $accent: string; $on?: boolean }>(
  ({ theme, $accent, $on }) => ({
    alignItems: 'center',
    background: $on
      ? alpha($accent, theme.palette.mode === 'dark' ? 0.2 : 0.14)
      : theme.palette.action.hover,
    border: `1px solid ${$on ? alpha($accent, 0.55) : 'transparent'}`,
    borderRadius: 999,
    color: theme.palette.text.primary,
    cursor: 'pointer',
    display: 'inline-flex',
    font: 'inherit',
    fontSize: 12.5,
    fontWeight: 700,
    gap: theme.spacing(0.6),
    lineHeight: 1,
    maxWidth: '100%',
    minWidth: 0,
    padding: theme.spacing(0.7, 1.1),
    transition:
      'background-color 140ms ease, border-color 140ms ease, transform 120ms ease',
    whiteSpace: 'nowrap',
    // Tighter on a phone, so Watch fits on the same row.
    '@container (max-width: 420px)': {
      fontSize: 12,
      gap: theme.spacing(0.4),
      padding: theme.spacing(0.7),
    },
    '&:hover:not(:disabled)': {
      background: alpha($accent, theme.palette.mode === 'dark' ? 0.24 : 0.16),
    },
    '&:active:not(:disabled)': { transform: 'scale(0.96)' },
    '&:disabled': { cursor: 'default', opacity: 0.75 },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 2,
    },
  })
);

/** A long SuperLike total gives way to Watch rather than wrapping. */
const StatLabel = styled('span')({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

/** On a phone the SuperLike pill shows its count; the words are in its label. */
const NarrowHidden = styled('span')({
  '@container (max-width: 420px)': { display: 'none' },
});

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

const PREVIEW_HINT = 'Works once the post is published';

/**
 * A Q-Tube video's likes and SuperLikes, read and written the way Q-Tube
 * does, as two pills with the SuperLike dialog. A payment that went out
 * without its SuperLike is kept on this device, and the dialog then only
 * finishes it with that same payment.
 */
export function QTubeReactions({
  channel,
  metadataIdentifier,
  title,
  preview = false,
  visible,
}: {
  channel: string;
  metadataIdentifier: string;
  /** The video's title, for the dialog. */
  title: string;
  /** In the composer: the counts as they stand, nothing to press. */
  preview?: boolean;
  /** False until the card is near the screen: loads nothing before. */
  visible: boolean;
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

  const reload = useCallback(
    (fresh = false) => {
      if (fresh) forgetQTubeVideoStats(channel, metadataIdentifier);
      return loadQTubeVideoStats(channel, metadataIdentifier, viewer).then(
        setStats,
        () => setStats((current) => current ?? NO_QTUBE_STATS)
      );
    },
    [channel, metadataIdentifier, viewer]
  );

  useEffect(() => {
    if (!visible || !channel || !metadataIdentifier) return;
    void reload();
  }, [channel, metadataIdentifier, reload, visible]);

  // A video not published yet has nothing to count.
  const shownStats = stats ?? (metadataIdentifier ? null : NO_QTUBE_STATS);

  const ownVideo = Boolean(viewer) && viewer === channel;
  const likeBlocked = preview
    ? PREVIEW_HINT
    : !viewer
      ? 'Sign in with a Qortal name to like on Q-Tube'
      : ownVideo
        ? 'This is your video'
        : !stats?.likeIdentifier
          ? 'Likes are still loading'
          : '';

  const toggleLike = async (event: React.MouseEvent) => {
    event.stopPropagation();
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

  const openSuperLike = (event: React.MouseEvent) => {
    event.stopPropagation();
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

  const likesLabel = shownStats
    ? `${shownStats.likes}${shownStats.likesCapped ? '+' : ''} ${shownStats.likes === 1 && !shownStats.likesCapped ? 'like' : 'likes'}`
    : '';
  const superLikesLabel = shownStats
    ? shownStats.superLikes > 0
      ? `${shownStats.superLikes} ${shownStats.superLikes === 1 ? 'SuperLike' : 'SuperLikes'}${
          shownStats.superLikeQort > 0
            ? ` · ${formatQort(shownStats.superLikeQort)} QORT`
            : ''
        }`
      : 'SuperLike'
    : '';

  return (
    <>
      {shownStats ? (
        <>
          <QTubeLikersTooltip
            hint={
              likeBlocked ||
              (shownStats.viewerLiked
                ? 'Take back your Q-Tube like'
                : 'Like on Q-Tube')
            }
            likers={shownStats.likers}
            capped={shownStats.likesCapped}
          >
            <Box component="span" sx={{ display: 'flex', flexShrink: 0 }}>
              <StatButton
                type="button"
                $accent={QTUBE_RED}
                $on={shownStats.viewerLiked}
                aria-pressed={shownStats.viewerLiked}
                aria-label={`${shownStats.viewerLiked ? 'Unlike' : 'Like'} on Q-Tube, ${likesLabel}`}
                disabled={Boolean(likeBlocked) || liking}
                onClick={(event) => void toggleLike(event)}
              >
                {liking ? (
                  <CircularProgress size={13} thickness={5} />
                ) : shownStats.viewerLiked ? (
                  <ThumbUpRoundedIcon sx={{ color: QTUBE_RED, fontSize: 15 }} />
                ) : (
                  <ThumbUpOutlinedIcon
                    sx={{ color: QTUBE_RED, fontSize: 15 }}
                  />
                )}
                {likesLabel}
              </StatButton>
            </Box>
          </QTubeLikersTooltip>
          <QTubeSuperLikersTooltip
            hint={
              preview
                ? PREVIEW_HINT
                : ownVideo
                  ? 'SuperLikes are QORT tips other people send you'
                  : unfinished
                    ? 'Your payment went out: finish its SuperLike'
                    : 'Send the creator a QORT tip with a message'
            }
            superLikers={shownStats.superLikers}
          >
            <Box component="span" sx={{ display: 'flex', minWidth: 0 }}>
              <StatButton
                type="button"
                $accent={SUPER_LIKE_GOLD}
                $on={Boolean(unfinished) && !preview}
                aria-label={`SuperLike on Q-Tube, ${superLikesLabel}${unfinished ? ', payment waiting to be finished' : ''}`}
                disabled={ownVideo || preview}
                onClick={openSuperLike}
              >
                <AutoAwesomeRoundedIcon
                  sx={{ color: SUPER_LIKE_GOLD, fontSize: 15 }}
                />
                <StatLabel>
                  {shownStats.superLikes > 0 ? (
                    <>
                      {shownStats.superLikes}
                      <NarrowHidden>
                        {superLikesLabel.slice(
                          String(shownStats.superLikes).length
                        )}
                      </NarrowHidden>
                    </>
                  ) : (
                    // On a phone, the icon alone: the words are in its label.
                    <NarrowHidden>{superLikesLabel}</NarrowHidden>
                  )}
                </StatLabel>
              </StatButton>
            </Box>
          </QTubeSuperLikersTooltip>
        </>
      ) : (
        <>
          <Skeleton
            variant="rounded"
            width={84}
            height={26}
            sx={{ borderRadius: 999, flexShrink: 0 }}
          />
          <Skeleton
            variant="rounded"
            width={118}
            height={26}
            sx={{ borderRadius: 999, minWidth: 0 }}
          />
        </>
      )}
      <QTubeSuperLikeDialog
        open={superLikeOpen}
        channel={channel}
        title={title}
        unfinished={unfinished}
        onClose={() => setSuperLikeOpen(false)}
        onSend={sendSuperLike}
        onForget={() =>
          setUnfinishedAll((current) => withoutKey(current, unfinishedKey))
        }
      />
    </>
  );
}
