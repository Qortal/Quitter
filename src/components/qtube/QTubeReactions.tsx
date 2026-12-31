import { Box, CircularProgress, Skeleton } from '@mui/material';
import { styled, alpha } from '@mui/material/styles';
import ThumbUpRoundedIcon from '@mui/icons-material/ThumbUpRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { formatQort } from '../../utils/qtubeStats';
import { QTubeSuperLikeDialog } from '../QTubeSuperLikeDialog';
import {
  QTubeLikersTooltip,
  QTubeSuperLikersTooltip,
} from '../QTubeReactionsTooltip';
import {
  QTUBE_PREVIEW_HINT,
  useQTubeVideoReactions,
} from '../../hooks/useQTubeVideoReactions';

export { NO_QTUBE_STATS } from '../../hooks/useQTubeVideoReactions';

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

/**
 * A Q-Tube video's likes and SuperLikes, read and written the way Q-Tube
 * does, as two pills with the SuperLike dialog (hooks/useQTubeVideoReactions).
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
  const {
    shownStats,
    ownVideo,
    likeBlocked,
    liking,
    toggleLike: toggle,
    unfinished,
    openSuperLike: open,
    superLikeDialog,
  } = useQTubeVideoReactions({
    channel,
    metadataIdentifier,
    visible,
    preview,
  });

  const toggleLike = (event: React.MouseEvent) => {
    event.stopPropagation();
    void toggle();
  };

  const openSuperLike = (event: React.MouseEvent) => {
    event.stopPropagation();
    open();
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
                onClick={toggleLike}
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
                ? QTUBE_PREVIEW_HINT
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
      <QTubeSuperLikeDialog {...superLikeDialog} title={title} />
    </>
  );
}
