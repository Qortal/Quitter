import { useCallback, useMemo, useRef, type MouseEvent } from 'react';
import { useSetAtom } from 'jotai';
import { styled } from '@mui/system';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { EmbedDismissButton } from '../EmbedDismissButton';
import { LikeHeart } from '../LikeHeart';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import {
  REV_POSTER_HEIGHT,
  REV_POSTER_WIDTH,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { useLikes } from '../../hooks/useLikes';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevReplies } from '../../hooks/useRevReplies';
import { useRevDocumentStatus } from '../../hooks/useUserRevArchive';
import { revOriginOf, revViewerAtom } from '../../state/global/revs';
import { REV_GOLD, REV_GOLD_DARK, REV_GOLD_LIGHT } from '../../styles/revRing';
import { compactCount } from '../../utils/compactCount';
import { qdnArbitraryUrl } from '../../utils/qdnAttachments';
import type {
  RevDocument,
  RevFrame,
  RevImageLayer,
} from '../../utils/revLayers';
import { formatRevDuration } from '../../utils/revMedia';
import { revPosterIdentifier } from '../../utils/revQdn';
import type { RevShareLink } from '../../utils/revShareLinks';
import { preloadRevViewer } from './revChunks';
import { RevStage } from './RevStage';
import type { RevStageActions } from './revStageContext';

/** Soft gold with one glint, as on the Rev ring. */
const GOLD =
  'conic-gradient(from 0deg, #f7e3a1, #e2c06a 14%, #cfa752 30%, #c39a48 46%, #dcbb6b 62%, #f1d993 76%, #d6b25c 90%, #f7e3a1)';

// The poster already holds the background and the framed photo or video, so
// it fills the stage and the Rev's own text and stickers go on top.
const POSTER_FRAME: RevFrame = {
  background: '#000',
  media: {
    x: REV_STAGE_WIDTH / 2,
    y: REV_STAGE_HEIGHT / 2,
    scale: 1,
    rotation: 0,
  },
};

// Small, like a grid tile: link stickers show what the link says.
const CARD_ACTIONS: RevStageActions = { interactive: false, lite: true };

const CAPTION_CHARS = 180;

const Card = styled('div')(({ theme }) => ({
  position: 'relative',
  isolation: 'isolate',
  boxSizing: 'border-box',
  width: '100%',
  maxWidth: 600,
  marginTop: theme.spacing(1),
  overflow: 'hidden',
  borderRadius: 16,
  border: `1px solid ${theme.palette.divider}`,
  color: '#fff',
  backgroundColor: '#14110c',
  cursor: 'pointer',
  containerType: 'inline-size',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.32)'
      : '0 6px 18px rgba(0, 0, 0, 0.12)',
  WebkitTapHighlightColor: 'transparent',
  transition: 'box-shadow 200ms ease',
  '@media (hover: hover)': {
    '&:hover': {
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 10px 30px rgba(0, 0, 0, 0.42)'
          : '0 10px 26px rgba(0, 0, 0, 0.18)',
    },
    '&:hover [data-rev-share-poster]': {
      transform: 'translateY(-2px) rotate(-1deg)',
    },
    '&:hover [data-rev-share-play]': {
      transform: 'translate(-50%, -50%) scale(1.08)',
    },
  },
  // The close button sits on the dark card, not the page.
  '& [data-close-x]': {
    color: 'rgba(255, 255, 255, 0.85)',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  '& [data-close-x]:hover': { backgroundColor: 'rgba(0, 0, 0, 0.55)' },
}));

// The Rev's own colours, blurred, behind everything.
const Backdrop = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: -1,
  overflow: 'hidden',
  '& > img': {
    position: 'absolute',
    inset: '-20%',
    width: '140%',
    height: '140%',
    objectFit: 'cover',
    filter: 'blur(36px) saturate(1.5)',
    opacity: 0.9,
  },
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    background:
      'linear-gradient(100deg, rgba(10, 8, 4, 0.12) 0%, rgba(10, 8, 4, 0.42) 45%, rgba(10, 8, 4, 0.62) 100%)',
  },
});

