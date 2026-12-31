import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  searchRevRows: vi.fn(),
  fetchRevDocument: vi.fn(),
}));

vi.mock('../../utils/revReadiness', () => ({
  forgetRev: vi.fn(),
  prepareRev: vi.fn(async () => null),
}));

vi.mock('../../hooks/useRevTray', () => ({
  refreshRevTray: vi.fn(),
}));

import { showError, showSuccess, useGlobal } from 'qapp-core';
import { ProfileRevs } from '../../components/revs/ProfileRevs';
import { LONG_PRESS_MS } from '../../hooks/useLongPress';
import { refreshRevTray } from '../../hooks/useRevTray';
import { resetRevArchives } from '../../hooks/useUserRevArchive';
import {
  revEditorOpenAtom,
  revEditTargetAtom,
  revSeenAtom,
  revTrayEntriesAtom,
  revViewerAtom,
  type RevTrayEntry,
} from '../../state/global/revs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { composeSeedAtom } from '../../state/global/composeSeed';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { monthTitle } from '../../utils/revCalendar';
import type { RevDocument, RevTextLayer } from '../../utils/revLayers';
import {
  fetchRevDocument,
  searchRevRows,
  type RevRow,
} from '../../utils/revQdn';
import { forgetRev } from '../../utils/revReadiness';

// Today is 20 March 2026 in every test.
const TODAY = new Date(2026, 2, 20, 12);
const at = (month: number, day: number, hour = 12) =>
  new Date(2026, month, day, hour).getTime();

function rev(
  identifier: string,
  created: number,
  extra: Partial<RevRow> = {}
): RevRow {
  return { name: 'ann', identifier, created, ...extra };
}

// Newest first, as the search lists them.
const M10 = rev('m10', at(2, 10, 18));
const M3B = rev('m3b', at(2, 3, 20), { type: 'video', durationMs: 42_000 });
const M3A = rev('m3a', at(2, 3, 9), { type: 'image', durationMs: 6000 });
const F14 = rev('f14', at(1, 14));
const ROWS = [M10, M3B, M3A, F14];

// A set shared on 5 March. The node gave its Revs times in no particular
// order, so the first one landed last.
const place = (batchIndex: number) => ({ batchId: 'set1', batchIndex });
const S0 = rev('s0', at(2, 5, 10) + 5, place(0));
const S1 = rev('s1', at(2, 5, 10) + 1, place(1));
const S2 = rev('s2', at(2, 5, 10) + 3, place(2));

const caption: RevTextLayer = {
  id: 'caption',
  type: 'text',
  z: 1,
  x: 540,
  y: 400,
  scale: 1,
  rotation: 0,
  text: 'Hello from March',
  style: 'classic',
  color: '#ffffff',
  background: 'none',
  align: 'center',
  size: 72,
};

function revDocument(
  name: string,
  identifier: string,
  layers: RevDocument['layers'] = []
): RevDocument {
  return {
    version: 1,
    name,
    createdAt: at(2, 1),
    media: {
      type: 'image',
      service: 'IMAGE',
      identifier: `${identifier}_m`,
      mimeType: 'image/webp',
      width: 1080,
      height: 1920,
    },
    poster: {
      service: 'IMAGE',
      identifier: `${identifier}_p`,
      width: 360,
      height: 640,
    },
    frame: {
      background: 'blur',
      media: { x: 540, y: 960, scale: 1, rotation: 0 },
    },
    durationMs: 6000,
    layers,
    mentions: [],
  };
}

const deleteResource = vi.fn(async () => true);

function renderRevs({
  userName = 'ann',
  authName = 'viewer',
  rows = ROWS,
  tray = [],
  seen = {},
}: {
  userName?: string;
  authName?: string;
  rows?: RevRow[];
  tray?: RevTrayEntry[];
  /** Revs watched on this device. */
  seen?: Record<string, number>;
} = {}) {
  vi.mocked(searchRevRows).mockResolvedValue(rows);
  const global = makeGlobalMock({ authName });
  vi.mocked(useGlobal).mockReturnValue({
    ...global,
    lists: { ...global.lists, deleteResource },
  } as unknown as ReturnType<typeof useGlobal>);
  const store = createTestStore();
  store.set(revViewerAtom, null);
  store.set(revEditorOpenAtom, false);
  store.set(revEditTargetAtom, null);
  store.set(revTrayEntriesAtom, tray);
  store.set(revSeenAtom, seen);
  const Wrapper = jotaiWrapper(store);
  const view = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <ProfileRevs userName={userName} />
      </ThemeProvider>
    </Wrapper>
  );
  return { store, ...view };
}

