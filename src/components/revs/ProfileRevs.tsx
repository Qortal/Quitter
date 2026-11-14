import {
  useCallback,
  useEffect,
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
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PostAddOutlinedIcon from '@mui/icons-material/PostAddOutlined';
import { useSetAtom, useStore } from 'jotai';
import { useGlobal } from 'qapp-core';
import { ConfirmDialog } from '../ConfirmDialog';
import { LoaderState } from '../LoaderState';
import { RevCalendar } from './RevCalendar';
import { RevGrid } from './RevGrid';
import { RevPendingNotice } from './RevPendingNotice';
import { useDeleteRev } from '../../hooks/useDeleteRev';
import {
  peekArchivedRevDocument,
  useUserRevArchive,
} from '../../hooks/useUserRevArchive';
import {
  revEditorOpenAtom,
  revEditTargetAtom,
  revOriginOf,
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
  monthTitle,
  newestRevMonth,
  revsInMonth,
  sameMonth,
  type CalendarMonth,
} from '../../utils/revCalendar';
import { sortRevRows } from '../../utils/revOrder';
import type { RevRow } from '../../utils/revQdn';
import { buildRevShareLink } from '../../utils/revShareLinks';
import { composeSeedAtom } from '../../state/global/composeSeed';

const Root = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
}));

const Toolbar = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'flex-end',
  padding: theme.spacing(0, 2),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0, 1.5),
  },
}));

// Names the day whose Revs the grid shows.
const DayHeading = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'baseline',
  gap: theme.spacing(1),
  margin: theme.spacing(0, 2, -0.5),
  [theme.breakpoints.down('sm')]: {
    margin: theme.spacing(0, 1.5, -0.5),
  },
  '& > strong': { fontSize: 16, fontWeight: 800 },
  '& > span': {
    fontSize: 13,
    fontWeight: 600,
    color: theme.palette.text.secondary,
  },
}));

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

function emptyMonthMessage(
  userName: string,
  own: boolean,
  month: CalendarMonth,
  title: { month: string; year: string }
): string {
  if (sameMonth(month, monthOf(Date.now()))) {
    return own
      ? 'Revs you post this month show up here.'
      : `${userName} hasn't posted a Rev this month.`;
  }
  const when = `${title.month} ${title.year}`;
  return own
    ? `You didn't post any Revs in ${when}.`
    : `${userName} didn't post any Revs in ${when}.`;
}

/**
 * A profile's Revs tab: every Rev the person has posted, on a month
 * calendar, with one day's Revs in a grid underneath: the newest day, or
 * the day tapped. Only that day's tiles load, however many Revs there are.
 */
