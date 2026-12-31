import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useSetAtom } from 'jotai';
import { keyframes, styled } from '@mui/system';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { EmbedDismissButton } from '../EmbedDismissButton';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevDocumentStatus } from '../../hooks/useUserRevArchive';
import { revOriginOf, revViewerAtom } from '../../state/global/revs';
import { REV_GOLD, REV_GOLD_LIGHT } from '../../styles/revRing';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';
import { revPostDateParts, type RevPostItem } from '../../utils/revPost';
import { preloadRevViewer } from './revChunks';
import { RevMark } from './RevMark';
import { REV_GOLD_FRAME, RevPosterFace } from './RevPosterFace';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const sweep = keyframes({
  from: { backgroundPosition: '120% 0' },
  to: { backgroundPosition: '-20% 0' },
});

// ---------------------------------------------------------------- ribbon --

const Ribbon = styled('div')(({ theme }) => {
  const dark = theme.palette.mode === 'dark';
  return {
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    boxSizing: 'border-box',
    minHeight: 34,
    padding: '6px 14px',
    color: dark ? REV_GOLD_LIGHT : '#6f5214',
    fontSize: 13,
    fontWeight: 600,
    lineHeight: 1.3,
    background: dark
      ? `linear-gradient(90deg, rgba(212, 172, 79, 0.24), rgba(212, 172, 79, 0.08) 65%, rgba(212, 172, 79, 0.02))`
      : `linear-gradient(90deg, rgba(212, 172, 79, 0.3), rgba(241, 217, 147, 0.16) 65%, rgba(241, 217, 147, 0.04))`,
    borderBottom: `1px solid ${dark ? 'rgba(212, 172, 79, 0.38)' : 'rgba(176, 134, 42, 0.32)'}`,
    // On a post it is the card's first row, edge to edge above the avatar
    // and the words.
    '&[data-place="post"]': {
      flex: '0 0 auto',
      width: 'calc(100% + 2 * var(--torq-post-pad, 20px))',
      margin:
        'calc(-1 * var(--torq-post-pad, 20px)) calc(-1 * var(--torq-post-pad, 20px)) 12px',
      padding: '7px var(--torq-post-pad, 20px)',
      borderRadius: '15px 15px 0 0',
    },
    // Inside the dark block in the composer: its dark gold, in any theme.
    '&[data-place="composer"]': {
      color: REV_GOLD_LIGHT,
      background:
        'linear-gradient(90deg, rgba(212, 172, 79, 0.3), rgba(212, 172, 79, 0.1) 65%, rgba(212, 172, 79, 0.03))',
      borderBottom: '1px solid rgba(212, 172, 79, 0.38)',
    },
    // One soft glint the first time it comes into view.
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      pointerEvents: 'none',
      backgroundImage:
        'linear-gradient(105deg, transparent 35%, rgba(255, 244, 210, 0.55) 50%, transparent 65%)',
      backgroundSize: '250% 100%',
      backgroundPosition: '120% 0',
      opacity: dark ? 0.55 : 0.8,
    },
    '&[data-shine]::after': {
      animation: `${sweep} 1600ms ${EASE} 250ms 1 both`,
    },
    '@media (prefers-reduced-motion: reduce)': {
      '&[data-shine]::after': { animation: 'none' },
    },
  };
});

const RibbonWords = styled('span')({ flex: '1 1 auto', minWidth: 0 });
const RibbonDate = styled('strong')({ fontWeight: 800, whiteSpace: 'nowrap' });
// On a narrow card "made …" goes to a line of its own, never half of it.
const RibbonMade = styled('span')({ opacity: 0.72, whiteSpace: 'nowrap' });

/**
 * The gold line at the top of a Rev post: "Rev shared on 6 December 2026",
 * and the day the Rev was made when that was earlier.
 */