const Inner = styled('div')({
  display: 'flex',
  alignItems: 'stretch',
  gap: 16,
  padding: 14,
  '@container (min-width: 420px)': { gap: 20, padding: 18 },
});

const PosterFrame = styled('div')({
  position: 'relative',
  flex: '0 0 auto',
  width: 'clamp(118px, 34cqw, 172px)',
  // A Rev that can't be found keeps only a small gold frame.
  '&[data-missing]': { width: 56 },
  '&[data-missing] [data-rev-share-play]': { display: 'none' },
  aspectRatio: '9 / 16',
  borderRadius: 14,
  padding: 2,
  background: GOLD,
  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.2)',
  transition: 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

const PosterButton = styled('button')({
  position: 'relative',
  display: 'block',
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  borderRadius: 12,
  overflow: 'hidden',
  cursor: 'pointer',
  color: '#fff',
  backgroundColor: '#1c1810',
  '&:focus-visible': { outline: '3px solid #fff', outlineOffset: 2 },
});

const PosterImage = styled('img')({
  position: 'absolute',
  inset: 0,
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const Layers = styled('div')({
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
});

const PlayBadge = styled('span')({
  position: 'absolute',
  left: '50%',
  top: '50%',
  width: 52,
  height: 52,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.38)',
  border: '1.5px solid rgba(255, 255, 255, 0.7)',
  backdropFilter: 'blur(6px)',
  WebkitBackdropFilter: 'blur(6px)',
  transform: 'translate(-50%, -50%)',
  transition: 'transform 220ms ease',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
  pointerEvents: 'none',
  '& svg': { fontSize: 32 },
});

const Length = styled('span')({
  position: 'absolute',
  right: 6,
  bottom: 6,
  height: 20,
  padding: '0 7px',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  backgroundColor: 'rgba(0, 0, 0, 0.62)',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums',
  pointerEvents: 'none',
});

const Info = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 10,
  minWidth: 0,
  flex: '1 1 auto',
  // Room for the close button in the composer.
  paddingRight: 22,
});

const Kicker = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12.5,
  fontWeight: 650,
  color: 'rgba(255, 255, 255, 0.72)',
});

const RevBadge = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  height: 22,
  padding: '0 9px 0 7px',
  borderRadius: 999,
  color: '#2b1f06',
  fontSize: 11.5,
  fontWeight: 850,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 55%, #c39a48)`,
  boxShadow: '0 2px 8px rgba(212, 172, 79, 0.35)',
  '&::before': {
    content: '""',
    width: 8,
    height: 8,
    borderRadius: '50%',
    border: `2px solid ${REV_GOLD_DARK}`,
    boxSizing: 'border-box',
  },
});

const Author = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  minWidth: 0,
});

// A still gold ring, whether or not Revs are on: this card is a Rev.
const AvatarRing = styled('span')({
  position: 'relative',
  flex: '0 0 auto',
  display: 'inline-flex',
  padding: 2,
  borderRadius: '50%',
  background: GOLD,
  '& > *': { boxShadow: '0 0 0 2px #14110c' },
});

const AuthorName = styled('span')({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 15,
  fontWeight: 750,
  textShadow: '0 1px 2px rgba(0, 0, 0, 0.4)',
});

const Caption = styled('p')({
  margin: 0,
  fontSize: 15,
  fontWeight: 600,
  lineHeight: 1.4,
  color: 'rgba(255, 255, 255, 0.94)',
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-line',
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 4,
  overflow: 'hidden',
  textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)',
  '@container (max-width: 359px)': { WebkitLineClamp: 3, fontSize: 14 },
});

const Note = styled('p')({
  margin: 0,
  fontSize: 13.5,
  lineHeight: 1.4,
  color: 'rgba(255, 255, 255, 0.72)',
});

const Stats = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  fontSize: 13,
  fontWeight: 700,
  color: 'rgba(255, 255, 255, 0.82)',
  fontVariantNumeric: 'tabular-nums',
  '& > span': { display: 'inline-flex', alignItems: 'center', gap: 5 },
  '& svg': { fontSize: 17 },
  '& .like-emoji': { fontSize: 15 },
});

