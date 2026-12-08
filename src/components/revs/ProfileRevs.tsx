import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Button,
  CircularProgress,
  ListItemIcon,
  Menu,
  MenuItem,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import AddAPhotoRoundedIcon from '@mui/icons-material/AddAPhotoRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PostAddOutlinedIcon from '@mui/icons-material/PostAddOutlined';
import StarOutlineRoundedIcon from '@mui/icons-material/StarOutlineRounded';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { useGlobal } from 'qapp-core';
import { ConfirmDialog } from '../ConfirmDialog';
import { RevCalendar } from './RevCalendar';
import { FeaturedRevPicker, FeaturedRevSlot } from './RevFeatured';
import { RevPendingNotice } from './RevPendingNotice';
import { RevStrip } from './RevStrip';
import { useDeleteRev } from '../../hooks/useDeleteRev';
import { useFeaturedRev } from '../../hooks/useFeaturedRev';
import { useRevRingState } from '../../hooks/useRevRing';
import { REV_GOLD, REV_GOLD_LIGHT } from '../../styles/revRing';
import { REV_GOLD_FRAME } from './RevPosterFace';
import {
  peekArchivedRevDocument,
  useUserRevArchive,
} from '../../hooks/useUserRevArchive';
import {
  revEditorOpenAtom,
  revEditTargetAtom,
  revOriginOf,
  revSeenAtom,
  revViewerAtom,
  type RevViewerRequest,
} from '../../state/global/revs';
import {
  addMonths,
  archiveMonthBounds,
  clampMonth,
  dayKey,
  groupRevsByDay,
  monthIndex,
  monthOf,
  newestRevMonth,
  revsInMonth,
  sameMonth,
  type CalendarMonth,
} from '../../utils/revCalendar';
import { sortRevRows } from '../../utils/revOrder';
import { REV_PROFILE_LATEST } from '../../constants/revs';
import type { RevRow } from '../../utils/revQdn';
import { buildRevShareLink } from '../../utils/revShareLinks';
import { revPostItemFromRow } from '../../utils/revPost';
import { composeSeedAtom } from '../../state/global/composeSeed';

// Heads the profile's Posts, set off from the posts under it.
const Root = styled('section')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  paddingBottom: theme.spacing(2.5),
  marginBottom: theme.spacing(2.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const Header = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  minHeight: 36,
  padding: theme.spacing(0, 2),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0, 1.5),
  },
}));

// Your own profile, before your first Rev: an invitation, not an empty
// calendar.
const FirstRev = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.spacing(1.5, 2),
  margin: theme.spacing(0, 2),
  padding: theme.spacing(2, 2.25),
  borderRadius: 18,
  border: `1px solid ${REV_GOLD}59`,
  background: `linear-gradient(135deg, ${REV_GOLD}24, ${REV_GOLD}0a 55%, transparent)`,
  [theme.breakpoints.down('sm')]: {
    margin: theme.spacing(0, 1.5),
    padding: theme.spacing(1.75),
  },
}));

const FirstRevBadge = styled('div')({
  flexShrink: 0,
  width: 52,
  height: 52,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  color: '#2b1f06',
  background: REV_GOLD_FRAME,
  boxShadow: '0 6px 16px rgba(212, 172, 79, 0.35)',
  '& svg': { fontSize: 26 },
});

const FirstRevCopy = styled('div')({
  flex: '1 1 220px',
  minWidth: 0,
});

const FirstRevButton = styled(Button)({
  marginLeft: 'auto',
  borderRadius: 999,
  padding: '7px 18px',
  color: '#2b1f06',
  fontWeight: 800,
  textTransform: 'none',
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
  boxShadow: '0 4px 14px rgba(212, 172, 79, 0.35)',
  '&:hover': {
    background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
    filter: 'brightness(1.06)',
  },
});