export function RevPostRibbon({
  items,
  sharedAt,
  place = 'post',
}: {
  items: RevPostItem[];
  sharedAt: number;
  place?: 'post' | 'composer';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useIntersectionObserver(ref, { threshold: 0.6 });
  const openViewer = useSetAtom(revViewerAtom);
  const first = items[0];
  // The mark opens All Revs, with this post's Revs waiting behind it.
  const openAll =
    place === 'post' && first
      ? (event: MouseEvent<HTMLElement>) => {
          event.stopPropagation();
          openViewer({
            people: [{ name: first.name, revs: revPostRows(items) }],
            startName: first.name,
            startIdentifier: first.identifier,
            openGrid: true,
          });
        }
      : undefined;
  const parts = revPostDateParts(
    items.length,
    sharedAt,
    items.map((item) => item.createdAt)
  );
  return (
    <Ribbon
      ref={ref}
      data-place={place}
      data-shine={seen ? '' : undefined}
      data-testid="rev-post-ribbon"
    >
      <RevMark
        size={11}
        onOpenAll={openAll}
        onPointerEnter={openAll ? preloadRevViewer : undefined}
      />
      <RibbonWords>
        {parts.lead} <RibbonDate>{parts.date}</RibbonDate>
        {parts.made ? <RibbonMade> · {parts.made}</RibbonMade> : null}
      </RibbonWords>
    </Ribbon>
  );
}

// ----------------------------------------------------------------- block --

const Wall = styled('div')(({ theme }) => ({
  position: 'relative',
  isolation: 'isolate',
  boxSizing: 'border-box',
  width: '100%',
  maxWidth: 600,
  marginTop: theme.spacing(1),
  overflow: 'hidden',
  borderRadius: 16,
  border: `1px solid ${theme.palette.mode === 'dark' ? 'rgba(212, 172, 79, 0.3)' : 'rgba(176, 134, 42, 0.28)'}`,
  color: '#fff',
  backgroundColor: '#14110c',
  containerType: 'inline-size',
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 8px 24px rgba(0, 0, 0, 0.32)'
      : '0 6px 18px rgba(0, 0, 0, 0.12)',
  WebkitTapHighlightColor: 'transparent',
  '& [data-close-x]': {
    color: 'rgba(255, 255, 255, 0.85)',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  '& [data-close-x]:hover': { backgroundColor: 'rgba(0, 0, 0, 0.55)' },
}));

// The first Rev's colours, blurred, behind everything, with a gold glow.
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
    filter: 'blur(40px) saturate(1.5)',
    opacity: 0.85,
  },
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    background:
      'radial-gradient(120% 70% at 50% 0%, rgba(212, 172, 79, 0.22), transparent 60%), linear-gradient(180deg, rgba(10, 8, 4, 0.18) 0%, rgba(10, 8, 4, 0.55) 100%)',
  },
});

const Tiles = styled('div')({
  display: 'grid',
  justifyContent: 'center',
  gap: 10,
  padding: '16px 14px 12px',
  '&[data-count="1"]': {
    gridTemplateColumns: 'clamp(180px, 66cqw, 300px)',
  },
  '&[data-count="2"]': {
    gridTemplateColumns: 'repeat(2, minmax(0, 220px))',
  },
  // A wall: rows of three or four, with a short last row centred.
  '&[data-count="many"]': {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    padding: '12px 12px 10px',
    '& > *': {
      flex: '0 0 auto',
      width:
        'calc((100% - (var(--rev-columns) - 1) * 8px) / var(--rev-columns))',
    },
  },
});

/** Four to a row when that fills the rows better than three. */
function wallColumns(count: number): number {
  return count === 4 || count === 7 || count === 8 || count === 10 ? 4 : 3;
}

const TileFrame = styled('div')({
  position: 'relative',
  aspectRatio: '9 / 16',
  borderRadius: 16,
  padding: 2.5,
  background: REV_GOLD_FRAME,
  boxShadow: '0 12px 30px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.2)',
  transition: `transform 260ms ${EASE}, opacity 200ms ease, filter 200ms ease`,
  '&[data-small]': { borderRadius: 12, padding: 2 },
  '@media (hover: hover)': {
    '&:hover': { transform: 'translateY(-2px)' },
    '&:hover [data-rev-share-play]': {
      transform: 'translate(-50%, -50%) scale(1.08)',
    },
  },
  // Left out of the post in the composer.
  '&[data-off]': { opacity: 0.42, filter: 'grayscale(0.7)' },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
});

const TileButton = styled('button')({
  position: 'relative',
  display: 'block',
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  borderRadius: 13.5,
  overflow: 'hidden',
  cursor: 'pointer',
  color: '#fff',
  backgroundColor: '#1c1810',
  '[data-small] > &': { borderRadius: 10 },
  '&[aria-disabled="true"]': { cursor: 'default' },
  '&:focus-visible': { outline: '3px solid #fff', outlineOffset: 2 },
});