const WatchButton = styled('button')({
  alignSelf: 'flex-start',
  marginTop: 4,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  height: 36,
  padding: '0 16px 0 10px',
  border: 0,
  borderRadius: 999,
  cursor: 'pointer',
  color: '#2b1f06',
  fontFamily: 'inherit',
  fontSize: 14,
  fontWeight: 800,
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
  boxShadow: '0 4px 14px rgba(212, 172, 79, 0.35)',
  transition: 'transform 160ms ease, filter 160ms ease',
  '& svg': { fontSize: 22 },
  '@media (hover: hover)': {
    '&:hover': { filter: 'brightness(1.06)', transform: 'scale(1.03)' },
  },
  '&:active': { transform: 'scale(0.96)' },
  '&:focus-visible': { outline: '3px solid #fff', outlineOffset: 2 },
});

const RetryButton = styled('button')({
  alignSelf: 'flex-start',
  padding: 0,
  border: 0,
  background: 'none',
  color: REV_GOLD_LIGHT,
  fontFamily: 'inherit',
  fontSize: 13.5,
  fontWeight: 700,
  cursor: 'pointer',
  textDecoration: 'underline',
});

/** "now", "5m", "3h", "2d", then the date. */
export function revShareAge(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const date = new Date(at);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== new Date(now).getFullYear() && {
      year: 'numeric',
    }),
  });
}

/** The words a Rev's captions say, in the order they were added. */
export function revShareCaption(document: RevDocument | null): string {
  if (!document) return '';
  const text = document.layers
    .flatMap((layer) => (layer.type === 'text' ? [layer.text.trim()] : []))
    .filter(Boolean)
    .join('\n');
  const chars = Array.from(text);
  return chars.length > CAPTION_CHARS
    ? `${chars
        .slice(0, CAPTION_CHARS - 1)
        .join('')
        .trimEnd()}…`
    : text;
}

function RevShareStats({
  link,
  likeEmoji,
}: {
  link: RevShareLink;
  likeEmoji?: string;
}) {
  const { count: likeCount } = useLikes(link.identifier, true);
  const replies = useRevReplies(
    { name: link.name, identifier: link.identifier },
    false
  );
  const replyCount = replies.count ?? 0;
  return (
    <Stats data-testid="rev-share-stats">
      <span aria-label={`${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`}>
        <LikeHeart liked={false} burst={0} emoji={likeEmoji} />
        {compactCount(likeCount)}
      </span>
      <span
        aria-label={`${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`}
      >
        <ChatBubbleOutlineRoundedIcon />
        {compactCount(replyCount)}
      </span>
    </Stats>
  );
}

/**
 * A Rev shared in a post: its poster with the Rev's own captions and
 * stickers on it, in its colours, with who posted it and when. A tap plays
 * it, growing out of the poster. It shows and plays whether or not Revs are
 * on in Settings: someone chose to share this one.
 */
