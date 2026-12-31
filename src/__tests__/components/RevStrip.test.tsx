import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);
vi.mock('../../hooks/useUserRevArchive', () => ({
  useArchivedRevDocument: () => null,
}));

import { useGlobal } from 'qapp-core';
import { RevStrip } from '../../components/revs/RevStrip';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import type { RevRow } from '../../utils/revQdn';

const rows: RevRow[] = Array.from({ length: 6 }, (_, index) => ({
  name: 'ann',
  identifier: `rev-${index}`,
  created: 1_700_000_000_000 - index * 3_600_000,
}));

/** jsdom lays nothing out: the row says how wide it is, and its contents. */
function sizeRow(element: HTMLElement, width: number, contents: number) {
  Object.defineProperty(element, 'clientWidth', {
    configurable: true,
    value: width,
  });
  Object.defineProperty(element, 'scrollWidth', {
    configurable: true,
    value: contents,
  });
}

function renderStrip(onOpen = vi.fn(), watched?: Record<string, number>) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <h3 id="latest">Latest Revs</h3>
        <RevStrip
          rows={rows}
          labelledBy="latest"
          onOpen={onOpen}
          watched={watched}
        />
      </ThemeProvider>
    </Wrapper>
  );
  return { strip: screen.getByTestId('rev-strip'), onOpen };
}

