import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { ButtonBase, Tooltip } from '@mui/material';
import { styled } from '@mui/system';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import { useGlobal } from 'qapp-core';
import { LikeHeart } from '../LikeHeart';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import { useHasLiked } from '../../hooks/useHasLiked';
import { useLikes } from '../../hooks/useLikes';
import { useAtomEntry } from '../../hooks/useAtomEntry';
import { useRevLike } from '../../hooks/useRevLike';
import { useRevReplies, useWaitingRevReplies } from '../../hooks/useRevReplies';
import { likeBurstAtom } from '../../state/global/likes';
import { compactCount } from '../../utils/compactCount';
import {
  REV_POSTER_HEIGHT,
  REV_POSTER_WIDTH,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import { useArchivedRevDocument } from '../../hooks/useUserRevArchive';
import { useLongPress } from '../../hooks/useLongPress';
import { qdnArbitraryUrl } from '../../utils/qdnAttachments';
import type { RevFrame, RevImageLayer } from '../../utils/revLayers';
import { formatRevDuration } from '../../utils/revMedia';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';
import { prepareRev } from '../../utils/revReadiness';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { REV_GOLD, REV_GOLD_LIGHT } from '../../styles/revRing';
import { REV_POSTER_VEIL } from './revPosterVeil';
import { RevStage } from './RevStage';
import { createWatcher, type Watch } from './tileWatcher';
import type { RevStageActions } from './revStageContext';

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

// Tiles are small: link stickers show what the link says, fetching nothing.
const TILE_ACTIONS: RevStageActions = { interactive: false, lite: true };

const Grid = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 2,
  [theme.breakpoints.up('sm')]: {
    margin: theme.spacing(0, 2),
    borderRadius: 14,
    overflow: 'hidden',
  },
}));

const Tile = styled('div')(({ theme }) => ({
  position: 'relative',
  width: '100%',
  aspectRatio: '9 / 16',
  overflow: 'hidden',
  color: '#fff',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(0, 0, 0, 0.06)',
  WebkitTapHighlightColor: 'transparent',
  WebkitTouchCallout: 'none',
  userSelect: 'none',
  // Tiles far off screen skip layout and paint.
  contentVisibility: 'auto',
  transition: 'filter 160ms ease',
  '&:active': { filter: 'brightness(0.9)' },
  '@media (hover: hover)': {
    '&:hover': { filter: 'brightness(1.06)' },
    '&:hover [data-tile-stats], &:hover [data-tile-more]': { opacity: 1 },
  },
}));

// Covers the tile so it can be focused and pressed like a button; the tile
// itself opens the Rev, and the counts sit above.
const OpenButton = styled('button')(({ theme }) => ({
  position: 'absolute',
  inset: 0,
  zIndex: 1,
  margin: 0,
  padding: 0,
  border: 0,
  background: 'transparent',
  cursor: 'pointer',
  '&:focus-visible': {
    outline: `3px solid ${theme.palette.primary.main}`,
    outlineOffset: -3,
  },
}));

const Stats = styled('div')({
  position: 'absolute',
  zIndex: 2,
  left: 5,
  bottom: 5,
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  padding: 1,
  borderRadius: 999,
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
  opacity: 0.92,
  transition: 'opacity 0.2s ease',
});

const StatButton = styled(ButtonBase)({
  height: 22,
  minWidth: 22,
  gap: 3,
  padding: '0 6px',
  borderRadius: 999,
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  transition: 'background-color 0.15s ease, transform 0.15s ease',
  '& svg': { fontSize: 14 },
  '& .like-emoji': { fontSize: 13 },
  '&[data-liked="true"]': { color: '#ff3b5c' },
  '&[data-liked="true"] .count': { color: '#fff' },
  '&.Mui-disabled': { color: '#fff', opacity: 0.6 },
  '&.Mui-disabled[data-liked="true"]': { color: '#ff3b5c' },
  '@media (hover: hover)': {
    '&:hover': {
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      transform: 'scale(1.06)',
    },
  },
  '&:active': { transform: 'scale(0.92)' },
  // A fingertip gets a bigger target than the small pill shows, so a tap
  // meant for the heart or the replies doesn't open the Rev instead.
  '@media (pointer: coarse)': {
    '&::after': { content: '""', position: 'absolute', inset: '-10px -2px' },
  },
});

// Your own Rev's options (edit, delete), in the corner the date isn't in.
const MoreButton = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  top: 6,
  right: 6,
  width: 28,
  height: 28,
  borderRadius: '50%',
  color: '#fff',
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
  opacity: 0.92,
  transition:
    'opacity 0.2s ease, background-color 0.15s ease, transform 0.15s ease',
  '& svg': { fontSize: 20 },
  '@media (hover: hover)': {
    '&:hover': {
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      transform: 'scale(1.06)',
    },
  },
  '&:active': { transform: 'scale(0.92)' },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 1,
  },
  // A fingertip gets a bigger target than the small circle shows.
  '@media (pointer: coarse)': {
    '&::after': { content: '""', position: 'absolute', inset: -8 },
  },
}));

