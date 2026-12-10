import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, CircularProgress, Skeleton } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import ThumbUpRoundedIcon from '@mui/icons-material/ThumbUpRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import qtubeLogo from '../assets/images/qtube.webp';
import { categories } from '../constants/Categories';
import { useIntersectionObserver } from '../hooks/useIntersectionObserver';
import type { VideoMetadataDocument } from '../hooks/useVideoMetadata';
import { openQortalAppOrWebsite } from '../utils/qortalAppMetadata';
import { buildQTubeAppLink } from '../utils/qtubeLinks';
import {
  forgetQTubeVideoStats,
  formatQort,
  formatVideoDuration,
  loadQTubeVideoStats,
  publishQTubeLike,
  sendQTubeSuperLike,
  type QTubeVideoStats,
} from '../utils/qtubeStats';
import type {
  BackgroundVideoEncryption,
  BackgroundVideoPost,
} from '../utils/backgroundVideos';
import { InlinePostVideo } from './InlinePostVideo';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';
import { tqc1Subjects } from '../utils/tqc1';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { QTubeSuperLikeDialog } from './QTubeSuperLikeDialog';
import {
  QTubeLikersTooltip,
  QTubeSuperLikersTooltip,
} from './QTubeReactionsTooltip';
import { showFailure } from '../utils/showFailure';

const QTUBE_RED = '#e23d3d';
const SUPER_LIKE_GOLD = '#E4B83F';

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

