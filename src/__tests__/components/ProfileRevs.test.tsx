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
}: {
  userName?: string;
  authName?: string;
  rows?: RevRow[];
  tray?: RevTrayEntry[];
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

  it('shows a spinner while the Revs are found', async () => {
    renderRevs();
    expect(screen.getByTestId('profile-revs-loading')).toBeInTheDocument();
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

  it("shows the newest day's Revs in the grid, then the day tapped, and pages between months", async () => {
    renderRevs();
    await screen.findByTestId('rev-grid');
    // One day's tiles, not the whole month's.
    expect(tileIds()).toEqual(['m10']);
    expect(day('2026-03-10')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('profile-revs-day')).toHaveTextContent(
      `${dayName(M10.created)}1 Rev`
    );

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

    fireEvent.click(screen.getByTestId('rev-calendar-today'));
    expect(screen.getByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(2)
    );
    // Back in its month, the day tapped is shown again.
    expect(tileIds()).toEqual(['m3b', 'm3a']);
  });

  it('marks video tiles with their length', async () => {
    renderRevs();
    await screen.findByTestId('rev-grid');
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
    await screen.findByTestId('rev-grid');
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
    await screen.findByTestId('rev-grid');
    expect(fetchRevDocument).not.toHaveBeenCalled();
    const [observer] = observers;
    expect(observer.elements.size).toBe(2);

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

  it('keeps the calendar when a month has no Revs', async () => {
    renderRevs({ rows: [rev('j12', at(0, 12))] });
    // It opens on the month of the newest Rev.
    expect(await screen.findByTestId('rev-calendar-title')).toHaveTextContent(
      titleOf(0)
    );
    expect(tileIds()).toEqual(['j12']);

    fireEvent.click(screen.getByTestId('rev-calendar-next'));
    const empty = screen.getByTestId('profile-revs-month-empty');
    expect(empty).toHaveTextContent(`No Revs in ${monthTitle(2026, 1).month}`);
    expect(empty).toHaveTextContent(
      `ann didn't post any Revs in ${titleOf(1)}.`
    );
    expect(screen.getByTestId('rev-calendar-summary')).toHaveTextContent(
      'No Revs this month'
    );
    expect(screen.queryByTestId('rev-grid')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rev-calendar-today'));
    expect(screen.getByTestId('profile-revs-month-empty')).toHaveTextContent(
      "ann hasn't posted a Rev this month."
    );
    expect(screen.getByTestId('rev-calendar')).toBeInTheDocument();
  });

  it('says so when someone has never posted a Rev', async () => {
    renderRevs({ rows: [] });
    const empty = await screen.findByTestId('profile-revs-empty');
    expect(empty).toHaveTextContent('No Revs yet');
    expect(empty).toHaveTextContent("ann hasn't posted any Revs yet.");
    expect(screen.queryByTestId('rev-calendar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-revs-new')).not.toBeInTheDocument();
  });

  it('offers your own profile a New Rev button that opens the editor', async () => {
    const { store } = renderRevs({ authName: 'ann', rows: [] });
    await screen.findByTestId('profile-revs-empty');
    fireEvent.click(screen.getByRole('button', { name: 'New Rev' }));
    expect(store.get(revEditorOpenAtom)).toBe(true);
  });

  it('plays the day from the tile tapped, oldest first', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-grid');
    fireEvent.click(day('2026-03-03')!);
    fireEvent.click(tile('m3b'));
    expect(store.get(revViewerAtom)).toEqual({
      people: [{ name: 'ann', revs: [M3A, M3B] }],
      startIdentifier: 'm3b',
    });
  });

  it('plays a day from its first Rev', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-calendar');
    fireEvent.click(day('2026-03-03')!);
    expect(store.get(revViewerAtom)).toEqual({
      people: [{ name: 'ann', revs: [M3A, M3B] }],
      startIdentifier: 'm3a',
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
      people: [{ name: 'ann', revs: [S0, S1, S2] }],
      startIdentifier: 's0',
    });
  });

  it('plays a set within its day in the order it was shared', async () => {
    const { store } = renderRevs({ rows: [M10, S2, S1, S0, M3B, M3A, F14] });
    await screen.findByTestId('rev-grid');
    fireEvent.click(day('2026-03-05')!);
    // Newest first, as the search lists them: a set in reverse.
    expect(tileIds()).toEqual(['s2', 's1', 's0']);
    fireEvent.click(tile('s1'));
    expect(store.get(revViewerAtom)).toEqual({
      people: [{ name: 'ann', revs: [S0, S1, S2] }],
      startIdentifier: 's1',
    });
  });

  it('grows the viewer out of the tile or day tapped', async () => {
    const { store } = renderRevs();
    await screen.findByTestId('rev-grid');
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
    await screen.findByTestId('rev-grid');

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
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a']));
    expect(forgetRev).toHaveBeenCalledWith('m10');
    expect(refreshRevTray).toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith('Rev deleted');
    expect(day('2026-03-10')?.tagName).toBe('SPAN');
  });

  it('deletes your own Rev whose document no node has, by what a search lists for it', async () => {
    // Posted from a node that dropped it: listed, but nothing can be fetched.
    vi.mocked(fetchRevDocument).mockResolvedValue(null);
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-grid');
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
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a']));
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
    await screen.findByTestId('rev-grid');
    expect(tileIds()).toEqual(['m10']);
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
    // Gone already: the grid shows the next newest day.
    expect(tileIds()).toEqual(['m3b', 'm3a']);
    expect(day('2026-03-10')?.tagName).toBe('SPAN');
    expect(showSuccess).not.toHaveBeenCalled();

    // Declined: it is back, and nothing was forgotten.
    await act(async () => answer(false));
    await waitFor(() => expect(tileIds()).toEqual(['m10']));
    expect(day('2026-03-10')?.tagName).toBe('BUTTON');
    expect(showError).toHaveBeenCalledWith(
      "This Rev couldn't be deleted. Try again."
    );
    expect(forgetRev).not.toHaveBeenCalled();
  });

  it('edits your own Rev from the ⋯ on its tile', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-grid');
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
    await screen.findByTestId('rev-grid');
    fireEvent.click(within(tile('m10')).getByTestId('rev-tile-more'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share to feed' }));
    expect(store.get(composeSeedAtom)).toEqual({
      cards: [`qortal://APP/Torq/rev/ann/${M10.identifier}`],
    });
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it("does not offer to delete someone else's Rev", async () => {
    renderRevs();
    await screen.findByTestId('rev-grid');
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
    await screen.findByTestId('rev-grid');
    first.unmount();

    renderRevs();
    // Shown at once, with no second search.
    expect(screen.getByTestId('rev-grid')).toBeInTheDocument();
    expect(searchRevRows).toHaveBeenCalledTimes(1);
  });

  it('looks again after your own Revs were played, in case one was deleted', async () => {
    const { store } = renderRevs({ authName: 'ann' });
    await screen.findByTestId('rev-grid');
    fireEvent.click(tile('m10'));
    expect(store.get(revViewerAtom)).not.toBeNull();

    vi.mocked(searchRevRows).mockResolvedValue([M3B, M3A, F14]);
    act(() => store.set(revViewerAtom, null));
    await waitFor(() => expect(tileIds()).toEqual(['m3b', 'm3a']));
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
    await screen.findByTestId('rev-grid');
    // The newest day is now the one the top bar found.
    expect(tileIds()).toEqual(['m19']);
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
    await screen.findByTestId('rev-grid');
    fireEvent.click(day('2026-03-05')!);
    expect(tileIds()).toEqual(['s2', 's1', 's0']);
  });

  it('offers to try again when the search fails', async () => {
    vi.mocked(searchRevRows).mockRejectedValueOnce(new Error('offline'));
    const global = makeGlobalMock({ authName: 'viewer' });
    vi.mocked(useGlobal).mockReturnValue(
      global as unknown as ReturnType<typeof useGlobal>
    );
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <ProfileRevs userName="ann" />
        </ThemeProvider>
      </Wrapper>
    );
    expect(await screen.findByTestId('profile-revs-error')).toBeInTheDocument();

    vi.mocked(searchRevRows).mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('rev-grid')).toBeInTheDocument();
  });
});