const titleOf = (month: number) => {
  const title = monthTitle(2026, month);
  return `${title.month} ${title.year}`;
};

const tileIds = () =>
  screen
    .getAllByTestId('rev-tile')
    .map((tile) => tile.getAttribute('data-identifier'));

const tile = (identifier: string) =>
  screen
    .getAllByTestId('rev-tile')
    .find((item) => item.getAttribute('data-identifier') === identifier)!;

const day = (key: string) =>
  screen
    .getByTestId('rev-calendar-days')
    .querySelector(`[data-day="${key}"]`) as HTMLElement | null;

const dayName = (time: number) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date(time));

describe('ProfileRevs', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    resetRevArchives();
    deleteResource.mockClear();
    vi.mocked(fetchRevDocument).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps out of Posts until it knows there are Revs', async () => {
    renderRevs();
    expect(screen.queryByTestId('profile-revs')).not.toBeInTheDocument();
    expect(await screen.findByTestId('rev-calendar')).toBeInTheDocument();
    expect(searchRevRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ name: 'ann', limit: 500 })
    );
  });

  it("puts each day's newest poster on the calendar", async () => {
    renderRevs();
    expect(await screen.findByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
    const third = day('2026-03-03')!;
    expect(third.tagName).toBe('BUTTON');
    expect(third).toHaveAttribute('data-revs', '2');
    expect(third.querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining('/m3b_p')
    );
    // The day's number and how many Revs it holds.
    expect(third).toHaveTextContent('32');

    const tenth = day('2026-03-10')!;
    expect(tenth.tagName).toBe('BUTTON');
    expect(tenth).toHaveTextContent(/^10$/);

    expect(day('2026-03-04')?.tagName).toBe('SPAN');
    expect(
      screen.getByTestId('rev-calendar-days').querySelectorAll('button')
    ).toHaveLength(2);
    expect(screen.getByTestId('rev-calendar-summary')).toHaveTextContent(
      '3 Revs · 2 days'
    );
    expect(day('2026-03-20')).toHaveAttribute('data-today', 'true');
    expect(day('2026-03-21')).toHaveAttribute('data-future', 'true');
    expect(day('2026-03-19')).not.toHaveAttribute('data-future');
  });

  it('shows the latest Revs in the row, then the day tapped, and pages between months', async () => {
    renderRevs();
    await screen.findByTestId('rev-strip');
    // The latest Revs, however old, and no day picked out.
    expect(tileIds()).toEqual(['m10', 'm3b', 'm3a', 'f14']);
    expect(screen.getByTestId('profile-revs-latest')).toHaveTextContent(
      'Latest Revs4 Revs'
    );
    expect(day('2026-03-10')).not.toHaveAttribute('data-selected');

    // A day tapped shows its Revs below, newest first.
    fireEvent.click(day('2026-03-03')!);
    expect(tileIds()).toEqual(['m3b', 'm3a']);
    expect(day('2026-03-03')).toHaveAttribute('data-selected', 'true');
    expect(day('2026-03-10')).not.toHaveAttribute('data-selected');
    expect(screen.getByTestId('profile-revs-day')).toHaveTextContent(
      `${dayName(M3A.created)}2 Revs`
    );
    // March is this month, so there is nothing after it.
    expect(screen.getByTestId('rev-calendar-next')).toBeDisabled();
    expect(screen.getByTestId('rev-calendar-prev')).toBeEnabled();
    expect(screen.getByTestId('rev-calendar-today')).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(screen.getByTestId('rev-calendar-prev'));
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(1)
    );
    expect(tileIds()).toEqual(['f14']);
    expect(screen.getByTestId('rev-calendar-summary')).toHaveTextContent(
      '1 Rev · 1 day'
    );
    // February holds the first Rev, so there is nothing before it.
    expect(screen.getByTestId('rev-calendar-prev')).toBeDisabled();
    expect(screen.getByTestId('rev-calendar-next')).toBeEnabled();
    expect(screen.getByTestId('rev-calendar-today')).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByTestId('rev-calendar-days')).toHaveAttribute(
      'data-slide',
      'prev'
    );

    // Back in its month, the day tapped is shown again.
    fireEvent.click(screen.getByTestId('rev-calendar-next'));
    expect(tileIds()).toEqual(['m3b', 'm3a']);

    // Today starts over, on the latest Revs.
    fireEvent.click(screen.getByTestId('rev-calendar-prev'));
    fireEvent.click(screen.getByTestId('rev-calendar-today'));
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
    expect(tileIds()).toEqual(['m10', 'm3b', 'm3a', 'f14']);
  });

  it('starts on the latest 10 Revs side by side, however old', async () => {
    const C18 = rev('c18', at(2, 18, 9));
    const C15B = rev('c15b', at(2, 15, 20));
    const C15A = rev('c15a', at(2, 15, 8));
    const { store } = renderRevs({ rows: [C18, C15B, C15A, M10, F14] });
    await screen.findByTestId('rev-strip');
    expect(tileIds()).toEqual(['c18', 'c15b', 'c15a', 'm10', 'f14']);
    expect(screen.getByTestId('profile-revs-latest')).toHaveTextContent(
      'Latest Revs5 Revs'
    );
    expect(screen.queryByTestId('profile-revs-day')).toBeNull();
    expect(
      screen
        .getByTestId('rev-calendar-days')
        .querySelector('[data-selected="true"]')
    ).toBeNull();

    // A tile plays them all from that Rev, oldest first.
    fireEvent.click(tile('c15b'));
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [{ name: 'ann', revs: [F14, M10, C15A, C15B, C18] }],
      startIdentifier: 'c15b',
    });

    // A day tapped shows just that day, and Today goes back.
    act(() => store.set(revViewerAtom, null));
    fireEvent.click(day('2026-03-15')!);
    expect(tileIds()).toEqual(['c15b', 'c15a']);
    expect(day('2026-03-15')).toHaveAttribute('data-selected', 'true');
    fireEvent.click(screen.getByTestId('rev-calendar-today'));
    expect(tileIds()).toEqual(['c18', 'c15b', 'c15a', 'm10', 'f14']);
  });

  it('shows no more than the latest 10', async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      rev(`r${index}`, at(2, 19, 20) - index * 60_000)
    );
    renderRevs({ rows: many });
    await screen.findByTestId('rev-strip');
    expect(tileIds()).toEqual(many.slice(0, 10).map((row) => row.identifier));
    expect(screen.getByTestId('profile-revs-latest')).toHaveTextContent(
      'Latest Revs10 Revs'
    );
  });

  it('shows another month by its newest day', async () => {
    vi.setSystemTime(new Date(2026, 3, 2, 12));
    const A1 = rev('a1', at(3, 1, 10));
    const M30 = rev('m30', at(2, 30, 10));
    renderRevs({ rows: [A1, M30, M10] });
    await screen.findByTestId('rev-strip');
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(3)
    );
    expect(tileIds()).toEqual(['a1', 'm30', 'm10']);
    fireEvent.click(screen.getByTestId('rev-calendar-prev'));
    expect(tileIds()).toEqual(['m30']);
    expect(day('2026-03-30')).toHaveAttribute('data-selected', 'true');
  });

  it('marks video tiles with their length', async () => {
    renderRevs();
    await screen.findByTestId('rev-strip');
    fireEvent.click(day('2026-03-03')!);
    expect(
      within(tile('m3b')).getByTestId('rev-tile-length')
    ).toHaveTextContent('0:42');
    expect(
      within(tile('m3a')).queryByTestId('rev-tile-length')
    ).not.toBeInTheDocument();
    expect(tile('m3b').querySelector('img')).toHaveAttribute('loading', 'lazy');
  });

  it("draws a Rev's text over its poster", async () => {
    vi.mocked(fetchRevDocument).mockImplementation(async (name, identifier) =>
      revDocument(name, identifier, identifier === 'm10' ? [caption] : [])
    );
    renderRevs();
    await screen.findByTestId('rev-strip');
    const layers = await within(tile('m10')).findByTestId('rev-tile-layers');
    expect(layers).toHaveTextContent('Hello from March');
    // A Rev with nothing on top keeps just its poster.
    fireEvent.click(day('2026-03-03')!);
    await waitFor(() =>
      expect(fetchRevDocument).toHaveBeenCalledWith('ann', 'm3a')
    );
    expect(
      within(tile('m3a')).queryByTestId('rev-tile-layers')
    ).not.toBeInTheDocument();
  });

  it('fetches a tile’s text only once it comes into view', async () => {
    const observers: FakeObserver[] = [];
    class FakeObserver {
      elements = new Set<Element>();
      constructor(public callback: IntersectionObserverCallback) {
        observers.push(this);
      }
      observe(element: Element) {
        this.elements.add(element);
      }
      unobserve(element: Element) {
        this.elements.delete(element);
      }
      disconnect() {
        this.elements.clear();
      }
      takeRecords() {
        return [];
      }
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    renderRevs({ rows: [M3B, M3A, F14] });
    await screen.findByTestId('rev-strip');
    expect(fetchRevDocument).not.toHaveBeenCalled();
    // The strip's own watcher; the calendar's days watch for themselves.
    const observer = observers.find((each) => each.elements.has(tile('m3b')))!;
    expect(observer.elements.size).toBe(3);

    act(() => {
      observer.callback(
        [
          {
            isIntersecting: true,
            target: tile('m3b'),
          } as unknown as IntersectionObserverEntry,
        ],
        observer as unknown as IntersectionObserver
      );
    });
    await waitFor(() => expect(fetchRevDocument).toHaveBeenCalledTimes(1));
    expect(fetchRevDocument).toHaveBeenCalledWith('ann', 'm3b');
    expect(observer.elements.has(tile('m3b'))).toBe(false);
  });

  it('changes month with a sideways swipe', async () => {
    renderRevs();
    const calendar = await screen.findByTestId('rev-calendar');
    // Its sideways swipes never change the profile tab.
    expect(calendar).toHaveAttribute('data-no-tab-swipe');
    const swipe = (id: number, from: number, to: number) => {
      fireEvent.pointerDown(calendar, {
        pointerId: id,
        pointerType: 'touch',
        clientX: from,
        clientY: 100,
      });
      fireEvent.pointerUp(calendar, {
        pointerId: id,
        pointerType: 'touch',
        clientX: to,
        clientY: 108,
      });
    };

    // To the right: the month before.
    swipe(1, 100, 220);
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(1)
    );
    // Too short to count.
    swipe(2, 220, 190);
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(1)
    );
    // To the left: the month after.
    swipe(3, 220, 100);
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
    expect(screen.getByTestId('rev-calendar-days')).toHaveAttribute(
      'data-slide',
      'next'
    );
    // Nothing comes after this month.
    swipe(4, 220, 100);
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
  });

  it('keeps the latest Revs in the row while a month has none', async () => {
    renderRevs({ rows: [rev('j12', at(0, 12))] });
    // It opens on the month of the newest Rev.
    expect(await screen.findByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(0)
    );
    expect(tileIds()).toEqual(['j12']);

    fireEvent.click(screen.getByTestId('rev-calendar-next'));
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(1)
    );
    expect(screen.getByTestId('rev-calendar-summary')).toHaveTextContent(
      'No Revs this month'
    );
    expect(screen.getByTestId('profile-revs-latest')).toHaveTextContent(
      'Latest Revs1 Rev'
    );
    expect(tileIds()).toEqual(['j12']);

    fireEvent.click(screen.getByTestId('rev-calendar-today'));
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
    expect(tileIds()).toEqual(['j12']);
  });

  it('heads Posts as its own Revs section, named by its row alone', async () => {
    renderRevs();
    expect(
      await screen.findByRole('region', { name: 'Revs' })
    ).toContainElement(await screen.findByTestId('rev-calendar'));
    expect(screen.getByTestId('profile-revs-latest')).toHaveTextContent(
      'Latest Revs'
    );
    expect(screen.queryByRole('heading', { name: 'Revs' })).toBeNull();
  });

  it('keeps New Rev on your own Latest Revs heading', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    const heading = await screen.findByTestId('profile-revs-latest');
    fireEvent.click(within(heading).getByRole('button', { name: 'New Rev' }));
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('leaves Posts alone for someone who has never posted a Rev', async () => {
    renderRevs({ rows: [] });
    await waitFor(() =>
      expect(screen.queryByTestId('profile-revs')).not.toBeInTheDocument()
    );
    expect(screen.queryByTestId('rev-calendar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-revs-new')).not.toBeInTheDocument();
  });

  it('invites your own profile to its first Rev, instead of an empty calendar', async () => {
    const { store } = renderRevs({ authName: 'ann', rows: [] });
    const card = await screen.findByTestId('profile-revs-first');
    expect(
      screen.getByRole('region', { name: 'Add your first Rev today' })
    ).toContainElement(card);
    expect(screen.queryByTestId('rev-calendar')).not.toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'New Rev' }));
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('shows the Revs the top bar knows at once, before the search', async () => {
    vi.mocked(searchRevRows).mockImplementation(() => new Promise(() => {}));
    renderRevs({
      tray: [
        {
          name: 'ann',
          revs: [M10],
          newestAt: M10.created,
          followed: true,
          own: false,
        },
      ],
    });
    expect(screen.getByTestId('rev-calendar')).toBeInTheDocument();
    expect(tileIds()).toEqual(['m10']);
  });

  it('plays the day from the tile tapped, oldest first', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-strip');
    fireEvent.click(day('2026-03-03')!);
    fireEvent.click(tile('m3b'));
    expect(store.get(revViewerAtom)).toEqual({
      people: [
        { name: 'ann', revs: [M3A, M3B] },
        { name: 'ann', revs: [M10] },
      ],
      days: true,
      startIdentifier: 'm3b',
      onShow: expect.any(Function),
    });
  });

  it('plays a day from its first Rev, then on through the days after it', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-calendar');
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(day('2026-02-14')!);
    expect(store.get(revViewerAtom)).toEqual({
      people: [
        { name: 'ann', revs: [F14] },
        { name: 'ann', revs: [M3A, M3B] },
        { name: 'ann', revs: [M10] },
      ],
      days: true,
      startIdentifier: 'f14',
      onShow: expect.any(Function),
    });
  });

  it('plays a set from its day in the order it was shared, with its last Rev as the cover', async () => {
    const { store } = renderRevs({ rows: [M10, S0, S2, S1, M3B, M3A, F14] });
    await screen.findByTestId('rev-calendar');
    const fifth = day('2026-03-05')!;
    expect(fifth).toHaveAttribute('data-revs', '3');
    expect(fifth.querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining('/s2_p')
    );
    fireEvent.click(fifth);
    expect(store.get(revViewerAtom)).toEqual({
      people: [
        { name: 'ann', revs: [S0, S1, S2] },
        { name: 'ann', revs: [M10] },
      ],
      days: true,
      startIdentifier: 's0',
      onShow: expect.any(Function),
    });
  });

  it('plays a set within its day in the order it was shared', async () => {
    const { store } = renderRevs({ rows: [M10, S2, S1, S0, M3B, M3A, F14] });
    await screen.findByTestId('rev-strip');
    fireEvent.click(day('2026-03-05')!);
    // Newest first, as the search lists them: a set in reverse.
    expect(tileIds()).toEqual(['s2', 's1', 's0']);
    fireEvent.click(tile('s1'));
    expect(store.get(revViewerAtom)).toEqual({
      people: [
        { name: 'ann', revs: [S0, S1, S2] },
        { name: 'ann', revs: [M10] },
      ],
      days: true,
      startIdentifier: 's1',
      onShow: expect.any(Function),
    });
  });

  it('follows the days played, to close on the day it stopped on', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-calendar');
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(day('2026-02-14')!);
    // The viewer plays on into March.
    act(() => store.get(revViewerAtom)!.onShow!(M10));
    expect(screen.getByRole('group', { name: titleOf(2) })).toBeInTheDocument();
    expect(day('2026-03-10')).toHaveAttribute('data-selected', 'true');
    // Where the viewer shrinks back to.
    expect(day('2026-03-10')).toHaveAttribute('data-rev-day', '2026-03-10');
    expect(screen.getByTestId('profile-revs-day')).toHaveTextContent(
      dayName(M10.created)
    );
  });

  it('follows no days while it plays the latest Revs', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-strip');
    fireEvent.click(tile('m10'));
    expect(store.get(revViewerAtom)?.onShow).toBeUndefined();
  });

  it("greys someone's days you have watched, and rings their Revs you haven't", async () => {
    renderRevs({ seen: { m3a: 1, m3b: 1 } });
    await screen.findByTestId('rev-strip');
    expect(day('2026-03-03')).toHaveAttribute('data-watched', 'true');
    expect(day('2026-03-03')).toHaveAccessibleName(
      `${dayName(M3A.created)}: 2 Revs, watched`
    );
    expect(day('2026-03-10')).not.toHaveAttribute('data-watched');
    const ringed = tileIds().filter((identifier) =>
      tile(identifier!).parentElement?.hasAttribute('data-new')
    );
    expect(ringed).toEqual(['m10', 'f14']);
  });

  it('keeps your own days and Revs as they are, watched or not', async () => {
    renderRevs({ authName: 'ann', seen: { m3a: 1, m3b: 1 } });
    await screen.findByTestId('rev-strip');
    expect(day('2026-03-03')).toBeInTheDocument();
    expect(document.querySelector('[data-watched]')).toBeNull();
    expect(document.querySelector('[data-new]')).toBeNull();
  });

  it('grows the viewer out of the tile or day tapped', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-strip');
    const box = (left: number, top: number, size: number) =>
      ({ left, top, width: size, height: size }) as DOMRect;

    const tappedDay = day('2026-03-03')!;
    vi.spyOn(tappedDay, 'getBoundingClientRect').mockReturnValue(
      box(60, 140, 40)
    );
    fireEvent.click(tappedDay);
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 80, y: 160 });

    const tapped = tile('m3b');
    vi.spyOn(tapped, 'getBoundingClientRect').mockReturnValue(
      box(20, 300, 120)
    );
    fireEvent.click(tapped);
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 80, y: 360 });
  });

  it('deletes your own Rev from the options a long press opens', async () => {
    vi.mocked(fetchRevDocument).mockImplementation(async (name, identifier) =>
      revDocument(name, identifier)
    );
    renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');

    fireEvent.pointerDown(tile('m10'), {
      pointerType: 'touch',
      clientX: 5,
      clientY: 5,
    });
    await act(
      () => new Promise((resolve) => setTimeout(resolve, LONG_PRESS_MS + 50))
    );
    fireEvent.pointerUp(tile('m10'), { pointerType: 'touch' });
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete Rev' })
    );
    expect(await screen.findByText('Delete this Rev?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(deleteResource).toHaveBeenCalledWith([
        { name: 'ann', service: 'DOCUMENT', identifier: 'm10' },
        { name: 'ann', service: 'IMAGE', identifier: 'm10_m' },
        { name: 'ann', service: 'IMAGE', identifier: 'm10_p' },
      ])
    );
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a', 'f14']));
    expect(forgetRev).toHaveBeenCalledWith('m10');
    expect(refreshRevTray).toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith('Rev deleted');
    expect(day('2026-03-10')?.tagName).toBe('SPAN');
  });

  it('deletes your own Rev whose document no node has, by what a search lists for it', async () => {
    // Posted from a node that dropped it: listed, but nothing can be fetched.
    vi.mocked(fetchRevDocument).mockResolvedValue(null);
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');
    const search = vi.mocked(useGlobal)().lists
      .fetchResourcesResultsOnly as ReturnType<typeof vi.fn>;
    search.mockImplementation(async (params: Record<string, unknown>) =>
      params.service === 'VIDEO'
        ? [{ name: 'ann', service: 'VIDEO', identifier: 'm10_m' }]
        : [
            { name: 'ann', service: 'IMAGE', identifier: 'm10_p' },
            { name: 'ann', service: 'IMAGE', identifier: 'm10_i0' },
            // Not this Rev's.
            { name: 'ann', service: 'IMAGE', identifier: 'm10_extra' },
            { name: 'bob', service: 'IMAGE', identifier: 'm10_d' },
          ]
    );

    fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Rev' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(deleteResource).toHaveBeenCalledWith([
        { name: 'ann', service: 'DOCUMENT', identifier: 'm10' },
        { name: 'ann', service: 'IMAGE', identifier: 'm10_p' },
        { name: 'ann', service: 'IMAGE', identifier: 'm10_i0' },
        { name: 'ann', service: 'VIDEO', identifier: 'm10_m' },
      ])
    );
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'IMAGE',
        identifier: 'm10_',
        prefix: true,
        name: 'ann',
        exactMatchNames: true,
      })
    );
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a', 'f14']));
    expect(showSuccess).toHaveBeenCalledWith('Rev deleted');
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('takes a Rev away as soon as you confirm, and brings it back if the delete fails', async () => {
    vi.mocked(fetchRevDocument).mockImplementation(async (name, identifier) =>
      revDocument(name, identifier)
    );
    vi.mocked(forgetRev).mockClear();
    vi.mocked(showSuccess).mockClear();
    renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');
    expect(tileIds()).toEqual(['m10', 'm3b', 'm3a', 'f14']);
    await waitFor(() =>
      expect(fetchRevDocument).toHaveBeenCalledWith('ann', 'm10')
    );

    // Hub is still asking.
    let answer: (deleted: boolean) => void = () => undefined;
    deleteResource.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve, reject) => {
          answer = (deleted) =>
            deleted ? resolve(true) : reject(new Error('declined'));
        })
    );
    fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Rev' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deleteResource).toHaveBeenCalled());
    // Gone already, from the grid and the calendar.
    expect(tileIds()).toEqual(['m3b', 'm3a', 'f14']);
    expect(day('2026-03-10')?.tagName).toBe('SPAN');
    expect(showSuccess).not.toHaveBeenCalled();

    // Declined: it is back, and nothing was forgotten.
    await act(async () => answer(false));
    await waitFor(() =>
      expect(tileIds()).toEqual(['m10', 'm3b', 'm3a', 'f14'])
    );
    expect(day('2026-03-10')?.tagName).toBe('BUTTON');
    expect(showError).toHaveBeenCalledWith(
      "This Rev couldn't be deleted. Try again."
    );
    expect(forgetRev).not.toHaveBeenCalled();
  });

  it('edits your own Rev from the ⋯ on its tile', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');
    fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
    // Opening the options doesn't play the Rev.
    expect(store.get(revViewerAtom)).toBeNull();
    expect(
      screen.getByRole('menuitem', { name: 'Delete Rev' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit Rev' }));
    expect(store.get(revEditTargetAtom)).toEqual({
      row: M10,
      document: undefined,
    });
    await waitFor(() =>
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    );
  });

  it('shares your own Rev to the feed from the ⋯ on its tile', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');
    fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share to feed' }));
    expect(store.get(composeSeedAtom)).toEqual({
      cards: [`qortal://APP/Torq/rev/ann/${M10.identifier}`],
    });
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it("does not offer to delete someone else's Rev", async () => {
    renderRevs();
    await screen.findByTestId('rev-strip');
    expect(screen.queryByTestId('rev-tile-more')).not.toBeInTheDocument();
    fireEvent.pointerDown(tile('m10'), {
      pointerType: 'touch',
      clientX: 5,
      clientY: 5,
    });
    await act(
      () => new Promise((resolve) => setTimeout(resolve, LONG_PRESS_MS + 50))
    );
    fireEvent.pointerUp(tile('m10'), { pointerType: 'touch' });
    expect(screen.queryByText('Delete this Rev?')).not.toBeInTheDocument();
  });

  it('reuses the list for a few minutes', async () => {
    const first = renderRevs();
    await screen.findByTestId('rev-strip');
    first.unmount();

    renderRevs();
    // Shown at once, with no second search.
    expect(screen.getByTestId('rev-strip')).toBeInTheDocument();
    expect(searchRevRows).toHaveBeenCalledTimes(1);
  });

  it('looks again after your own Revs were played, in case one was deleted', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-strip');
    fireEvent.click(tile('m10'));
    expect(store.get(revViewerAtom)).not.toBeNull();

    vi.mocked(searchRevRows).mockResolvedValue([M3B, M3A, F14]);
    act(() => store.set(revViewerAtom, null));
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a', 'f14']));
    expect(searchRevRows).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ name: 'ann', fresh: true })
    );
  });

  it('adds Revs the top bar found since the last search', async () => {
    const fresh = rev('m19', at(2, 19, 8));
    renderRevs({
      tray: [
        {
          name: 'ann',
          revs: [M10, fresh],
          newestAt: fresh.created,
          followed: true,
          own: false,
        },
      ],
    });
    await screen.findByTestId('rev-strip');
    // The latest Revs now start with the one the top bar found.
    expect(tileIds()).toEqual(['m19', 'm10', 'm3b', 'm3a', 'f14']);
    expect(day('2026-03-19')).toHaveAttribute('data-revs', '1');
  });

  it('keeps a set in order when the top bar adds it to the list', async () => {
    renderRevs({
      tray: [
        {
          name: 'ann',
          revs: [S1, S2, S0],
          newestAt: S0.created,
          followed: true,
          own: false,
        },
      ],
    });
    await screen.findByTestId('rev-strip');
    fireEvent.click(day('2026-03-05')!);
    expect(tileIds()).toEqual(['s2', 's1', 's0']);
  });

  it('leaves Posts alone when the search fails, your own profile too', async () => {
    // Before renderRevs' own answer, which it would otherwise give.
    vi.mocked(searchRevRows).mockRejectedValueOnce(new Error('offline'));
    renderRevs({ authName: 'ann' });
    await waitFor(() => expect(searchRevRows).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('profile-revs')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-revs-first')).not.toBeInTheDocument();
  });

  describe('the featured Rev', () => {
    const FEATURED_ID = 'HASHrev_featured';
    const featuredDocument = (revIdentifier: string | null) =>
      btoa(JSON.stringify({ version: 1, revIdentifier }));

    /** Hub's answers: `featured` names the Rev, or none on a 404. */
    function stubHub({
      featured = null,
      publish = async () => true,
    }: {
      featured?: string | null;
      publish?: () => Promise<unknown>;
    } = {}) {
      const request = vi.fn(async (params: Record<string, unknown>) => {
        if (params.action === 'FETCH_QDN_RESOURCE') {
          if (!featured) throw new Error('404');
          return { version: 1, revIdentifier: featured };
        }
        if (params.action === 'PUBLISH_QDN_RESOURCE') return publish();
        throw new Error(`Not stubbed: ${String(params.action)}`);
      });
      vi.stubGlobal('qortalRequest', request);
      return request;
    }

    const calendarRow = () => screen.getByTestId('profile-revs-calendar-row');

    it("shows someone's featured Rev by the calendar, and plays it on its own", async () => {
      const request = stubHub({ featured: 'm3a' });
      const { store } = renderRevs();
      const featured = await screen.findByTestId('rev-featured');
      expect(within(featured).getByTestId('rev-tile')).toHaveAttribute(
        'data-identifier',
        'm3a'
      );
      expect(
        within(featured).getByTestId('rev-tile-featured')
      ).toHaveTextContent('Featured');
      expect(calendarRow()).not.toHaveAttribute('data-alone');
      // The row stays above, the featured Rev beside the calendar.
      expect(calendarRow()).not.toHaveAttribute('data-beside');
      expect(within(calendarRow()).queryByTestId('rev-strip')).toBeNull();
      expect(request).toHaveBeenCalledWith({
        action: 'FETCH_QDN_RESOURCE',
        name: 'ann',
        service: 'DOCUMENT',
        identifier: FEATURED_ID,
      });
      // Someone else's: no options.
      expect(within(featured).queryByTestId('rev-tile-more')).toBeNull();

      fireEvent.click(within(featured).getByTestId('rev-tile'));
      expect(store.get(revViewerAtom)).toMatchObject({
        people: [{ name: 'ann', revs: [M3A] }],
        startIdentifier: 'm3a',
      });
    });

    it('puts the Revs beside a smaller calendar when none is featured, or the Rev is gone', async () => {
      stubHub({ featured: 'deleted-long-ago' });
      renderRevs();
      await screen.findByTestId('rev-strip');
      await act(async () => {});
      expect(calendarRow()).toHaveAttribute('data-beside', 'true');
      expect(calendarRow()).not.toHaveAttribute('data-alone');
      const beside = within(screen.getByTestId('profile-revs-beside'));
      expect(beside.getByTestId('profile-revs-latest')).toHaveTextContent(
        'Latest Revs4 Revs'
      );
      expect(beside.getByTestId('rev-strip')).toBeInTheDocument();
      expect(screen.getAllByTestId('rev-strip')).toHaveLength(1);
      expect(screen.queryByTestId('rev-featured')).toBeNull();
      expect(screen.queryByTestId('rev-featured-empty')).toBeNull();
    });

    it('lets you pick the Rev to feature on your own profile', async () => {
      const request = stubHub();
      renderRevs({ authName: 'ann' });
      fireEvent.click(await screen.findByTestId('rev-featured-empty'));
      const picker = await screen.findByRole('dialog', {
        name: 'Feature a Rev',
      });
      const pick = within(picker)
        .getAllByTestId('rev-tile')
        .find((item) => item.getAttribute('data-identifier') === 'm10')!;
      fireEvent.click(pick);

      // There at once, while Hub publishes it.
      const featured = await screen.findByTestId('rev-featured');
      expect(within(featured).getByTestId('rev-tile')).toHaveAttribute(
        'data-identifier',
        'm10'
      );
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith({
          action: 'PUBLISH_QDN_RESOURCE',
          service: 'DOCUMENT',
          name: 'ann',
          identifier: FEATURED_ID,
          data64: featuredDocument('m10'),
        })
      );
      await waitFor(() =>
        expect(showSuccess).toHaveBeenCalledWith('Rev featured on your profile')
      );
    });

    it("features a Rev from its ⋯, and takes it back when it isn't published", async () => {
      stubHub({
        publish: async () => {
          throw new Error('Network error');
        },
      });
      renderRevs({ authName: 'ann' });
      await screen.findByTestId('rev-featured-empty');
      fireEvent.click(within(tile('m3b')).getByTestId('rev-tile-more'));
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'Feature on profile' })
      );
      expect(
        within(await screen.findByTestId('rev-featured')).getByTestId(
          'rev-tile'
        )
      ).toHaveAttribute('data-identifier', 'm3b');

      expect(await screen.findByTestId('rev-featured-empty')).toBeVisible();
      expect(showError).toHaveBeenCalledWith(
        "Couldn't feature the Rev. Try again."
      );
    });

    it("stops featuring from the featured Rev's own ⋯, which can also swap it", async () => {
      const request = stubHub({ featured: 'm10' });
      renderRevs({ authName: 'ann' });
      const featured = await screen.findByTestId('rev-featured');

      fireEvent.click(within(featured).getByTestId('rev-tile-more'));
      expect(
        screen.getByRole('menuitem', { name: 'Change featured Rev' })
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('menuitem', { name: 'Remove from featured' })
      );

      expect(
        await screen.findByTestId('rev-featured-empty')
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'PUBLISH_QDN_RESOURCE',
            data64: featuredDocument(null),
          })
        )
      );
      // Its tile in the row offers to feature it again.
      fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
      expect(
        screen.getByRole('menuitem', { name: 'Feature on profile' })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: 'Change featured Rev' })
      ).toBeNull();
    });
  });
});