describe('RevStrip', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lays the Revs out in one row, named by its heading', () => {
    const { strip, onOpen } = renderStrip();
    expect(screen.getByRole('group', { name: 'Latest Revs' })).toBe(strip);
    expect(
      screen
        .getAllByTestId('rev-tile')
        .map((tile) => tile.getAttribute('data-identifier'))
    ).toEqual(rows.map((row) => row.identifier));
    // A swipe on it scrolls the row, not the profile's tabs.
    expect(strip).toHaveAttribute('data-no-tab-swipe');

    fireEvent.click(screen.getAllByTestId('rev-tile')[2]);
    expect(onOpen).toHaveBeenCalledWith(rows[2], expect.any(HTMLElement));
  });

  it('rings the Revs not watched yet in gold, when told which were', () => {
    renderStrip(vi.fn(), { 'rev-0': 1, 'rev-2': 1 });
    const ringed = screen
      .getAllByTestId('rev-tile')
      .filter((tile) => tile.parentElement?.hasAttribute('data-new'))
      .map((tile) => tile.getAttribute('data-identifier'));
    expect(ringed).toEqual(['rev-1', 'rev-3', 'rev-4', 'rev-5']);
  });

  it('rings none when it is not told what was watched', () => {
    renderStrip();
    expect(screen.getAllByTestId('rev-tile')).toHaveLength(6);
    expect(document.querySelector('[data-new]')).toBeNull();
  });

  it('fades and offers arrows on the sides with more to see', () => {
    const { strip } = renderStrip();
    const back = screen.getByTestId('rev-strip-back');
    const on = screen.getByTestId('rev-strip-on');
    // Everything fits: no fade, no arrows.
    expect(strip).not.toHaveAttribute('data-fade');
    expect(on).not.toHaveAttribute('data-more');

    sizeRow(strip, 300, 900);
    act(() => {
      strip.scrollLeft = 0;
      fireEvent.scroll(strip);
    });
    expect(strip).toHaveAttribute('data-fade', 'end');
    expect(back).not.toHaveAttribute('data-more');
    expect(on).toHaveAttribute('data-more', 'true');

    act(() => {
      strip.scrollLeft = 250;
      fireEvent.scroll(strip);
    });
    expect(strip).toHaveAttribute('data-fade', 'both');
    expect(back).toHaveAttribute('data-more', 'true');

    act(() => {
      strip.scrollLeft = 600;
      fireEvent.scroll(strip);
    });
    expect(strip).toHaveAttribute('data-fade', 'start');
    expect(on).not.toHaveAttribute('data-more');
  });

  it('pages along by most of its width', () => {
    const { strip } = renderStrip();
    sizeRow(strip, 300, 900);
    const scrollBy = vi.fn();
    strip.scrollBy = scrollBy as typeof strip.scrollBy;

    fireEvent.click(screen.getByTestId('rev-strip-on'));
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: 240,
      behavior: 'smooth',
    });
    fireEvent.click(screen.getByTestId('rev-strip-back'));
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: -240,
      behavior: 'smooth',
    });
  });

  /** A mouse event at `x`, `t` milliseconds into the drag. */
  function mouse(
    type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
    target: Element,
    x: number,
    t: number,
    buttons = type === 'pointerUp' || type === 'pointerCancel' ? 0 : 1
  ) {
    const event = createEvent[type](target, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: x,
    });
    Object.defineProperty(event, 'timeStamp', { value: t });
    fireEvent(target, event);
  }

  /** Lays the row's Revs out `width` apart, moving as it scrolls. */
  function placeRevs(strip: HTMLElement, width = 180) {
    Array.from(strip.children).forEach((item, index) => {
      vi.spyOn(item, 'getBoundingClientRect').mockImplementation(() => {
        const left = index * width - strip.scrollLeft;
        return DOMRect.fromRect({
          x: left,
          y: 0,
          width: width - 8,
          height: 300,
        });
      });
    });
  }

  /** Animation frames the test runs itself, `every` milliseconds apart. */
  function ownFrames() {
    const frames = new Map<number, FrameRequestCallback>();
    let next = 0;
    let time = 2000;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      next += 1;
      frames.set(next, frame);
      return next;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
    const step = (every: number) => {
      const [id, frame] = frames.entries().next().value!;
      frames.delete(id);
      time += every;
      act(() => frame(time));
    };
    return {
      get pending() {
        return frames.size;
      },
      step(count: number, every = 16) {
        for (let i = 0; i < count && frames.size; i += 1) step(every);
      },
      /** Runs frames until the row rests, and says how long that took. */
      run(every = 16, each?: () => void) {
        const began = time;
        while (frames.size && time - began < 5000) {
          step(every);
          each?.();
        }
        return time - began;
      },
    };
  }

  it('drags along with a mouse, without opening the Rev it lets go on', async () => {
    const frames = ownFrames();
    const { strip, onOpen } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);
    const tile = screen.getAllByTestId('rev-tile')[1];

    mouse('pointerDown', tile, 200, 1000);
    // A wobble is still a click.
    mouse('pointerMove', tile, 197, 1010);
    expect(strip).not.toHaveAttribute('data-dragging');
    expect(strip.scrollLeft).toBe(0);

    mouse('pointerMove', tile, 80, 1400);
    expect(strip).toHaveAttribute('data-dragging');
    expect(strip.scrollLeft).toBe(120);

    // Held still before letting go: it eases onto the nearest Rev.
    mouse('pointerUp', tile, 80, 1600);
    fireEvent.click(tile);
    expect(onOpen).not.toHaveBeenCalled();
    let last = strip.scrollLeft;
    frames.run(16, () => {
      expect(strip.scrollLeft).toBeGreaterThanOrEqual(last);
      last = strip.scrollLeft;
    });
    expect(strip.scrollLeft).toBe(180);
    expect(strip).not.toHaveAttribute('data-dragging');

    // A click after that opens as ever.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.click(tile);
    expect(onOpen).toHaveBeenCalledWith(rows[1], expect.any(HTMLElement));
  });

  it('flings the row on when let go moving, coming to rest on a Rev', () => {
    const frames = ownFrames();
    const { strip } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);

    mouse('pointerDown', strip, 300, 1000);
    mouse('pointerMove', strip, 280, 1010);
    mouse('pointerMove', strip, 200, 1040);
    // Let go still moving: 100px in 40ms.
    mouse('pointerUp', strip, 200, 1050);
    expect(strip.scrollLeft).toBe(100);
    expect(strip).toHaveAttribute('data-dragging');

    let last = strip.scrollLeft;
    const took = frames.run(16, () => {
      expect(strip.scrollLeft).toBeGreaterThanOrEqual(last);
      last = strip.scrollLeft;
    });
    // It would coast about 670px on; the Rev nearest that is at 720.
    expect(strip.scrollLeft).toBe(720);
    expect(strip).not.toHaveAttribute('data-dragging');
    expect(took).toBeLessThan(1000);
  });

  it('comes to rest on the same Rev on a fast screen as on a slow one', () => {
    const frames = ownFrames();
    const { strip } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);
    const flingAt = (every: number) => {
      strip.scrollLeft = 0;
      mouse('pointerDown', strip, 300, 1000);
      mouse('pointerMove', strip, 290, 1010);
      mouse('pointerMove', strip, 260, 1040);
      mouse('pointerUp', strip, 260, 1050);
      const took = frames.run(every);
      return { took, left: strip.scrollLeft };
    };

    const slow = flingAt(33);
    const fast = flingAt(8);
    expect(slow.left).toBe(360);
    expect(fast.left).toBe(360);
    expect(Math.abs(fast.took - slow.took)).toBeLessThan(40);
  });

  it('catches a coasting row where it is pressed, opening nothing', () => {
    const frames = ownFrames();
    const { strip, onOpen } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);
    const tile = screen.getAllByTestId('rev-tile')[2];

    mouse('pointerDown', strip, 300, 1000);
    mouse('pointerMove', strip, 200, 1040);
    mouse('pointerUp', strip, 200, 1050);
    frames.step(3);
    const caught = strip.scrollLeft;
    expect(caught).toBeGreaterThan(100);

    mouse('pointerDown', tile, 150, 3000);
    expect(frames.pending).toBe(0);
    expect(strip).toHaveAttribute('data-dragging');
    mouse('pointerUp', tile, 150, 3100);
    fireEvent.click(tile);
    expect(onOpen).not.toHaveBeenCalled();

    frames.run();
    expect(strip.scrollLeft % 180).toBe(0);
    expect(Math.abs(strip.scrollLeft - caught)).toBeLessThanOrEqual(90);
    expect(strip).not.toHaveAttribute('data-dragging');
  });

  it('puts the row straight onto the nearest Rev when motion is reduced', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('reduce'),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as MediaQueryList
    );
    const frames = ownFrames();
    const { strip } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);

    mouse('pointerDown', strip, 300, 1000);
    mouse('pointerMove', strip, 200, 1040);
    // Flung, but it doesn't coast.
    mouse('pointerUp', strip, 200, 1050);
    expect(frames.pending).toBe(0);
    expect(strip.scrollLeft).toBe(180);
    expect(strip).not.toHaveAttribute('data-dragging');
  });

  it('lets go of the row when the button came up outside the window', () => {
    const frames = ownFrames();
    const { strip } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);

    mouse('pointerDown', strip, 200, 1000);
    mouse('pointerMove', strip, 150, 1100);
    expect(strip.scrollLeft).toBe(50);
    // Back over the row with no button down: the drag is over.
    mouse('pointerMove', strip, 40, 1500, 0);
    frames.run();
    expect(strip).not.toHaveAttribute('data-dragging');
    expect(strip.scrollLeft).toBe(0);
    mouse('pointerMove', strip, 0, 1600);
    expect(strip.scrollLeft).toBe(0);

    // Let go outside before the row had moved at all.
    mouse('pointerDown', strip, 200, 2000);
    mouse('pointerMove', strip, 198, 2010);
    mouse('pointerMove', strip, 100, 2400, 0);
    expect(frames.pending).toBe(0);
    expect(strip).not.toHaveAttribute('data-dragging');
    expect(strip.scrollLeft).toBe(0);
  });

  it('hands a coasting row to a sideways wheel', () => {
    const frames = ownFrames();
    const { strip } = renderStrip();
    sizeRow(strip, 300, 1800);
    placeRevs(strip);

    mouse('pointerDown', strip, 300, 1000);
    mouse('pointerMove', strip, 200, 1040);
    mouse('pointerUp', strip, 200, 1050);
    frames.step(2);
    // Scrolling the page past it leaves it coasting.
    fireEvent.wheel(strip, { deltaY: 40 });
    expect(frames.pending).toBe(1);
    fireEvent.wheel(strip, { deltaX: 40 });
    expect(frames.pending).toBe(0);
    expect(strip).not.toHaveAttribute('data-dragging');
  });

  it("leaves a finger's swipe to the row's own scrolling", () => {
    const { strip } = renderStrip();
    sizeRow(strip, 300, 900);
    const touch = { pointerId: 2, pointerType: 'touch', isPrimary: true };

    fireEvent.pointerDown(strip, { ...touch, clientX: 200 });
    fireEvent.pointerMove(strip, { ...touch, clientX: 100 });

    expect(strip).not.toHaveAttribute('data-dragging');
    expect(strip.scrollLeft).toBe(0);
  });
});