// Names the day whose Revs the row shows, or says they're the latest; on
// your own profile, New Rev sits at its end.
const DayHeading = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  gap: theme.spacing(1),
  margin: theme.spacing(0, 2, -1),
  [theme.breakpoints.down('sm')]: {
    margin: theme.spacing(0, 1.5, -1),
  },
  '& > strong': { fontSize: 16, fontWeight: 800 },
  '& > span': {
    fontSize: 13,
    fontWeight: 600,
    color: theme.palette.text.secondary,
  },
  // Over the Revs beside the calendar, in a narrower column.
  '&[data-beside="true"]': {
    margin: 0,
    flexWrap: 'wrap',
    rowGap: 0,
  },
}));

// The calendar, with the featured Rev to its right, centred in a wide
// column. With none to show, the Revs themselves stand to its right and the
// calendar is smaller.
const CalendarRow = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 480px) clamp(118px, 38%, 236px)',
  justifyContent: 'center',
  alignItems: 'stretch',
  gap: theme.spacing(1.25),
  margin: theme.spacing(0, 2),
  [theme.breakpoints.down('sm')]: {
    gap: theme.spacing(1),
    margin: theme.spacing(0, 1.5),
  },
  '&[data-beside="true"]': {
    gridTemplateColumns: 'clamp(196px, 52%, 320px) minmax(0, 1fr)',
  },
  '&[data-alone="true"]': {
    gridTemplateColumns: 'minmax(0, 480px)',
  },
}));

// The Revs beside the calendar: their heading, then the row, as tall as the
// calendar.
const Beside = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  minWidth: 0,
});

const BesideRow = styled('div')({
  position: 'relative',
  flex: '1 1 auto',
  minHeight: 160,
});

/** The days whose every Rev has been watched on this device. */
function watchedDayKeys(
  revsByDay: Map<string, RevRow[]>,
  seen: Record<string, number>
): Set<string> {
  const watched = new Set<string>();
  revsByDay.forEach((revs, key) => {
    if (revs.length && revs.every((row) => seen[row.identifier])) {
      watched.add(key);
    }
  });
  return watched;
}

let dayHeadingFormat: Intl.DateTimeFormat | null = null;

function dayHeading(time: number): string {
  if (!dayHeadingFormat) {
    dayHeadingFormat = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }
  return dayHeadingFormat.format(new Date(time));
}

const Status = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(6, 2),
  textAlign: 'center',
}));

/**
 * A profile's Revs, at the top of its Posts: a row of Revs that scrolls
 * sideways, over a month calendar of every Rev the person has posted, and
 * the Rev they feature next to it. The row starts on their latest 10 Revs,
 * however old (the ring and top bar keep to the last 7 days'). A day tapped
 * shows that day instead, and Today goes back; other months show their
 * newest day, or the latest when they have none. Only the row's tiles load,
 * however many Revs there are. Someone who has never posted a Rev gets no
 * Revs here at all, except on their own profile: an invitation to post
 * their first.
 */
