import { useRef, type MouseEvent } from 'react';
import { useSetAtom } from 'jotai';
import { styled } from '@mui/system';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { EmbedDismissButton } from '../EmbedDismissButton';
import { LikeHeart } from '../LikeHeart';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { useLikes } from '../../hooks/useLikes';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevReplies } from '../../hooks/useRevReplies';
import { useRevDocumentStatus } from '../../hooks/useUserRevArchive';
import { revOriginOf, revViewerAtom } from '../../state/global/revs';
import { REV_GOLD, REV_GOLD_LIGHT } from '../../styles/revRing';
import { compactCount } from '../../utils/compactCount';
import { useNavigateIfRouted } from '../chain/cardHelpers';
import type { RevDocument } from '../../utils/revLayers';
import { revPosterIdentifier } from '../../utils/revQdn';
import type { RevShareLink } from '../../utils/revShareLinks';
import { preloadRevViewer } from './revChunks';
import { RevMark } from './RevMark';
import { RevWords } from './RevWords';
import { REV_GOLD_FRAME as GOLD, RevPosterFace } from './RevPosterFace';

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

// A div, not a p: an @name's picture is a div.
const Caption = styled('div')({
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
  // @names, #tags and app chips in the card's gold, whatever theme Hub has:
  // the card is always dark.
  '& [data-torq-mention], & button': { color: REV_GOLD_LIGHT },
  '& [data-torq-mention]:hover': { color: '#fff3cf' },
  '& button': {
    font: 'inherit',
    padding: 0,
    border: 0,
    background: 'none',
    cursor: 'pointer',
    textShadow: 'inherit',
  },
  '& button:hover': { textDecoration: 'underline' },
  '& [data-torq-inline-app]': {
    color: REV_GOLD_LIGHT,
    backgroundColor: 'rgba(241, 217, 147, 0.14)',
  },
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
  // The expand arrows look bigger than the play triangle at one size.
  '& svg.expand': { fontSize: 17, margin: '0 3px' },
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
  if (chars.length <= CAPTION_CHARS) return text;
  // A name cut short would show its braces: it goes whole or not at all.
  const cut = chars
    .slice(0, CAPTION_CHARS - 1)
    .join('')
    .replace(/@\{[^}]*$/, '');
  return `${cut.trimEnd()}…`;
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
  const navigate = useNavigateIfRouted();
  // In the post box nothing on the card leaves the post being written.
  const editing = Boolean(onDismiss);
  const openProfile = (name: string) => {
    if (!editing) navigate?.(`/user/${encodeURIComponent(name)}`);
  };
  const openTag = (tag: string) => {
    if (!editing) navigate?.(`/search/hashtags?q=${encodeURIComponent(tag)}`);
  };

  const row = {
    name: link.name,
    identifier: link.identifier,
    created: document?.createdAt ?? 0,
    ...(document && {
      type: document.media.type,
      durationMs: document.durationMs,
    }),
  };

  const play = () => {
    openViewer({
      people: [{ name: link.name, revs: [row] }],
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
            <RevPosterFace
              name={link.name}
              document={document}
              poster={poster}
              hidden={missing}
            />
          </PosterButton>
        </PosterFrame>

        <Info>
          <Kicker>
            <RevMark
              size={11.5}
              onOpenAll={(event) => {
                event.stopPropagation();
                openViewer({
                  people: [{ name: link.name, revs: [row] }],
                  startName: link.name,
                  startIdentifier: link.identifier,
                  openGrid: true,
                });
              }}
              onPointerEnter={preloadRevViewer}
            />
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
            <Caption data-testid="rev-share-caption">
              <RevWords
                text={caption}
                onMention={openProfile}
                onTag={openTag}
              />
            </Caption>
          ) : null}
          {near && !missing ? (
            <RevShareStats link={link} likeEmoji={document?.likeEmoji} />
          ) : null}
          {/* Shown once the Rev is known: a photo opens full screen, only a
              video plays. */}
          {!missing && document ? (
            <WatchButton
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={(event) => {
                event.stopPropagation();
                play();
              }}
            >
              {video ? (
                <PlayArrowRoundedIcon />
              ) : (
                <OpenInFullRoundedIcon className="expand" />
              )}
              {video ? 'Watch' : 'Full screen'}
            </WatchButton>
          ) : null}
        </Info>
      </Inner>
      {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
    </Card>
  );
}