export function ProfileRevs({ userName }: { userName: string }) {
  const { auth } = useGlobal();
  const own = Boolean(auth?.name) && auth?.name === userName;
  const { rows, loading, error, refresh } = useUserRevArchive(userName);
  const openEditor = useSetAtom(revEditorOpenAtom);
  const setEditTarget = useSetAtom(revEditTargetAtom);
  const setViewer = useSetAtom(revViewerAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const store = useStore();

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
  const shownDay = useMemo(() => {
    if (
      pickedDay?.name === userName &&
      monthRows.some((row) => dayKey(row.created) === pickedDay.key)
    ) {
      return pickedDay.key;
    }
    return monthRows[0] ? dayKey(monthRows[0].created) : null;
  }, [pickedDay, userName, monthRows]);
  const dayRows = useMemo(
    () => (shownDay ? (revsByDay.get(shownDay) ?? []) : []),
    [shownDay, revsByDay]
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

  const goToToday = useCallback(
    () => setPicked({ name: userName, month: monthOf(Date.now()) }),
    [userName]
  );

  const openedRef = useRef<RevViewerRequest | null>(null);
  // The viewer grows out of the day or tile that was tapped.
  const play = useCallback(
    (
      revs: RevRow[],
      startIdentifier: string | undefined,
      from: Element,
      openSheet?: RevViewerRequest['openSheet']
    ) => {
      if (!revs.length) return;
      const request: RevViewerRequest = {
        people: [{ name: userName, revs }],
        startIdentifier,
        origin: revOriginOf(from),
        openSheet,
      };
      openedRef.current = request;
      setViewer(request);
    },
    [userName, setViewer]
  );

  // A day plays from its first Rev to its last, and its Revs show below.
  const openDay = useCallback(
    (dayRevs: RevRow[], from: HTMLElement) => {
      const ordered = sortRevRows(dayRevs, 'oldest');
      if (ordered[0]) {
        setPickedDay({ name: userName, key: dayKey(ordered[0].created) });
      }
      play(ordered, ordered[0]?.identifier, from);
    },
    [play, userName]
  );

  // A tile plays from that Rev on, through the rest of its day.
  const openRev = useCallback(
    (row: RevRow, from: HTMLElement) =>
      play(sortRevRows(dayRowsRef.current, 'oldest'), row.identifier, from),
    [play]
  );

  // A tile's counts open that Rev with its replies (ready to add one to
  // someone else's) or its likes showing.
  const openSheet = useCallback(
    (row: RevRow, from: HTMLElement, sheet: 'replies' | 'likes') =>
      play(sortRevRows(dayRowsRef.current, 'oldest'), row.identifier, from, {
        tab: sheet,
        focus: sheet === 'replies' && !own,
      }),
    [play, own]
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

  const removeRev = useDeleteRev();
  const [confirming, setConfirming] = useState<RevRow | null>(null);
  // Your own Rev's options, from its ⋯ button or a long press on it.
  const [menu, setMenu] = useState<{
    row: RevRow;
    anchor: HTMLElement;
  } | null>(null);
  const openMenu = useCallback(
    (row: RevRow, anchor: HTMLElement) => setMenu({ row, anchor }),
    []
  );

  const editRev = () => {
    const row = menu?.row;
    setMenu(null);
    if (!row || !own) return;
    setEditTarget({
      row,
      document: peekArchivedRevDocument(row) ?? undefined,
    });
  };

  // A new post with the Rev's card, for the feed.
  const shareToFeed = () => {
    const row = menu?.row;
    setMenu(null);
    if (!row) return;
    setComposeSeed({ cards: [buildRevShareLink(row.name, row.identifier)] });
  };

  // Gone from the grid and calendar at once; back if it doesn't go through.
  const deleteRev = () => {
    const row = confirming;
    setConfirming(null);
    if (!row || !own || row.name !== auth?.name) return;
    void removeRev(row, peekArchivedRevDocument(row));
  };

  let content: ReactNode;
  if (!rows.length && loading) {
    content = (
      <Status data-testid="profile-revs-loading">
        <CircularProgress size={28} />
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
  } else if (!rows.length) {
    content = (
      <div data-testid="profile-revs-empty">
        <LoaderState
          status="NO_RESULTS"
          emptyIcon="📸"
          emptyTitle="No Revs yet"
          emptyMessage={
            own
              ? 'Every Rev you post stays here, on your calendar.'
              : `${userName} hasn't posted any Revs yet.`
          }
        />
      </div>
    );
  } else {
    const title = monthTitle(year, monthNumber);
    content = (
      <>
        <RevCalendar
          month={month}
          revsByDay={revsByDay}
          canGoBack={monthIndex(month) > monthIndex(bounds.first)}
          canGoForward={monthIndex(month) < monthIndex(bounds.last)}
          onChangeMonth={changeMonth}
          onToday={goToToday}
          onOpenDay={openDay}
          selectedDay={shownDay}
        />
        {dayRows.length ? (
          <>
            <DayHeading data-testid="profile-revs-day">
              <strong>{dayHeading(dayRows[0].created)}</strong>
              <span>
                {dayRows.length} {dayRows.length === 1 ? 'Rev' : 'Revs'}
              </span>
            </DayHeading>
            <RevGrid
              rows={dayRows}
              onOpen={openRev}
              onLongPress={own ? openMenu : undefined}
              onMore={own ? openMenu : undefined}
              own={own}
              onOpenSheet={openSheet}
            />
          </>
        ) : (
          <div data-testid="profile-revs-month-empty">
            <LoaderState
              status="NO_RESULTS"
              emptyIcon="🗓️"
              emptyTitle={`No Revs in ${title.month}`}
              emptyMessage={emptyMonthMessage(userName, own, month, title)}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <Root data-testid="profile-revs">
      {own ? (
        <Toolbar>
          <Button
            variant="contained"
            disableElevation
            startIcon={<AddRoundedIcon />}
            onClick={() => openEditor(true)}
            data-testid="profile-revs-new"
            sx={{ borderRadius: 999, fontWeight: 700, px: 2.25, py: 0.75 }}
          >
            New Rev
          </Button>
        </Toolbar>
      ) : null}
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