export function ProfileRevs({ userName }: { userName: string }) {
  const { auth } = useGlobal();
  const own = Boolean(auth?.name) && auth?.name === userName;
  const { rows, loading, error, refresh } = useUserRevArchive(userName);
  // Their ring: Revs from the last 7 days, known before the archive is.
  const ring = useRevRingState(userName);
  const openEditor = useSetAtom(revEditorOpenAtom);
  const setEditTarget = useSetAtom(revEditTargetAtom);
  const setViewer = useSetAtom(revViewerAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const store = useStore();
  const titleId = useId();
  const stripLabelId = useId();

  // The month picked with the chevrons. Until then, the newest Rev's month.
  const [picked, setPicked] = useState<{
    name: string;
    month: CalendarMonth;
  } | null>(null);
  const bounds = useMemo(() => archiveMonthBounds(rows), [rows]);
  const { year, month: monthNumber } = clampMonth(
    picked?.name === userName ? picked.month : newestRevMonth(rows),
    bounds.first,
    bounds.last
  );
  const month = useMemo(
    () => ({ year, month: monthNumber }),
    [year, monthNumber]
  );

  const revsByDay = useMemo(() => groupRevsByDay(rows), [rows]);
  // Someone else's days go grey once watched, and the Revs in the row not
  // watched yet are ringed in gold. Your own stay as they are.
  const seen = useAtomValue(revSeenAtom);
  const watchedDays = useMemo(
    () => (own ? undefined : watchedDayKeys(revsByDay, seen)),
    [own, revsByDay, seen]
  );
  const monthRows = useMemo(
    () => revsInMonth(rows, year, monthNumber),
    [rows, year, monthNumber]
  );
  // The day tapped on the calendar, while the month shown has it; else the
  // month's newest day.
  const [pickedDay, setPickedDay] = useState<{
    name: string;
    key: string;
  } | null>(null);
  // Their latest Revs, newest first, however long ago they were posted.
  const latestRows = useMemo(() => rows.slice(0, REV_PROFILE_LATEST), [rows]);
  const pickedKey =
    pickedDay?.name === userName &&
    monthRows.some((row) => dayKey(row.created) === pickedDay.key)
      ? pickedDay.key
      : null;
  // Until a day is tapped, the newest Rev's month shows the latest Revs, and
  // so does a month without any.
  const showLatest =
    !pickedKey &&
    latestRows.length > 0 &&
    (sameMonth(monthOf(latestRows[0].created), month) || !monthRows.length);
  const shownDay =
    pickedKey ??
    (showLatest || !monthRows[0] ? null : dayKey(monthRows[0].created));
  const dayRows = useMemo(
    () =>
      showLatest ? latestRows : shownDay ? (revsByDay.get(shownDay) ?? []) : [],
    [showLatest, latestRows, shownDay, revsByDay]
  );
  const dayRowsRef = useRef(dayRows);
  dayRowsRef.current = dayRows;

  const changeMonth = useCallback(
    (step: number) =>
      setPicked({
        name: userName,
        month: clampMonth(
          addMonths({ year, month: monthNumber }, step),
          bounds.first,
          bounds.last
        ),
      }),
    [userName, year, monthNumber, bounds]
  );

  // Back to this month, and to the latest Revs.
  const goToToday = useCallback(() => {
    setPicked({ name: userName, month: monthOf(Date.now()) });
    setPickedDay(null);
  }, [userName]);

  const openedRef = useRef<RevViewerRequest | null>(null);
  const openViewer = useCallback(
    (request: RevViewerRequest) => {
      openedRef.current = request;
      setViewer(request);
    },
    [setViewer]
  );

  // The viewer grows out of the day or tile that was tapped.
  const play = useCallback(
    (
      revs: RevRow[],
      startIdentifier: string | undefined,
      from: Element,
      openSheet?: RevViewerRequest['openSheet']
    ) => {
      if (!revs.length) return;
      openViewer({
        people: [{ name: userName, revs }],
        startIdentifier,
        origin: revOriginOf(from),
        openSheet,
      });
    },
    [userName, openViewer]
  );

  // The calendar and row follow the days played, so the viewer closes on
  // the day it stopped on, and shrinks back into it.
  const followDay = useCallback(
    (row: RevRow) => {
      const key = dayKey(row.created);
      const shown = monthOf(row.created);
      setPickedDay((current) =>
        current?.name === userName && current.key === key
          ? current
          : { name: userName, key }
      );
      setPicked((current) =>
        current?.name === userName && sameMonth(current.month, shown)
          ? current
          : { name: userName, month: shown }
      );
    },
    [userName]
  );

  // A day plays from its first Rev to its last, then on through every day
  // after it, up to their latest Rev, without closing in between.
  const playFromDay = useCallback(
    (
      key: string,
      startIdentifier: string,
      from: Element,
      openSheet?: RevViewerRequest['openSheet']
    ) => {
      const days = [...revsByDay.keys()]
        .filter((day) => day >= key)
        .sort()
        .map((day) => ({
          name: userName,
          revs: sortRevRows(revsByDay.get(day) ?? [], 'oldest'),
        }));
      if (!days.length) return;
      openViewer({
        people: days,
        days: true,
        startIdentifier,
        origin: revOriginOf(from),
        openSheet,
        onShow: followDay,
      });
    },
    [userName, revsByDay, openViewer, followDay]
  );

  // A day tapped plays on from its first Rev, and its Revs show in the row.
  const openDay = useCallback(
    (dayRevs: RevRow[], from: HTMLElement) => {
      const first = sortRevRows(dayRevs, 'oldest')[0];
      if (!first) return;
      const key = dayKey(first.created);
      setPickedDay({ name: userName, key });
      playFromDay(key, first.identifier, from);
    },
    [playFromDay, userName]
  );

  // A tile plays from that Rev on: through the latest Revs, or through its
  // day and on through the days after it.
  const rowShowsDayRef = useRef(false);
  rowShowsDayRef.current = !showLatest;
  const playFromTile = useCallback(
    (
      row: RevRow,
      from: HTMLElement,
      openSheet?: RevViewerRequest['openSheet']
    ) => {
      if (rowShowsDayRef.current) {
        playFromDay(dayKey(row.created), row.identifier, from, openSheet);
      } else {
        const latest = sortRevRows(dayRowsRef.current, 'oldest');
        play(latest, row.identifier, from, openSheet);
      }
    },
    [play, playFromDay]
  );
  const openRev = useCallback(
    (row: RevRow, from: HTMLElement) => playFromTile(row, from),
    [playFromTile]
  );

  // A tile's counts open that Rev with its replies (ready to add one to
  // someone else's) or its likes showing.
  const openSheet = useCallback(
    (row: RevRow, from: HTMLElement, sheet: 'replies' | 'likes') =>
      playFromTile(row, from, {
        tab: sheet,
        focus: sheet === 'replies' && !own,
      }),
    [playFromTile, own]
  );

  // Your own Revs can be deleted from the viewer, so look again once it
  // closes.
  useEffect(() => {
    if (!own) return;
    return store.sub(revViewerAtom, () => {
      const opened = openedRef.current;
      if (!opened || store.get(revViewerAtom) === opened) return;
      openedRef.current = null;
      void refresh();
    });
  }, [own, store, refresh]);

  // The Rev they feature by the calendar, if it's still among their Revs.
  const featured = useFeaturedRev(userName, rows.length > 0 || Boolean(ring));
  const featuredRow = useMemo(
    () =>
      featured.identifier
        ? (rows.find((row) => row.identifier === featured.identifier) ?? null)
        : null,
    [rows, featured.identifier]
  );
  const [picking, setPicking] = useState(false);

  // The featured Rev plays on its own.
  const openFeatured = useCallback(
    (row: RevRow, from: HTMLElement) => play([row], row.identifier, from),
    [play]
  );
  const openFeaturedSheet = useCallback(
    (row: RevRow, from: HTMLElement, sheet: 'replies' | 'likes') =>
      play([row], row.identifier, from, {
        tab: sheet,
        focus: sheet === 'replies' && !own,
      }),
    [play, own]
  );

  const removeRev = useDeleteRev();
  const [confirming, setConfirming] = useState<RevRow | null>(null);
  // Your own Rev's options, from its ⋯ button or a long press on it.
  const [menu, setMenu] = useState<{
    row: RevRow;
    anchor: HTMLElement;
    /** Opened on the featured Rev, which can be swapped for another. */
    featured?: boolean;
  } | null>(null);
  const openMenu = useCallback(
    (row: RevRow, anchor: HTMLElement) => setMenu({ row, anchor }),
    []
  );
  const openFeaturedMenu = useCallback(
    (row: RevRow, anchor: HTMLElement) =>
      setMenu({ row, anchor, featured: true }),
    []
  );
  const menuFeatured = Boolean(
    menu && menu.row.identifier === featured.identifier
  );

  // Features the Rev, or stops featuring the one featured.
  const toggleFeatured = () => {
    const row = menu?.row;
    setMenu(null);
    if (!row || !own) return;
    void featured.feature(
      row.identifier === featured.identifier ? null : row.identifier
    );
  };

  const editRev = () => {
    const row = menu?.row;
    setMenu(null);
    if (!row || !own) return;
    setEditTarget({
      row,
      document: peekArchivedRevDocument(row) ?? undefined,
    });
  };

  // Your own Rev becomes a Rev post, its photo or video attached; one not
  // yet loaded enough to tell which goes as its card.
  const shareToFeed = () => {
    const row = menu?.row;
    setMenu(null);
    if (!row) return;
    const item =
      own && row.name === auth?.name
        ? revPostItemFromRow(row, peekArchivedRevDocument(row))
        : null;
    setComposeSeed(
      item
        ? { revs: [item] }
        : { cards: [buildRevShareLink(row.name, row.identifier)] }
    );
  };

  // Gone from the grid and calendar at once; back if it doesn't go through.
  const deleteRev = () => {
    const row = confirming;
    setConfirming(null);
    if (!row || !own || row.name !== auth?.name) return;
    void removeRev(row, peekArchivedRevDocument(row));
  };

  // Your own profile, once it's sure you have no Revs yet.
  const firstRev = own && !rows.length && !loading && !error;
  // Someone else who has never posted a Rev gets no Revs here: the posts
  // start at the top. While Revs are found, or can't be, only someone whose
  // ring says they have some keeps the place.
  if (!rows.length && !firstRev && (!ring || (!loading && !error))) {
    return null;
  }

  if (firstRev) {
    return (
      <Root data-testid="profile-revs" aria-labelledby={titleId}>
        <FirstRev data-testid="profile-revs-first">
          <FirstRevBadge aria-hidden>
            <AddAPhotoRoundedIcon />
          </FirstRevBadge>
          <FirstRevCopy>
            <Typography
              id={titleId}
              component="h2"
              sx={{ fontSize: 16, fontWeight: 800, lineHeight: 1.25 }}
            >
              Add your first Rev today
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mt: 0.25, lineHeight: 1.4 }}
            >
              A photo or a short video, with words and stickers. It rings your
              avatar in gold for 7 days, and stays here on your calendar.
            </Typography>
          </FirstRevCopy>
          <FirstRevButton
            variant="contained"
            disableElevation
            startIcon={<AddRoundedIcon />}
            onClick={() => openEditor(true)}
            data-testid="profile-revs-new"
          >
            New Rev
          </FirstRevButton>
        </FirstRev>
      </Root>
    );
  }

  const newRevButton = own ? (
    <Button
      variant="contained"
      disableElevation
      startIcon={<AddRoundedIcon />}
      onClick={() => openEditor(true)}
      data-testid="profile-revs-new"
      sx={{
        alignSelf: 'center',
        ml: 'auto',
        borderRadius: 999,
        fontWeight: 700,
        px: 2.25,
        py: 0.75,
      }}
    >
      New Rev
    </Button>
  ) : null;

  let content: ReactNode;
  if (!rows.length && loading) {
    content = (
      <Status data-testid="profile-revs-loading" style={{ padding: 24 }}>
        <CircularProgress size={24} />
      </Status>
    );
  } else if (!rows.length && error) {
    content = (
      <Status data-testid="profile-revs-error">
        <Typography variant="body1" color="text.secondary">
          {error}
        </Typography>
        <Button onClick={() => void refresh()}>Try again</Button>
      </Status>
    );
  } else {
    // Your own profile keeps room for a featured Rev, to pick one. With no
    // featured Rev to show, the Revs stand beside the calendar instead.
    const slot = Boolean(featuredRow) || own;
    const beside = !slot && dayRows.length > 0;
    const heading = dayRows.length ? (
      <DayHeading
        id={stripLabelId}
        data-beside={beside ? 'true' : undefined}
        data-testid={showLatest ? 'profile-revs-latest' : 'profile-revs-day'}
      >
        <strong>
          {showLatest ? 'Latest Revs' : dayHeading(dayRows[0].created)}
        </strong>
        <span>
          {dayRows.length} {dayRows.length === 1 ? 'Rev' : 'Revs'}
        </span>
        {newRevButton}
      </DayHeading>
    ) : null;
    const strip = dayRows.length ? (
      <RevStrip
        rows={dayRows}
        labelledBy={stripLabelId}
        onOpen={openRev}
        onLongPress={own ? openMenu : undefined}
        onMore={own ? openMenu : undefined}
        own={own}
        onOpenSheet={openSheet}
        fill={beside}
        watched={own ? undefined : seen}
      />
    ) : null;
    content = (
      <>
        {beside ? null : (
          <>
            {heading}
            {strip}
          </>
        )}
        <CalendarRow
          data-beside={beside ? 'true' : undefined}
          data-alone={slot || beside ? undefined : 'true'}
          data-testid="profile-revs-calendar-row"
        >
          <RevCalendar
            month={month}
            revsByDay={revsByDay}
            canGoBack={monthIndex(month) > monthIndex(bounds.first)}
            canGoForward={monthIndex(month) < monthIndex(bounds.last)}
            onChangeMonth={changeMonth}
            onToday={goToToday}
            onOpenDay={openDay}
            selectedDay={shownDay}
            watchedDays={watchedDays}
          />
          {slot ? (
            <FeaturedRevSlot
              row={featuredRow}
              own={own}
              known={featured.known}
              onOpen={openFeatured}
              onOpenSheet={openFeaturedSheet}
              onMore={openFeaturedMenu}
              onPick={() => setPicking(true)}
            />
          ) : null}
          {beside ? (
            <Beside data-testid="profile-revs-beside">
              {heading}
              <BesideRow>{strip}</BesideRow>
            </Beside>
          ) : null}
        </CalendarRow>
      </>
    );
  }

  return (
    <Root data-testid="profile-revs" aria-label="Revs">
      {/* New Rev sits on the row's heading, once there is a row. */}
      {newRevButton && !dayRows.length ? <Header>{newRevButton}</Header> : null}
      {/* Likes from watching Revs wait here for one approval; a tile's heart
          asks Hub straight away. */}
      <RevPendingNotice />
      {content}
      <Menu
        anchorEl={menu?.anchor}
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
      >
        <MenuItem onClick={editRev}>
          <ListItemIcon>
            <EditOutlinedIcon fontSize="small" />
          </ListItemIcon>
          Edit Rev
        </MenuItem>
        <MenuItem onClick={shareToFeed}>
          <ListItemIcon>
            <PostAddOutlinedIcon fontSize="small" />
          </ListItemIcon>
          Share to feed
        </MenuItem>
        <MenuItem onClick={toggleFeatured}>
          <ListItemIcon>
            {menuFeatured ? (
              <StarOutlineRoundedIcon fontSize="small" />
            ) : (
              <StarRoundedIcon fontSize="small" />
            )}
          </ListItemIcon>
          {menuFeatured ? 'Remove from featured' : 'Feature on profile'}
        </MenuItem>
        {menu?.featured ? (
          <MenuItem
            onClick={() => {
              setMenu(null);
              setPicking(true);
            }}
          >
            <ListItemIcon>
              <SwapHorizRoundedIcon fontSize="small" />
            </ListItemIcon>
            Change featured Rev
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            const row = menu?.row;
            setMenu(null);
            if (row) setConfirming(row);
          }}
          sx={{ color: 'error.main' }}
        >
          <ListItemIcon sx={{ color: 'inherit' }}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          Delete Rev
        </MenuItem>
      </Menu>
      <FeaturedRevPicker
        open={picking}
        rows={rows}
        featuredIdentifier={featuredRow?.identifier ?? null}
        onPick={(row) => {
          setPicking(false);
          if (row.identifier !== featured.identifier) {
            void featured.feature(row.identifier);
          }
        }}
        onClose={() => setPicking(false)}
      />
      <ConfirmDialog
        open={Boolean(confirming)}
        title="Delete this Rev?"
        message="It will be removed from QDN for everyone. This can't be undone."
        confirmText="Delete"
        onConfirm={() => void deleteRev()}
        onCancel={() => setConfirming(null)}
      />
    </Root>
  );
}
