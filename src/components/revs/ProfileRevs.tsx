import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button, CircularProgress, Typography } from '@mui/material';
import { styled } from '@mui/system';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { useSetAtom, useStore } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import type { QortalMetadata } from 'qapp-core';
import { ConfirmDialog } from '../ConfirmDialog';
import { LoaderState } from '../LoaderState';
import { RevCalendar } from './RevCalendar';
import { RevGrid } from './RevGrid';
import { RevPendingNotice } from './RevPendingNotice';
import { refreshRevTray } from '../../hooks/useRevTray';
import {
  peekArchivedRevDocument,
  useUserRevArchive,
} from '../../hooks/useUserRevArchive';
import {
  dropRevAtom,
  revEditorOpenAtom,
  revOriginOf,
  revViewerAtom,
  type RevViewerRequest,
} from '../../state/global/revs';
import {
  addMonths,
  archiveMonthBounds,
  clampMonth,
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
import {
  fetchRevDocument,
  revResources,
  type RevRow,
} from '../../utils/revQdn';
import { forgetRev } from '../../utils/revReadiness';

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
 * calendar, with that month's Revs in a grid underneath.
 */
export function ProfileRevs({ userName }: { userName: string }) {
  const { auth, lists } = useGlobal();
  const own = Boolean(auth?.name) && auth?.name === userName;
  const { rows, loading, error, refresh, removeRow } =
    useUserRevArchive(userName);
  const openEditor = useSetAtom(revEditorOpenAtom);
  const setViewer = useSetAtom(revViewerAtom);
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
  const monthRowsRef = useRef(monthRows);
  monthRowsRef.current = monthRows;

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

  // A day plays from its first Rev to its last.
  const openDay = useCallback(
    (dayRevs: RevRow[], from: HTMLElement) => {
      const ordered = sortRevRows(dayRevs, 'oldest');
      play(ordered, ordered[0]?.identifier, from);
    },
    [play]
  );

  // A tile plays from that Rev on, through the rest of the month.
  const openRev = useCallback(
    (row: RevRow, from: HTMLElement) =>
      play(sortRevRows(monthRowsRef.current, 'oldest'), row.identifier, from),
    [play]
  );

  // A tile's counts open that Rev with its replies (ready to add one to
  // someone else's) or its likes showing.
  const openSheet = useCallback(
    (row: RevRow, from: HTMLElement, sheet: 'replies' | 'likes') =>
      play(sortRevRows(monthRowsRef.current, 'oldest'), row.identifier, from, {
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

  const dropRev = useSetAtom(dropRevAtom);
  const [confirming, setConfirming] = useState<RevRow | null>(null);
  const askToDelete = useCallback((row: RevRow) => setConfirming(row), []);

  const deleteRev = async () => {
    const row = confirming;
    setConfirming(null);
    if (!row || !own || row.name !== auth?.name) return;
    try {
      const document =
        peekArchivedRevDocument(row) ??
        (await fetchRevDocument(row.name, row.identifier));
      if (!document) throw new Error('This Rev could not be found');
      await lists.deleteResource(
        revResources(document, row.identifier) as unknown as QortalMetadata[]
      );
      removeRow(row.identifier);
      forgetRev(row.identifier);
      dropRev(row.identifier);
      showSuccess('Rev deleted');
      refreshRevTray();
    } catch {
      showError("This Rev couldn't be deleted. Try again.");
    }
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
        />
        {monthRows.length ? (
          <RevGrid
            rows={monthRows}
            onOpen={openRev}
            onLongPress={own ? askToDelete : undefined}
            own={own}
            onOpenSheet={openSheet}
          />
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
