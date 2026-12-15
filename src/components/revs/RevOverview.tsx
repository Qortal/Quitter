import { useEffect, useRef } from 'react';
import { ButtonBase, IconButton } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import { QortalAvatar } from '../QortalAvatar';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';
import { REV_GOLD } from '../../styles/revRing';

/** One person's Revs, or one day's, as the viewer plays them. */
export interface RevOverviewGroup {
  /** Where the group sits in the viewer's list. */
  index: number;
  name: string;
  revs: RevRow[];
}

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
  '& h2': { flex: 1, minWidth: 0, margin: 0, fontSize: 18, fontWeight: 750 },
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
});

const Section = styled('section')({
  maxWidth: 980,
  margin: '0 auto 18px',
});

const SectionHead = styled('h3')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  margin: '6px 0 10px',
  fontSize: 14.5,
  fontWeight: 700,
  '& .count': { fontSize: 13, fontWeight: 500, opacity: 0.6 },
});

const Tiles = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
  gap: 8,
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
    bottom: 6,
    padding: '2px 7px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:hover, &:active': { transform: 'none' },
  },
});

let dayFormat: Intl.DateTimeFormat | null = null;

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
 * person's days. Picking one plays it.
 */
export function RevOverview({
  groups,
  days,
  current,
  seen,
  onPick,
  onClose,
}: {
  groups: RevOverviewGroup[];
  days: boolean;
  current: { person: number; rev: number };
  seen: Record<string, number>;
  onPick: (person: number, rev: number) => void;
  onClose: () => void;
}) {
  const currentRef = useRef<HTMLButtonElement | null>(null);

  // Opens on the one playing.
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  const owner = days ? groups[0]?.name : undefined;

  return (
    <Panel role="region" aria-label="All Revs" data-testid="rev-overview">
      <Head>
        {owner && (
          <QortalAvatar
            name={owner}
            alt=""
            aria-hidden
            revRing={false}
            sx={{ width: 32, height: 32, fontSize: 14 }}
          >
            {owner[0]?.toUpperCase()}
          </QortalAvatar>
        )}
        <h2>{owner ? `${owner}'s Revs` : 'Revs'}</h2>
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
          return (
            <Section key={`${group.index}-${group.name}`}>
              <SectionHead>
                {!days && (
                  <QortalAvatar
                    name={group.name}
                    alt=""
                    aria-hidden
                    revRing={false}
                    sx={{ width: 26, height: 26, fontSize: 12 }}
                  >
                    {group.name[0]?.toUpperCase()}
                  </QortalAvatar>
                )}
                {heading}
                <span className="count">{group.revs.length}</span>
              </SectionHead>
              <Tiles>
                {group.revs.map((row, rev) => {
                  const playing =
                    current.person === group.index && current.rev === rev;
                  return (
                    <Tile
                      key={row.identifier}
                      ref={playing ? currentRef : undefined}
                      aria-label={`${heading}, Rev ${rev + 1} of ${group.revs.length}`}
                      aria-current={playing ? 'true' : undefined}
                      data-current={playing ? 'true' : undefined}
                      data-unseen={
                        !playing && !seen[row.identifier] ? 'true' : undefined
                      }
                      onClick={() => onPick(group.index, rev)}
                    >
                      <Poster row={row} />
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