export function RevShareCard({
  link,
  onDismiss,
}: {
  link: RevShareLink;
  onDismiss?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const posterRef = useRef<HTMLDivElement>(null);
  const near = useIntersectionObserver(cardRef, { rootMargin: '300px' });
  const openViewer = useSetAtom(revViewerAtom);
  const { document, missing, retry } = useRevDocumentStatus(link, near);
  const poster = useQdnImageSrc(
    link.name,
    'IMAGE',
    revPosterIdentifier(link.identifier)
  );
  const caption = revShareCaption(document);
  const video = document?.media.type === 'video';
  const layers = useMemo(() => {
    if (!document) return [];
    // Photo layers are in the poster already; only one over a drawing or a
    // caption needs drawing again, as on a grid tile.
    let live = Boolean(document.drawing);
    return document.layers.filter((layer) => {
      if (layer.type === 'image') return live && !layer.behind;
      live = true;
      return true;
    });
  }, [document]);
  const drawn = document && (layers.length > 0 || document.drawing);
  const photoSrc = useCallback(
    (layer: RevImageLayer) =>
      qdnArbitraryUrl(link.name, 'IMAGE', layer.identifier),
    [link.name]
  );

  const play = () => {
    openViewer({
      people: [
        {
          name: link.name,
          revs: [
            {
              name: link.name,
              identifier: link.identifier,
              created: document?.createdAt ?? 0,
              ...(document && {
                type: document.media.type,
                durationMs: document.durationMs,
              }),
            },
          ],
        },
      ],
      startName: link.name,
      startIdentifier: link.identifier,
      origin: revOriginOf(posterRef.current),
    });
  };

  const onCardClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    play();
  };
  const label = `Watch ${video ? 'video ' : ''}Rev by ${link.name}`;

  return (
    <Card
      ref={cardRef}
      role="group"
      aria-label={`Rev by ${link.name}`}
      data-post-control=""
      data-testid="rev-share-card"
      onClick={onCardClick}
      // A finger on the card starts loading the viewer, so it opens at once.
      onPointerDown={(event) => {
        event.stopPropagation();
        preloadRevViewer();
      }}
      onPointerEnter={() => preloadRevViewer()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <Backdrop aria-hidden>
        {!poster.failed && !missing ? <img src={poster.src} alt="" /> : null}
      </Backdrop>
      <Inner>
        <PosterFrame
          ref={posterRef}
          data-rev-share-poster=""
          data-missing={missing ? '' : undefined}
        >
          <PosterButton
            type="button"
            aria-label={label}
            onClick={(event) => {
              event.stopPropagation();
              play();
            }}
          >
            <PosterImage
              src={poster.src}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={poster.onError}
              style={
                poster.failed || missing ? { visibility: 'hidden' } : undefined
              }
            />
            {document && drawn ? (
              <Layers aria-hidden data-testid="rev-share-layers">
                <RevStage
                  media={{
                    type: 'image',
                    src: poster.src,
                    width: REV_POSTER_WIDTH,
                    height: REV_POSTER_HEIGHT,
                  }}
                  frame={POSTER_FRAME}
                  layers={layers}
                  photoSrc={photoSrc}
                  drawingSrc={
                    document.drawing
                      ? qdnArbitraryUrl(
                          link.name,
                          'IMAGE',
                          document.drawing.identifier
                        )
                      : null
                  }
                  actions={CARD_ACTIONS}
                />
              </Layers>
            ) : null}
            <PlayBadge aria-hidden data-rev-share-play="">
              <PlayArrowRoundedIcon />
            </PlayBadge>
            {document?.media.type === 'video' && document.durationMs ? (
              <Length aria-hidden data-testid="rev-share-length">
                {formatRevDuration(document.durationMs)}
              </Length>
            ) : null}
          </PosterButton>
        </PosterFrame>

        <Info>
          <Kicker>
            <RevBadge>Rev</RevBadge>
            {document ? <span>{revShareAge(document.createdAt)}</span> : null}
          </Kicker>
          <Author>
            <AvatarRing>
              <QortalAvatar
                name={link.name}
                revRing={false}
                sx={{ width: 34, height: 34 }}
              />
            </AvatarRing>
            <AuthorName>
              <QortalDisplayName name={link.name} />
            </AuthorName>
          </Author>
          {missing ? (
            <>
              <Note>This Rev isn&apos;t available right now.</Note>
              <RetryButton
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  retry();
                }}
              >
                Try again
              </RetryButton>
            </>
          ) : caption ? (
            <Caption data-testid="rev-share-caption">{caption}</Caption>
          ) : null}
          {near && !missing ? (
            <RevShareStats link={link} likeEmoji={document?.likeEmoji} />
          ) : null}
          {!missing ? (
            <WatchButton
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={(event) => {
                event.stopPropagation();
                play();
              }}
            >
              <PlayArrowRoundedIcon />
              Watch
            </WatchButton>
          ) : null}
        </Info>
      </Inner>
      {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
    </Card>
  );
}