const Place = styled('span')({
  position: 'absolute',
  left: 6,
  top: 6,
  minWidth: 20,
  height: 20,
  padding: '0 6px',
  boxSizing: 'border-box',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#2b1f06',
  fontSize: 11.5,
  fontWeight: 850,
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD})`,
  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
  pointerEvents: 'none',
});

const Tick = styled('span')({
  position: 'absolute',
  right: 6,
  top: 6,
  width: 24,
  height: 24,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  boxSizing: 'border-box',
  color: '#2b1f06',
  border: '2px solid rgba(255, 255, 255, 0.85)',
  backgroundColor: 'rgba(0, 0, 0, 0.35)',
  pointerEvents: 'none',
  transition: 'background-color 160ms ease, transform 160ms ease',
  '& svg': { fontSize: 18, opacity: 0, transition: 'opacity 120ms ease' },
  '&[data-on]': {
    border: 0,
    background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD})`,
    '& svg': { opacity: 1 },
  },
});

const Unavailable = styled('span')({
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  padding: 10,
  textAlign: 'center',
  fontSize: 12.5,
  fontWeight: 650,
  lineHeight: 1.3,
  color: 'rgba(255, 255, 255, 0.72)',
});

const Footer = styled('div')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  padding: '0 14px 14px',
  fontSize: 13,
  fontWeight: 650,
  color: 'rgba(255, 255, 255, 0.78)',
});