const Poster = styled('img')({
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

const DateBadge = styled('span')(({ theme }) => ({
  position: 'absolute',
  top: 6,
  left: 6,
  minWidth: 28,
  padding: '4px 5px 3px',
  borderRadius: 8,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 1,
  lineHeight: 1,
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.text.primary,
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.28)',
  '& > strong': { fontSize: 14, fontWeight: 800 },
  '& > span': {
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: theme.palette.text.secondary,
  },
}));

// The Rev someone features on their profile, in the date's place.
const FeaturedBadge = styled('span')({
  position: 'absolute',
  top: 6,
  left: 6,
  height: 22,
  padding: '0 8px 0 5px',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
  color: '#2b1f06',
  fontSize: 11,
  fontWeight: 800,
  lineHeight: 1,
  letterSpacing: '0.02em',
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
  '& svg': { fontSize: 15 },
  // On the smallest phones the word would run under the ⋯ button.
  '@container featured-rev (max-width: 129px)': {
    paddingRight: 5,
    '& .word': { display: 'none' },
  },
});

// Revs from many people, as in hashtag results, say whose each one is.
const AuthorBadge = styled('span')({
  position: 'absolute',
  top: 6,
  left: 6,
  right: 6,
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  minWidth: 0,
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  lineHeight: 1.2,
  textShadow: '0 1px 3px rgba(0, 0, 0, 0.75)',
  '& > .name': {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

const Length = styled('span')({
  position: 'absolute',
  right: 6,
  bottom: 6,
  height: 20,
  padding: '0 7px 0 3px',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 1,
  backgroundColor: 'rgba(0, 0, 0, 0.6)',
  color: '#fff',
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums',
  '& svg': { fontSize: 16 },
});

let formats: {
  day: Intl.DateTimeFormat;
  month: Intl.DateTimeFormat;
  full: Intl.DateTimeFormat;
} | null = null;

function dateFormats() {
  if (!formats) {
    formats = {
      day: new Intl.DateTimeFormat(undefined, { day: 'numeric' }),
      month: new Intl.DateTimeFormat(undefined, { month: 'short' }),
      full: new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    };
  }
  return formats;
}

function tileLabel(row: RevRow, showAuthor = false, featured = false): string {
  const when = dateFormats().full.format(new Date(row.created));
  const by = showAuthor ? ` by ${row.name}` : '';
  const kind = row.type === 'video' ? 'Video Rev' : 'Rev';
  const length =
    row.type === 'video' && row.durationMs
      ? `, ${formatRevDuration(row.durationMs)}`
      : '';
  const label = `${kind}${by} from ${when}${length}`;
  return featured ? `Featured: ${label}` : label;
}

/** Opens a Rev with its replies or its likes showing. */
export type OpenSheet = (
  row: RevRow,
  from: HTMLElement,
  sheet: 'replies' | 'likes'
) => void;

/** Offers what can be done with one of your Revs, from `from`. */
export type RevTileMenu = (row: RevRow, from: HTMLElement) => void;

export interface RevTileProps {
  row: RevRow;
  watch: Watch;
  onOpen: (row: RevRow, from: HTMLElement) => void;
  onLongPress?: RevTileMenu;
  /** Your own Rev: a ⋯ button in its corner. */
  onMore?: RevTileMenu;
  /** The viewer's own Revs: the heart shows who liked instead of liking. */
  own?: boolean;
  onOpenSheet?: OpenSheet;
  showAuthor?: boolean;
  /** The Rev featured on its profile: a gold Featured badge. */
  featured?: boolean;
  /**
   * Once on screen, its photo or video comes down in the background too, so
   * a tap plays it at once. Off where tiles are for picking, not watching.
   */
  warm?: boolean;
}

function likeTip(likers: { userName: string }[], own: boolean): string {
  const names = likers.map((liker) => liker.userName);
  if (!names.length) return own ? 'No likes yet' : 'Be the first to like it';
  if (names.length === 1) return `Liked by ${names[0]}`;
  if (names.length === 2) return `Liked by ${names[0]} and ${names[1]}`;
  const others = names.length - 2;
  return `Liked by ${names[0]}, ${names[1]} and ${others} ${
    others === 1 ? 'other' : 'others'
  }`;
}

function replyTip(count: number, own: boolean): string {
  if (!count) return own ? 'No replies yet' : 'Reply to this Rev';
  const replies = `${count} ${count === 1 ? 'reply' : 'replies'}`;
  return own ? replies : `${replies} · Reply`;
}

/**
 * A tile's likes and replies. Hover shows who liked and how many replied;
 * the heart (or the Rev's own emoji) likes right away, or on your own Rev
 * lists who did, and the bubble opens the replies to read or add one.
 */
function TileStats({
  row,
  own,
  likeEmoji,
  onOpenSheet,
}: {
  row: RevRow;
  own: boolean;
  likeEmoji?: string;
  onOpenSheet: OpenSheet;
}) {
  const { auth } = useGlobal();
  const { count: likeCount, likers } = useLikes(row.identifier, true);
  const { hasLiked, likePending } = useHasLiked(row.identifier, true);
  const likeRev = useRevLike();
  const replies = useRevReplies(
    { name: row.name, identifier: row.identifier },
    false
  );
  const waiting = useWaitingRevReplies(row.identifier, auth?.name);
  const burst = useAtomEntry(likeBurstAtom, row.identifier) ?? 0;
  const replyCount = (replies.count ?? 0) + waiting.length;
  const [asking, setAsking] = useState(false);

  const tapHeart = async (event: ReactMouseEvent<HTMLElement>) => {
    event.stopPropagation();
    if (own) {
      onOpenSheet(row, event.currentTarget, 'likes');
      return;
    }
    setAsking(true);
    try {
      await likeRev.now(
        { identifier: row.identifier, name: row.name, likeEmoji },
        hasLiked
      );
    } finally {
      setAsking(false);
    }
  };

  return (
    <Stats data-tile-stats="" data-testid="rev-tile-stats">
      <Tooltip title={likeTip(likers, own)} placement="top" arrow>
        <StatButton
          aria-label={
            own
              ? `Likes (${likeCount})`
              : `${hasLiked ? 'Unlike' : 'Like'} (${likeCount})`
          }
          aria-pressed={own ? undefined : hasLiked}
          data-liked={hasLiked ? 'true' : undefined}
          aria-busy={asking || likePending || undefined}
          // A pending like shows dimmed until Hub answers.
          disabled={asking || likePending}
          onClick={(event) => void tapHeart(event)}
        >
          <LikeHeart
            liked={hasLiked}
            burst={hasLiked ? burst : 0}
            emoji={likeEmoji}
          />
          {likeCount > 0 && (
            <span className="count">{compactCount(likeCount)}</span>
          )}
        </StatButton>
      </Tooltip>
      <Tooltip title={replyTip(replyCount, own)} placement="top" arrow>
        <StatButton
          aria-label={`Replies (${replyCount})`}
          onClick={(event) => {
            event.stopPropagation();
            onOpenSheet(row, event.currentTarget, 'replies');
          }}
        >
          <ChatBubbleOutlineRoundedIcon />
          {replyCount > 0 && (
            <span className="count">{compactCount(replyCount)}</span>
          )}
        </StatButton>
      </Tooltip>
    </Stats>
  );
}

export const RevTile = memo(function RevTile({
  row,
  watch,
  onOpen,
  onLongPress,
  onMore,
  own = false,
  onOpenSheet,
  showAuthor = false,
  featured = false,
  warm = false,
}: RevTileProps) {
  const tileRef = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  // The text and stickers come from the Rev's document, fetched on sight.
  const rev = useArchivedRevDocument(row, onScreen);
  const press = useLongPress<HTMLDivElement>(
    onLongPress
      ? () => {
          if (tileRef.current) onLongPress(row, tileRef.current);
        }
      : undefined
  );

  useEffect(() => {
    const element = tileRef.current;
    if (!element || onScreen) return;
    return watch(element, () => setOnScreen(true));
  }, [watch, onScreen]);

  // Its document is in: the rest of it comes down behind the scenes.
  useEffect(() => {
    if (warm && rev) void prepareRev(row, { document: rev });
  }, [warm, row, rev]);

  // Posters published from another device may not be on this node yet.
  const poster = useQdnImageSrc(
    row.name,
    'IMAGE',
    revPosterIdentifier(row.identifier)
  );
  const date = new Date(row.created);
  // Photo layers are in the poster already, so a tile fetches one only to
  // keep it over what the tile draws live: the drawing, or a caption or
  // sticker under it. Photos behind the main photo or video stay under the
  // poster.
  const layers = useMemo(() => {
    if (!rev) return [];
    let live = Boolean(rev.drawing);
    return rev.layers.filter((layer) => {
      if (layer.type === 'image') return live && !layer.behind;
      live = true;
      return true;
    });
  }, [rev]);
  const drawn = rev && (layers.length > 0 || rev.drawing);
  const photoSrc = useCallback(
    (layer: RevImageLayer) =>
      qdnArbitraryUrl(row.name, 'IMAGE', layer.identifier),
    [row.name]
  );

  return (
    <Tile
      ref={tileRef}
      onClick={(event) => onOpen(row, event.currentTarget)}
      data-identifier={row.identifier}
      data-testid="rev-tile"
      {...press}
    >
      <Poster
        src={poster.src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={poster.onError}
        data-veiled={rev ? undefined : ''}
        style={
          poster.failed
            ? { visibility: 'hidden' }
            : rev
              ? undefined
              : REV_POSTER_VEIL
        }
      />
      {rev && drawn ? (
        <Layers aria-hidden data-testid="rev-tile-layers">
          <RevStage
            media={{
              type: 'image',
              src: poster.src,
              width: REV_POSTER_WIDTH,
              height: REV_POSTER_HEIGHT,
            }}
            frame={POSTER_FRAME}
            layers={layers}
            baked={rev.baked}
            photoSrc={photoSrc}
            drawingSrc={
              rev.drawing
                ? qdnArbitraryUrl(row.name, 'IMAGE', rev.drawing.identifier)
                : null
            }
            actions={TILE_ACTIONS}
          />
        </Layers>
      ) : null}
      {featured ? (
        <FeaturedBadge aria-hidden data-testid="rev-tile-featured">
          <StarRoundedIcon />
          <span className="word">Featured</span>
        </FeaturedBadge>
      ) : showAuthor ? (
        <AuthorBadge aria-hidden data-testid="rev-tile-author">
          <QortalAvatar
            name={row.name}
            revRing={false}
            sx={{ width: 22, height: 22, flexShrink: 0 }}
          />
          <span className="name">
            <QortalDisplayName name={row.name} />
          </span>
        </AuthorBadge>
      ) : (
        <DateBadge aria-hidden>
          <strong>{dateFormats().day.format(date)}</strong>
          <span>{dateFormats().month.format(date)}</span>
        </DateBadge>
      )}
      {row.type === 'video' ? (
        <Length aria-hidden data-testid="rev-tile-length">
          <PlayArrowRoundedIcon />
          {row.durationMs ? formatRevDuration(row.durationMs) : null}
        </Length>
      ) : null}
      <OpenButton
        type="button"
        aria-label={tileLabel(row, showAuthor, featured)}
      />
      {onMore && own ? (
        <MoreButton
          aria-label="Rev options"
          aria-haspopup="menu"
          data-tile-more=""
          data-testid="rev-tile-more"
          onClick={(event) => {
            event.stopPropagation();
            onMore(row, event.currentTarget);
          }}
          // A long press on the button is still a tap on it.
          onPointerDown={(event) => event.stopPropagation()}
        >
          <MoreHorizRoundedIcon />
        </MoreButton>
      ) : null}
      {onScreen && onOpenSheet ? (
        <TileStats
          row={row}
          own={own}
          likeEmoji={rev?.likeEmoji}
          onOpenSheet={onOpenSheet}
        />
      ) : null}
    </Tile>
  );
});

interface RevGridProps {
  /** Newest first. */
  rows: RevRow[];
  /** `from` is the tile tapped, for the viewer to grow out of. */
  onOpen: (row: RevRow, from: HTMLElement) => void;
  /** Your own Revs: a long press offers what can be done with one. */
  onLongPress?: RevTileMenu;
  /** Your own Revs: a ⋯ button on each offers the same. */
  onMore?: RevTileMenu;
  /** The Revs are the viewer's own. */
  own?: boolean;
  /** Shows each tile's likes and replies; opens them. */
  onOpenSheet?: OpenSheet;
  /** Name each tile's poster in place of its date, for mixed people. */
  showAuthor?: boolean;
  /** The Rev featured on the profile, badged as such. */
  featuredIdentifier?: string | null;
  /** Revs on screen come down in the background (see RevTile). */
  warm?: boolean;
}

/** Three columns of 9:16 posters, like a profile's photo grid. */
export const RevGrid = memo(function RevGrid({
  rows,
  onOpen,
  onLongPress,
  onMore,
  own,
  onOpenSheet,
  showAuthor,
  featuredIdentifier = null,
  warm = false,
}: RevGridProps) {
  const { auth } = useGlobal();
  const [watcher] = useState(createWatcher);
  useEffect(() => () => watcher.stop(), [watcher]);

  return (
    <Grid data-testid="rev-grid">
      {rows.map((row) => (
        <RevTile
          key={row.identifier}
          row={row}
          watch={watcher.watch}
          onOpen={onOpen}
          onLongPress={onLongPress}
          onMore={onMore}
          own={own || (showAuthor && row.name === auth?.name)}
          onOpenSheet={onOpenSheet}
          showAuthor={showAuthor}
          featured={row.identifier === featuredIdentifier}
          warm={warm}
        />
      ))}
    </Grid>
  );
});