const NO_STATS: QTubeVideoStats = {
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

/** A video file not published yet, played from this device. */
export const LocalVideo = styled('video')({
  display: 'block',
  width: '100%',
  maxHeight: 'min(70vh, 520px)',
  background: '#000',
});

/**
 * A linked Q-Tube video shown as a card: the player, title, channel,
 * description, Q-Tube likes and SuperLikes, and a button to watch it there.
 * The composer shows it as a preview: the counts as they stand (none for a
 * video not published yet) and nothing to press.
 */
export function QTubeVideoCard({
  channel,
  metadataIdentifier,
  metadata,
  encryption,
  post,
  onDismiss,
  dismissLabel,
  preview = false,
  localVideoSrc,
}: {
  channel: string;
  metadataIdentifier: string;
  metadata: VideoMetadataDocument;
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** In the composer: show the card as it will be, without its buttons. */
  preview?: boolean;
  /** A video being uploaded with the post, played from this device. */
  localVideoSrc?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const visible = useIntersectionObserver(rootRef, {
    rootMargin: '200px',
    triggerOnce: true,
  });
  const { auth } = useGlobal();
  const viewer = (auth as { name?: string } | null)?.name || '';
  const [stats, setStats] = useState<QTubeVideoStats | null>(null);
  const [liking, setLiking] = useState(false);
  const [superLikeOpen, setSuperLikeOpen] = useState(false);

  const reload = useCallback(
    (fresh = false) => {
      if (fresh) forgetQTubeVideoStats(channel, metadataIdentifier);
      return loadQTubeVideoStats(channel, metadataIdentifier, viewer).then(
        setStats,
        () => setStats((current) => current ?? NO_STATS)
      );
    },
    [channel, metadataIdentifier, viewer]
  );

  useEffect(() => {
    if (!visible || !channel || !metadataIdentifier) return;
    void reload();
  }, [channel, metadataIdentifier, reload, visible]);

  // A video not published yet has nothing to count.
  const shownStats = stats ?? (metadataIdentifier ? null : NO_STATS);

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

  const sendSuperLike = async (amount: number, comment: string) => {
    try {
      await sendQTubeSuperLike({
        viewer,
        channel,
        metadataIdentifier,
        amount,
        comment,
      });
      setSuperLikeOpen(false);
      showSuccess(`SuperLike sent to ${channel}`);
      // The payment needs a moment on chain before Q-Tube's check sees it.
      setStats((current) =>
        current
          ? {
              ...current,
              superLikes: current.superLikes + 1,
              superLikeQort: current.superLikeQort + amount,
              superLikers: [
                {
                  name: viewer,
                  identifier: '',
                  amount,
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
      showFailure(
        error,
        "The SuperLike wasn't sent. Try again.",
        'Q-Tube SuperLike'
      );
    }
  };

  const title = metadata.title || metadata.filename || 'Q-Tube video';
  const category = categories.find((item) => item.id === metadata.category);
  const duration = formatVideoDuration(metadata.duration);
  const appLink = buildQTubeAppLink({
    name: channel,
    identifier: metadataIdentifier,
    service: 'DOCUMENT',
  });

  // Its comment thread: Torq Standard comments, with Q-Tube's own.
  const commentsTarget = useMemo<Tqc1CommentsTarget>(
    () => ({
      subject: tqc1Subjects.qdn('DOCUMENT', channel, metadataIdentifier),
      subjectPublisher: channel,
      title,
      older: { app: 'Q-Tube', metadataIdentifier },
    }),
    [channel, metadataIdentifier, title]
  );

  const openQTube = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (preview) return;
    void openQortalAppOrWebsite(appLink).catch((error: unknown) => {
      showFailure(error, "Couldn't open Q-Tube. Try again.", 'Open app');
    });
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
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-video-card"
        brand="Q-Tube"
        brandIcon={
          <Box
            component="img"
            src={qtubeLogo}
            alt=""
            aria-hidden
            sx={{ display: 'block', height: 20, width: 'auto' }}
          />
        }
        accent={QTUBE_RED}
        kicker={category?.name}
        onDismiss={onDismiss}
        dismissLabel={dismissLabel}
        media={
          localVideoSrc ? (
            <LocalVideo
              src={localVideoSrc}
              poster={metadata.videoImage}
              controls
              playsInline
              preload="metadata"
              aria-label={title}
            />
          ) : (
            <InlinePostVideo
              hideCaption
              size="embed"
              title={title}
              poster={metadata.videoImage}
              filename={metadata.filename}
              resource={metadata.videoReference}
              encryption={encryption}
              post={post}
              badge={duration || undefined}
            />
          )
        }
        footer={
          // One row, even on a phone: the pills give way before Watch wraps.
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              flex: '1 1 100%',
              gap: 1.5,
              minWidth: 0,
              '@container (max-width: 420px)': { gap: 0.75 },
            }}
          >
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                flex: '1 1 auto',
                gap: 0.75,
                minWidth: 0,
                '@container (max-width: 420px)': { gap: 0.5 },
              }}
            >
              {metadataIdentifier ? (
                <Tqc1CommentsButton
                  target={commentsTarget}
                  accent={QTUBE_RED}
                  disabled={preview}
                  active={visible}
                />
              ) : null}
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
                    <Box
                      component="span"
                      sx={{ display: 'flex', flexShrink: 0 }}
                    >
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
                          <ThumbUpRoundedIcon
                            sx={{ color: QTUBE_RED, fontSize: 15 }}
                          />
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
                          : 'Send the creator a QORT tip with a message'
                    }
                    superLikers={shownStats.superLikers}
                  >
                    <Box component="span" sx={{ display: 'flex', minWidth: 0 }}>
                      <StatButton
                        type="button"
                        $accent={SUPER_LIKE_GOLD}
                        aria-label={`SuperLike on Q-Tube, ${superLikesLabel}`}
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
                            superLikesLabel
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
            </Box>
            <Button
              aria-label="Watch on Q-Tube"
              onClick={openQTube}
              disabled={preview}
              variant="contained"
              endIcon={
                <OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />
              }
              sx={{
                borderRadius: '10px',
                flexShrink: 0,
                fontSize: 13,
                fontWeight: 700,
                minHeight: 36,
                ml: 'auto',
                px: 1.75,
                textTransform: 'none',
                whiteSpace: 'nowrap',
                '&.Mui-disabled img': { opacity: 0.5 },
                '@container (max-width: 420px)': {
                  fontSize: 12.5,
                  px: 0.9,
                  '& .MuiButton-endIcon': { ml: 0.5 },
                },
              }}
            >
              Watch on
              {/* The logo stands in for the name, as in the header above. */}
              <Box
                component="img"
                src={qtubeLogo}
                alt=""
                aria-hidden
                sx={{
                  display: 'block',
                  height: 18,
                  ml: 0.75,
                  width: 'auto',
                  '@container (max-width: 420px)': { height: 16, ml: 0.4 },
                }}
              />
            </Button>
          </Box>
        }
      >
        <MediaEmbedText
          title={title}
          byline={
            <>
              <QortalAvatar
                name={channel}
                sx={{ width: 18, height: 18, fontSize: 10 }}
              />
              <Box
                component="span"
                sx={{ color: 'text.primary', fontWeight: 600 }}
              >
                <QortalDisplayName name={channel} />
              </Box>
            </>
          }
          description={metadata.fullDescription?.trim()}
          expandable
        />
      </MediaEmbedCard>
      <QTubeSuperLikeDialog
        open={superLikeOpen}
        channel={channel}
        title={title}
        onClose={() => setSuperLikeOpen(false)}
        onSend={sendSuperLike}
      />
    </Box>
  );
}
