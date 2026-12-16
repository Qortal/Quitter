import { useEffect, useMemo, useRef } from 'react';
import { ButtonBase, IconButton } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import CloseIcon from '@mui/icons-material/Close';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { QortalAvatar } from '../QortalAvatar';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { useRevCounts } from '../../hooks/useRevCounts';
import { compactCount } from '../../utils/compactCount';
import type { RevCounts } from '../../utils/revCounts';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';
import { REV_GOLD } from '../../styles/revRing';

/** One person's Revs, or one day's, as the viewer plays them. */
export interface RevOverviewGroup {
  /** Where the group sits in the viewer's list. */
  index: number;
  name: string;
  revs: RevRow[];
}

/** The grid's narrow layout, as on a phone. */
const PHONE = '@media (max-width: 600px)';

const comeIn = keyframes({
  from: { opacity: 0, transform: 'scale(0.98)' },
  to: { opacity: 1, transform: 'none' },
});

const Panel = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  color: '#fff',
  backgroundColor: 'rgba(8, 8, 10, 0.9)',
  backdropFilter: 'blur(18px)',
  WebkitBackdropFilter: 'blur(18px)',
  animation: `${comeIn} 0.2s ease-out`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Head = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  maxWidth: 1020,
  margin: '0 auto',
  padding: 'max(14px, env(safe-area-inset-top)) 20px 10px',
  '& h2': {
    display: 'flex',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    margin: 0,
    fontSize: 18,
    fontWeight: 750,
    whiteSpace: 'nowrap',
  },
  '& h2 .of': { flexShrink: 0 },
  [PHONE]: { padding: 'max(10px, env(safe-area-inset-top)) 14px 8px' },
});

const CloseButton = styled(IconButton)({
  width: 44,
  height: 44,
  color: '#fff',
  backgroundColor: 'rgba(255, 255, 255, 0.1)',
  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.18)' },
});

const Scroll = styled('div')({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  padding: '4px 20px max(20px, env(safe-area-inset-bottom))',
  [PHONE]: { padding: '2px 14px max(16px, env(safe-area-inset-bottom))' },
});

// A row of Revs with its heading above and its likes and replies to the
// right; on a phone the totals sit beside the heading, the Revs below.
const Section = styled('section')({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 128px',
  gridTemplateAreas: '"head ." "tiles totals"',
  columnGap: 16,
  maxWidth: 980,
  margin: '0 auto 18px',
  [PHONE]: {
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gridTemplateAreas: '"head totals" "tiles tiles"',
    columnGap: 10,
    marginBottom: 16,
  },
});

const SectionHead = styled('h3')({
  gridArea: 'head',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
  margin: '6px 0 10px',
  fontSize: 14.5,
  fontWeight: 700,
  '& .meta': { display: 'flex', gap: 8, flexShrink: 0, whiteSpace: 'nowrap' },
  '& .day': {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '& .count, & .when': { fontSize: 13, fontWeight: 500, opacity: 0.6 },
  // A person's name on one line, how many and when on the next.
  [PHONE]: {
    '&[data-person]': {
      flexWrap: 'wrap',
      rowGap: 0,
      '& .meta': { flexBasis: '100%', paddingLeft: 34 },
    },
  },
});

// Likes and replies on a row's Revs, all told.
const Totals = styled('div')({
  gridArea: 'totals',
  alignSelf: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '10px 12px',
  borderRadius: 12,
  fontSize: 13.5,
  backgroundColor: 'rgba(255, 255, 255, 0.06)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  '& .line': { display: 'flex', alignItems: 'center', gap: 7 },
  '& .line b': { fontWeight: 750, fontVariantNumeric: 'tabular-nums' },
  '& .label': { opacity: 0.65 },
  '& svg': { fontSize: 17 },
  '& .likes svg': { color: '#ff3b5c' },
  '& .replies svg': { color: 'rgba(255, 255, 255, 0.85)' },
  '&[aria-busy="true"] b': { opacity: 0.4 },
  [PHONE]: {
    flexDirection: 'row',
    gap: 12,
    padding: '5px 10px',
    borderRadius: 999,
    fontSize: 13,
    '& .label': { display: 'none' },
    '& svg': { fontSize: 15 },
  },
});

// A name that opens the person's Torq profile.
const NameButton = styled(ButtonBase)({
  gap: 8,
  minWidth: 0,
  maxWidth: '100%',
  borderRadius: 999,
  padding: '2px 8px 2px 2px',
  margin: '-2px 0 -2px -2px',
  font: 'inherit',
  color: 'inherit',
  '& .name': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '&:hover .name, &:focus-visible .name': { textDecoration: 'underline' },
});

const Tiles = styled('div')({
  gridArea: 'tiles',
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
  gap: 8,
  [PHONE]: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 },
});

