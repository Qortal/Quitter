import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ButtonBase,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
} from '@mui/material';
import { keyframes, styled } from '@mui/system';
import { useAtomValue } from 'jotai';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import CloseIcon from '@mui/icons-material/Close';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import { QortalAvatar } from '../QortalAvatar';
import { useHasLiked } from '../../hooks/useHasLiked';
import { useLongPress } from '../../hooks/useLongPress';
import { useRevCounts } from '../../hooks/useRevCounts';
import { useRevLike } from '../../hooks/useRevLike';
import { shownLikesAtom } from '../../state/global/likes';
import { compactCount } from '../../utils/compactCount';
import { peekReadyRev } from '../../utils/revReadiness';
import { RevPoster } from './RevPoster';
import { RevRowPanel } from './RevRowPanel';
import { RevMark } from './RevMark';
import { withShownLikes, type RevCounts } from '../../utils/revCounts';
import { formatNotificationTimestamp } from '../../utils/notifications';
import type { RevRow } from '../../utils/revQdn';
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

const Section = styled('section')({
  maxWidth: 980,
  margin: '0 auto 18px',
  [PHONE]: { marginBottom: 16 },
});

const SectionHead = styled('h3')({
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

// The Revs, then the row's likes and replies right after the last one, and
// the replies unfolded under the row.
const Tiles = styled('div')({
  '--rev-tile': '112px',
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, var(--rev-tile))',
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
  // Holding a finger on it opens its menu, not the phone's own.
  WebkitTouchCallout: 'none',
  userSelect: 'none',
  transition: 'transform 0.14s ease',
  '&:hover': { transform: 'translateY(-2px)' },
  '&:active': { transform: 'scale(0.97)' },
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
  // The Rev whose replies are being read or written, below the row.
  '&[data-linked="true"]': { transform: 'translateY(-2px)' },
  '&[data-linked="true"]::after': { boxShadow: 'inset 0 0 0 3px #8ab4ff' },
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

function newestTime(revs: RevRow[]): number {
  return revs.reduce((latest, row) => Math.max(latest, row.created || 0), 0);
}

/** A Rev's menu, from a right click or a finger held on its tile. */
interface TileMenuAt {
  group: number;
  row: RevRow;
  top: number;
  left: number;
}

/**
 * Like (or Unlike) and Reply for one Rev on the grid. Liking asks Qortal
 * straight away, as the heart in the player does; your own Revs can only be
 * replied on, as there.
 */
function TileMenu({
  at,
  me,
  onClose,
  onReply,
}: {
  at: TileMenuAt;
  me?: string | null;
  onClose: () => void;
  onReply: (at: TileMenuAt) => void;
}) {
  const { row } = at;
  const own = Boolean(me && me === row.name);
  const likeRev = useRevLike();
  const { hasLiked, likePending, isLoading } = useHasLiked(
    row.identifier,
    !own
  );

  const like = () => {
    onClose();
    void likeRev.now(
      {
        identifier: row.identifier,
        name: row.name,
        likeEmoji: peekReadyRev(row.identifier)?.document.likeEmoji,
      },
      hasLiked
    );
  };

  return (
    <Menu
      open
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={{ top: at.top, left: at.left }}
      // A second right click, or a held finger, stays in this menu.
      onContextMenu={(event) => event.preventDefault()}
      data-testid="rev-tile-menu"
    >
      {!own && (
        <MenuItem
          onClick={like}
          // Until it is known, a like could undo one already saved.
          disabled={Boolean(me) && (isLoading || likePending)}
        >
          <ListItemIcon>
            {hasLiked ? (
              <FavoriteIcon fontSize="small" sx={{ color: '#ff3b5c' }} />
            ) : (
              <FavoriteBorderIcon fontSize="small" />
            )}
          </ListItemIcon>
          {hasLiked ? 'Unlike' : 'Like'}
        </MenuItem>
      )}
      {me && (
        <MenuItem
          onClick={() => {
            onClose();
            onReply(at);
          }}
        >
          <ListItemIcon>
            <ChatBubbleOutlineIcon fontSize="small" />
          </ListItemIcon>
          Reply
        </MenuItem>
      )}
    </Menu>
  );
}

/** A tile that opens its Rev's menu on a right click or a held finger. */
function MenuTile({
  onMenu,
  ...props
}: Omit<ComponentProps<typeof Tile>, 'onContextMenu'> & {
  onMenu?: (top: number, left: number) => void;
}) {
  const press = useLongPress<HTMLButtonElement>(
    onMenu
      ? (tile) => {
          const box = tile.getBoundingClientRect();
          onMenu(box.top + box.height / 2, box.left + box.width / 2);
        }
      : undefined
  );
  const onContextMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    press.onContextMenu(event);
    if (!onMenu || event.defaultPrevented) return;
    event.preventDefault();
    // The menu key or Shift+F10 gives no pointer: open it on the tile.
    if (!event.clientX && !event.clientY) {
      const box = event.currentTarget.getBoundingClientRect();
      onMenu(box.top + box.height / 2, box.left + box.width / 2);
    } else {
      onMenu(event.clientY, event.clientX);
    }
  };
  return (
    <Tile
      {...props}
      onPointerDown={press.onPointerDown}
      onPointerMove={press.onPointerMove}
      onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel}
      onPointerLeave={press.onPointerLeave}
      onClickCapture={press.onClickCapture}
      onContextMenu={onContextMenu}
    />
  );
}

/**
 * Every Rev the viewer plays, on a grid: by person, or by day for one
 * person's days, each Rev with when it was posted, and after each row its
 * likes and replies, which unfold under the row. Picking one plays it; a
 * right click or a held finger on one offers Like and Reply; a name opens
 * that person's profile.
 */
export function RevOverview({
  groups,
  days,
  current,
  seen,
  me,
  onPick,
  onClose,
  onOpenProfile,
  onOpenTag,
  onOpenLink,
}: {
  groups: RevOverviewGroup[];
  days: boolean;
  current: { person: number; rev: number };
  seen: Record<string, number>;
  /** Who is signed in, to reply. */
  me?: string | null;
  onPick: (person: number, rev: number) => void;
  onClose: () => void;
  onOpenProfile: (name: string) => void;
  /** Opens a #tag's page, from a tag in a reply. */
  onOpenTag?: (tag: string) => void;
  /** Opens a qortal:// link in a reply. */
  onOpenLink?: (url: string) => void;
}) {
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const [panelNode, setPanelNode] = useState<HTMLDivElement | null>(null);
  // Per row, the Rev its unfolded replies point to.
  const [linked, setLinked] = useState<Record<number, string | null>>({});
  const [menuAt, setMenuAt] = useState<TileMenuAt | null>(null);
  // Reply from a tile's menu, handed to that row's replies.
  const [replyAsk, setReplyAsk] = useState<{
    group: number;
    identifier: string;
  } | null>(null);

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
  // A like given or taken back here, or while watching, counts at once.
  const shownLikes = useAtomValue(shownLikesAtom);
  const counted = useMemo(
    () => withShownLikes(revCounts.counts, shownLikes, me),
    [revCounts.counts, shownLikes, me]
  );

  return (
    <Panel
      ref={setPanelNode}
      role="region"
      aria-label="All Revs"
      data-testid="rev-overview"
    >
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
          // All Revs is a place of its own: its mark heads it, as an app's.
          <h2 aria-label="All Revs">
            <RevMark size={14} aria-hidden />
          </h2>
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
              <SectionHead>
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
              <Tiles>
                {group.revs.map((row, rev) => {
                  const playing =
                    current.person === group.index && current.rev === rev;
                  const counts = counted[row.identifier];
                  return (
                    <MenuTile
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
                      data-linked={
                        linked[group.index] === row.identifier
                          ? 'true'
                          : undefined
                      }
                      data-unseen={
                        !playing && !seen[row.identifier] ? 'true' : undefined
                      }
                      onClick={() => onPick(group.index, rev)}
                      onMenu={(top, left) =>
                        setMenuAt({ group: group.index, row, top, left })
                      }
                    >
                      <RevPoster row={row} />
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
                    </MenuTile>
                  );
                })}
                <RevRowPanel
                  revs={group.revs}
                  counts={counted}
                  countsLoaded={revCounts.loaded}
                  countsFailed={revCounts.failed}
                  me={me}
                  container={panelNode}
                  revLabel={(row) =>
                    row.created
                      ? days
                        ? timeOfDay(row.created)
                        : formatNotificationTimestamp(row.created)
                      : `Rev ${group.revs.indexOf(row) + 1}`
                  }
                  onPlay={(rev) => onPick(group.index, rev)}
                  onOpenProfile={onOpenProfile}
                  onOpenTag={onOpenTag}
                  onOpenLink={onOpenLink}
                  replyRequest={
                    replyAsk?.group === group.index ? replyAsk : null
                  }
                  onLink={(identifier) =>
                    setLinked((previous) =>
                      (previous[group.index] ?? null) === identifier
                        ? previous
                        : { ...previous, [group.index]: identifier }
                    )
                  }
                />
              </Tiles>
            </Section>
          );
        })}
      </Scroll>
      {menuAt && (
        <TileMenu
          key={menuAt.row.identifier}
          at={menuAt}
          me={me}
          onClose={() => setMenuAt(null)}
          onReply={(at) =>
            setReplyAsk({ group: at.group, identifier: at.row.identifier })
          }
        />
      )}
    </Panel>
  );
}