const WatchButton = styled('button')({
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

/** How the viewer lists a post's Revs: in the post's order. */
export function revPostRows(items: RevPostItem[]): RevRow[] {
  return items.map((item) => ({
    name: item.name,
    identifier: item.identifier,
    created: item.createdAt,
    type: item.type,
    ...(item.durationMs ? { durationMs: item.durationMs } : {}),
    ...(item.batchId ? { batchId: item.batchId } : {}),
    ...(typeof item.batchIndex === 'number'
      ? { batchIndex: item.batchIndex }
      : {}),
  }));
}

export interface RevPostSelect {
  /** The Revs going in the post, by identifier. */
  chosen: ReadonlySet<string>;
  onToggle: (identifier: string) => void;
}

function RevPostTile({
  item,
  index,
  count,
  near,
  select,
  onPlay,
  onGone,
}: {
  item: RevPostItem;
  index: number;
  count: number;
  near: boolean;
  select?: RevPostSelect;
  onPlay: (index: number, element: HTMLElement | null) => void;
  /** Says whether this Rev has gone, so the post plays only the rest. */
  onGone: (identifier: string, gone: boolean) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const { document, missing } = useRevDocumentStatus(item, near);
  // Before the screen is drawn, so Watch never shows for a Rev that's gone.
  useLayoutEffect(() => {
    onGone(item.identifier, missing);
  }, [onGone, item.identifier, missing]);
  const poster = useQdnImageSrc(
    item.name,
    'IMAGE',
    revPosterIdentifier(item.identifier)
  );
  const several = count > 1;
  const on = select ? select.chosen.has(item.identifier) : true;
  const picking = Boolean(select && several);
  const unplayable = missing && !select;
  const label = picking
    ? `${on ? 'Leave out' : 'Put back'} Rev ${index + 1}`
    : unplayable
      ? "This Rev isn't available"
      : `Watch ${item.type === 'video' ? 'video ' : ''}Rev${several ? ` ${index + 1} of ${count}` : ''}`;

  return (
    <TileFrame
      ref={frameRef}
      data-small={several ? '' : undefined}
      data-off={on ? undefined : ''}
      data-testid="rev-post-tile"
    >
      <TileButton
        type="button"
        aria-label={label}
        aria-pressed={picking ? on : undefined}
        aria-disabled={unplayable || undefined}
        onClick={(event) => {
          event.stopPropagation();
          if (picking) select!.onToggle(item.identifier);
          else if (!select && !missing) onPlay(index, frameRef.current);
        }}
      >
        <RevPosterFace
          name={item.name}
          document={document}
          poster={poster}
          hidden={missing}
          play={!picking && !select}
          small={several}
          testId="rev-post"
        />
        {missing ? (
          <Unavailable>This Rev isn&apos;t available</Unavailable>
        ) : null}
        {several ? <Place aria-hidden>{index + 1}</Place> : null}
        {picking ? (
          <Tick aria-hidden data-on={on ? '' : undefined}>
            <CheckRoundedIcon />
          </Tick>
        ) : null}
      </TileButton>
    </TileFrame>
  );
}

/**
 * A Rev post's Revs, in gold: one Rev large, a set as a wall of tiles. A tap
 * plays them in the Rev viewer, in order from the one tapped, growing out of
 * its tile. They show and play whether or not Revs are on in Settings:
 * someone chose to share these. In the composer (`select`), a set's tiles
 * tick on and off instead, and × takes the Revs off the post.
 */
export function RevPostBlock({
  items,
  select,
  ribbon,
  onRemove,
}: {
  items: RevPostItem[];
  select?: RevPostSelect;
  /** The gold line, inside the block (the composer's preview). */
  ribbon?: ReactNode;
  onRemove?: () => void;
}) {
  const wallRef = useRef<HTMLDivElement>(null);
  const near = useIntersectionObserver(wallRef, { rootMargin: '300px' });
  const openViewer = useSetAtom(revViewerAtom);
  // Revs taken down since: shown as such, and left out when it plays.
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const onGone = useCallback((identifier: string, isGone: boolean) => {
    setGone((previous) => {
      if (previous.has(identifier) === isGone) return previous;
      const next = new Set(previous);
      if (isGone) next.add(identifier);
      else next.delete(identifier);
      return next;
    });
  }, []);
  const first = items[0];
  const backdrop = useQdnImageSrc(
    first?.name ?? '',
    'IMAGE',
    first ? revPosterIdentifier(first.identifier) : ''
  );
  if (!first) return null;
  const count = items.length;
  const playable = items.filter((item) => !gone.has(item.identifier));
  const firstPlayable = items.findIndex((item) => !gone.has(item.identifier));
  // Photos open full screen; only a set with a video in it plays.
  const photosOnly = playable.every((item) => item.type !== 'video');

  const play = (index: number, element: HTMLElement | null) => {
    const start = items[index];
    if (!start || gone.has(start.identifier)) return;
    openViewer({
      people: [{ name: first.name, revs: revPostRows(playable) }],
      startName: first.name,
      startIdentifier: start.identifier,
      origin: revOriginOf(element),
    });
  };

  const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation();

  return (
    <Wall
      ref={wallRef}
      role="group"
      aria-label={count > 1 ? `${count} Revs` : 'Rev'}
      data-post-control=""
      data-testid="rev-post-block"
      onClick={stop}
      // A finger on the Revs starts loading the viewer, so it opens at once.
      onPointerDown={(event) => {
        event.stopPropagation();
        if (!select) preloadRevViewer();
      }}
      onPointerEnter={() => {
        if (!select) preloadRevViewer();
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <Backdrop aria-hidden>
        {!backdrop.failed ? <img src={backdrop.src} alt="" /> : null}
      </Backdrop>
      {ribbon}
      <Tiles
        data-count={count > 2 ? 'many' : String(count)}
        style={
          count > 2
            ? ({ '--rev-columns': wallColumns(count) } as CSSProperties)
            : undefined
        }
      >
        {items.map((item, index) => (
          <RevPostTile
            key={item.identifier}
            item={item}
            index={index}
            count={count}
            near={near}
            select={select}
            onPlay={play}
            onGone={onGone}
          />
        ))}
      </Tiles>
      {select ? (
        count > 1 ? (
          <Footer>Tap a Rev to leave it out or put it back</Footer>
        ) : null
      ) : playable.length ? (
        <Footer>
          <WatchButton
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={(event) => {
              event.stopPropagation();
              const tile =
                wallRef.current?.querySelectorAll<HTMLElement>(
                  '[data-testid="rev-post-tile"]'
                )[firstPlayable] ?? null;
              play(firstPlayable, tile);
            }}
          >
            {photosOnly ? (
              <OpenInFullRoundedIcon className="expand" />
            ) : (
              <PlayArrowRoundedIcon />
            )}
            {photosOnly
              ? playable.length > 1
                ? `View all ${playable.length}`
                : 'Full screen'
              : playable.length > 1
                ? `Play all ${playable.length}`
                : 'Watch'}
          </WatchButton>
        </Footer>
      ) : null}
      {onRemove ? (
        <EmbedDismissButton
          onDismiss={onRemove}
          label="Take the Revs off this post"
        />
      ) : null}
    </Wall>
  );
}