const Tile = styled(ButtonBase)({
  position: 'relative',
  display: 'block',
  width: '100%',
  aspectRatio: '9 / 16',
  overflow: 'hidden',
  borderRadius: 10,
  color: '#fff',
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
  transition: 'transform 0.14s ease',
  '&:hover': { transform: 'translateY(-2px)' },
  '&:active': { transform: 'scale(0.97)' },
  '& img': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  // Not watched yet: gold, as on profiles. The one playing: white.
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 0,
    borderRadius: 'inherit',
    pointerEvents: 'none',
    boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
  },
  '&[data-unseen="true"]::after': { boxShadow: `inset 0 0 0 2px ${REV_GOLD}` },
  '&[data-current="true"]::after': { boxShadow: 'inset 0 0 0 3px #fff' },
  '& .now': {
    position: 'absolute',
    left: 6,
    top: 6,
    padding: '2px 7px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
  },
  // When it was posted, and its likes and replies, over a shade at its foot.
  '& .at': {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '18px 7px 6px 8px',
    fontSize: 11.5,
    fontWeight: 650,
    lineHeight: '14px',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.6)',
    background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.6))',
  },
  '& .at .time': {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  '& .at .n': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
    fontVariantNumeric: 'tabular-nums',
  },
  '& .at .n:first-of-type': { marginLeft: 'auto' },
  '& .at svg': {
    fontSize: 12,
    filter: 'drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5))',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:hover, &:active': { transform: 'none' },
  },
});

let dayFormat: Intl.DateTimeFormat | null = null;
let timeFormat: Intl.DateTimeFormat | null = null;
let fullFormat: Intl.DateTimeFormat | null = null;

function dayHeading(time: number): string {
  if (!dayFormat) {
    dayFormat = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }
  return dayFormat.format(new Date(time));
}

/** The time of day, for a Rev under its day's heading. */
function timeOfDay(time: number): string {
  timeFormat ??= new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return timeFormat.format(new Date(time));
}

/** The whole date and time, shown when the mouse rests on a Rev. */
function fullDate(time: number): string {
  fullFormat ??= new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return fullFormat.format(new Date(time));
}

/** "1h ago", or "just now". */
function ago(time: number): string {
  const since = formatNotificationTimestamp(time);
  return since === 'now' ? 'just now' : `${since} ago`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A Rev's date and how it was received, for the mouse to rest on. */
function tileTitle(row: RevRow, counts?: RevCounts): string | undefined {
  const parts = [
    row.created ? fullDate(row.created) : '',
    counts ? plural(counts.likes, 'like', 'likes') : '',
    counts ? plural(counts.replies, 'reply', 'replies') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

/** Likes and replies on a row's Revs, beside it. */
function RowTotals({
  revs,
  counts,
  loaded,
}: {
  revs: RevRow[];
  counts: Record<string, RevCounts>;
  loaded: boolean;
}) {
  let likes = 0;
  let replies = 0;
  for (const row of revs) {
    likes += counts[row.identifier]?.likes ?? 0;
    replies += counts[row.identifier]?.replies ?? 0;
  }
  return (
    <Totals
      role="group"
      aria-label={
        loaded
          ? `${plural(likes, 'like', 'likes')}, ${plural(replies, 'reply', 'replies')}`
          : 'Counting likes and replies'
      }
      aria-busy={loaded ? undefined : 'true'}
      data-testid="rev-overview-totals"
    >
      <span className="line likes" aria-hidden>
        <FavoriteIcon />
        <b>{loaded ? compactCount(likes) : '–'}</b>
        <span className="label">{likes === 1 ? 'like' : 'likes'}</span>
      </span>
      <span className="line replies" aria-hidden>
        <ChatBubbleOutlineIcon />
        <b>{loaded ? compactCount(replies) : '–'}</b>
        <span className="label">{replies === 1 ? 'reply' : 'replies'}</span>
      </span>
    </Totals>
  );
}

function newestTime(revs: RevRow[]): number {
  return revs.reduce((latest, row) => Math.max(latest, row.created || 0), 0);
}

function Poster({ row }: { row: RevRow }) {
  // A poster the node doesn't have yet is fetched once, then left blank.
  const poster = useQdnImageSrc(
    row.name,
    'IMAGE',
    revPosterIdentifier(row.identifier),
    { retries: 1 }
  );
  if (poster.failed) return null;
  return (
    <img
      src={poster.src}
      alt=""
      loading="lazy"
      draggable={false}
      onError={poster.onError}
    />
  );
}

/**
 * Every Rev the viewer plays, on a grid: by person, or by day for one
 * person's days, each Rev with when it was posted. Picking one plays it; a
 * name opens that person's profile.
 */
export function RevOverview({
  groups,
  days,
  current,
  seen,
  onPick,
  onClose,
  onOpenProfile,
}: {
  groups: RevOverviewGroup[];
  days: boolean;
  current: { person: number; rev: number };
  seen: Record<string, number>;
  onPick: (person: number, rev: number) => void;
  onClose: () => void;
  onOpenProfile: (name: string) => void;
}) {
  const currentRef = useRef<HTMLButtonElement | null>(null);

  // Opens on the one playing.
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  const owner = days ? groups[0]?.name : undefined;
  // Every Rev here, counted in one go.
  const allRevs = useMemo(
    () => groups.flatMap((group) => group.revs),
    [groups]
  );
  const revCounts = useRevCounts(allRevs);

  return (
    <Panel role="region" aria-label="All Revs" data-testid="rev-overview">
      <Head>
        {owner ? (
          <h2>
            <NameButton
              onClick={() => onOpenProfile(owner)}
              title={`Open ${owner}'s profile`}
            >
              <QortalAvatar
                name={owner}
                alt=""
                aria-hidden
                revRing={false}
                sx={{ width: 32, height: 32, fontSize: 14 }}
              >
                {owner[0]?.toUpperCase()}
              </QortalAvatar>
              <span className="name">{owner}</span>
            </NameButton>
            <span className="of">'s Revs</span>
          </h2>
        ) : (
          <h2>Revs</h2>
        )}
        <CloseButton
          aria-label="Close all Revs"
          data-close-x="solid"
          onClick={onClose}
        >
          <CloseIcon />
        </CloseButton>
      </Head>
      <Scroll>
        {groups.map((group) => {
          const heading = days
            ? dayHeading(group.revs[0]?.created ?? 0)
            : group.name;
          const newest = days ? 0 : newestTime(group.revs);
          return (
            <Section key={`${group.index}-${group.name}`}>
              <SectionHead data-person={days ? undefined : ''}>
                {days ? (
                  <span className="day">{heading}</span>
                ) : (
                  <NameButton
                    onClick={() => onOpenProfile(group.name)}
                    title={`Open ${group.name}'s profile`}
                  >
                    <QortalAvatar
                      name={group.name}
                      alt=""
                      aria-hidden
                      revRing={false}
                      sx={{ width: 26, height: 26, fontSize: 12 }}
                    >
                      {group.name[0]?.toUpperCase()}
                    </QortalAvatar>
                    <span className="name">{group.name}</span>
                  </NameButton>
                )}
                <span className="meta">
                  <span className="count">{group.revs.length}</span>
                  {newest > 0 && (
                    <span className="when" title={fullDate(newest)}>
                      · {group.revs.length > 1 ? 'newest ' : ''}
                      {ago(newest)}
                    </span>
                  )}
                </span>
              </SectionHead>
              {!revCounts.failed && (
                <RowTotals
                  revs={group.revs}
                  counts={revCounts.counts}
                  loaded={revCounts.loaded}
                />
              )}
              <Tiles>
                {group.revs.map((row, rev) => {
                  const playing =
                    current.person === group.index && current.rev === rev;
                  const counts = revCounts.counts[row.identifier];
                  return (
                    <Tile
                      key={row.identifier}
                      ref={playing ? currentRef : undefined}
                      title={tileTitle(row, counts)}
                      aria-label={[
                        `${heading}, Rev ${rev + 1} of ${group.revs.length}`,
                        counts && plural(counts.likes, 'like', 'likes'),
                        counts && plural(counts.replies, 'reply', 'replies'),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      aria-current={playing ? 'true' : undefined}
                      data-current={playing ? 'true' : undefined}
                      data-unseen={
                        !playing && !seen[row.identifier] ? 'true' : undefined
                      }
                      onClick={() => onPick(group.index, rev)}
                    >
                      <Poster row={row} />
                      {(row.created > 0 || counts) && (
                        <span className="at" aria-hidden>
                          {row.created > 0 && (
                            <span className="time">
                              {days
                                ? timeOfDay(row.created)
                                : formatNotificationTimestamp(row.created)}
                            </span>
                          )}
                          {counts?.likes ? (
                            <span className="n">
                              <FavoriteIcon />
                              {compactCount(counts.likes)}
                            </span>
                          ) : null}
                          {counts?.replies ? (
                            <span className="n">
                              <ChatBubbleOutlineIcon />
                              {compactCount(counts.replies)}
                            </span>
                          ) : null}
                        </span>
                      )}
                      {playing && <span className="now">Playing</span>}
                    </Tile>
                  );
                })}
              </Tiles>
            </Section>
          );
        })}
      </Scroll>
    </Panel>
  );
}
