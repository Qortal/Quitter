import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  REV_STRIP_GAP,
  REV_STRIP_PRESS_MS,
  REV_STRIP_THUMB_WIDTH,
  RevBatchStrip,
  type RevBatchStripProps,
  type RevBatchThumb,
} from '../../components/revs/RevBatchStrip';

const PITCH = REV_STRIP_THUMB_WIDTH + REV_STRIP_GAP;

const items = (count: number): RevBatchThumb[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `r${index + 1}`,
    src: index === 2 ? null : `blob:${index + 1}`,
    type: index === 2 ? 'video' : 'image',
  }));

function renderStrip(props: Partial<RevBatchStripProps> = {}) {
  const handlers = {
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
  };
  const all: RevBatchStripProps = {
    items: items(3),
    active: 0,
    max: 10,
    ...handlers,
    ...props,
  };
  const view = render(
    <ThemeProvider theme={createTheme()}>
      <RevBatchStrip {...all} />
    </ThemeProvider>
  );
  return { ...view, ...handlers, ...props };
}

const thumbs = () => screen.getAllByTestId('rev-strip-thumb');

/** A mouse pressing a thumb and moving along the strip. */
function mouseDrag(thumb: HTMLElement, to: number) {
  fireEvent.pointerDown(thumb, {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  fireEvent.pointerMove(thumb, {
    pointerId: 1,
    pointerType: 'mouse',
    clientX: 10,
    clientY: 0,
  });
  fireEvent.pointerMove(thumb, {
    pointerId: 1,
    pointerType: 'mouse',
    clientX: to,
    clientY: 0,
  });
}

describe('RevBatchStrip', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('labels each Rev and marks the one being edited', () => {
    renderStrip({ active: 1 });
    expect(
      screen.getByRole('list', { name: 'Revs in this set' })
    ).toBeVisible();
    expect(thumbs().map((thumb) => thumb.getAttribute('aria-label'))).toEqual([
      'Rev 1 of 3',
      'Rev 2 of 3',
      'Rev 3 of 3, video',
    ]);
    expect(thumbs().map((thumb) => thumb.getAttribute('aria-current'))).toEqual(
      [null, 'true', null]
    );
    // A video without a still shows a plain tile.
    expect(thumbs()[2].querySelector('img')).toBeNull();
    expect(thumbs()[0].querySelector('img')).toHaveAttribute('src', 'blob:1');
  });

  it('picks a Rev when tapped, and adds another from the +', () => {
    const { onSelect, onAdd } = renderStrip();
    fireEvent.click(thumbs()[2]);
    expect(onSelect).toHaveBeenCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Add another Rev' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('offers × on the Rev being edited only, and not for a set of one', () => {
    const { onRemove, rerender } = renderStrip({ active: 1 });
    const remove = screen.getAllByRole('button', { name: /^Remove Rev/ });
    expect(remove).toHaveLength(1);
    expect(remove[0]).toHaveAccessibleName('Remove Rev 2');
    expect(remove[0]).toHaveAttribute('data-close-x', 'solid');
    fireEvent.click(remove[0]);
    expect(onRemove).toHaveBeenCalledWith(1);

    rerender(
      <ThemeProvider theme={createTheme()}>
        <RevBatchStrip
          items={items(1)}
          active={0}
          max={10}
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          onRemove={onRemove}
          onReorder={vi.fn()}
        />
      </ThemeProvider>
    );
    expect(screen.queryByRole('button', { name: /^Remove Rev/ })).toBeNull();
  });

  it('hides the + once the set is full, and spins it while adding', () => {
    const { rerender } = renderStrip({ items: items(3), max: 3 });
    expect(
      screen.queryByRole('button', { name: 'Add another Rev' })
    ).toBeNull();

    rerender(
      <ThemeProvider theme={createTheme()}>
        <RevBatchStrip
          items={items(2)}
          active={0}
          max={3}
          adding
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          onReorder={vi.fn()}
        />
      </ThemeProvider>
    );
    const add = screen.getByRole('button', { name: 'Add another Rev' });
    expect(add).toBeDisabled();
    expect(add.querySelector('.MuiCircularProgress-root')).not.toBeNull();
  });

  it('moves a thumb dragged with a mouse, and the click after is not a tap', () => {
    const { onReorder, onSelect } = renderStrip();
    const [first] = thumbs();
    mouseDrag(first, 2 * PITCH);
    // Lifted, it follows the pointer; the thumbs it passed slide aside.
    expect(first.parentElement).toHaveAttribute('data-lifted');
    expect(first.parentElement!.style.transform).toBe(
      `translateX(${2 * PITCH}px)`
    );
    expect(thumbs()[1].parentElement!.style.transform).toBe(
      `translateX(${-PITCH}px)`
    );
    fireEvent.pointerUp(first, { pointerId: 1, pointerType: 'mouse' });
    fireEvent.click(first);

    expect(onReorder).toHaveBeenCalledWith(0, 2);
    expect(onSelect).not.toHaveBeenCalled();
    expect(first.parentElement).not.toHaveAttribute('data-lifted');
    expect(
      screen.getByText('Rev moved to position 3 of 3')
    ).toBeInTheDocument();
  });

  it('treats a mouse that barely moves as a tap', () => {
    const { onReorder, onSelect } = renderStrip();
    const [, second] = thumbs();
    fireEvent.pointerDown(second, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 0,
    });
    fireEvent.pointerMove(second, {
      pointerId: 1,
      pointerType: 'mouse',
      clientX: 3,
    });
    fireEvent.pointerUp(second, { pointerId: 1, pointerType: 'mouse' });
    fireEvent.click(second);
    expect(onReorder).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it('picks a thumb up with a finger held on it, then moves it', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { onReorder } = renderStrip();
    const third = thumbs()[2];
    fireEvent.pointerDown(third, {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 100,
      clientY: 10,
    });
    // Not yet: a quick swipe is still the strip scrolling.
    expect(third.parentElement).not.toHaveAttribute('data-lifted');
    act(() => {
      vi.advanceTimersByTime(REV_STRIP_PRESS_MS);
    });
    expect(third.parentElement).toHaveAttribute('data-lifted');

    // Once picked up, the finger drags rather than scrolls.
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    act(() => {
      third.dispatchEvent(move);
    });
    expect(move.defaultPrevented).toBe(true);

    fireEvent.pointerMove(third, {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 100 - 2 * PITCH,
      clientY: 14,
    });
    fireEvent.pointerUp(third, { pointerId: 5, pointerType: 'touch' });
    expect(onReorder).toHaveBeenCalledWith(2, 0);
  });

  it('lets a finger that moves before the press scroll the strip', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { onReorder } = renderStrip();
    const [first] = thumbs();
    fireEvent.pointerDown(first, {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(first, {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 40,
      clientY: 0,
    });
    act(() => {
      vi.advanceTimersByTime(REV_STRIP_PRESS_MS * 2);
    });
    expect(first.parentElement).not.toHaveAttribute('data-lifted');
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    act(() => {
      first.dispatchEvent(move);
    });
    expect(move.defaultPrevented).toBe(false);
    fireEvent.pointerMove(first, {
      pointerId: 5,
      pointerType: 'touch',
      clientX: 2 * PITCH,
    });
    fireEvent.pointerUp(first, { pointerId: 5, pointerType: 'touch' });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('puts a held thumb back on Escape, without the editor seeing it', () => {
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    try {
      const { onReorder, onSelect } = renderStrip();
      const [first] = thumbs();
      mouseDrag(first, 2 * PITCH);
      fireEvent.keyDown(first, { key: 'Escape' });
      expect(outside).not.toHaveBeenCalled();
      expect(first.parentElement).not.toHaveAttribute('data-lifted');

      fireEvent.pointerUp(first, { pointerId: 1, pointerType: 'mouse' });
      fireEvent.click(first);
      expect(onReorder).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', outside);
    }
  });

  it('moves along with the arrow keys and moves a thumb with Alt', () => {
    const { onReorder, onRemove } = renderStrip({ active: 1 });
    const [first, second] = thumbs();
    second.focus();
    fireEvent.keyDown(second, { key: 'ArrowLeft' });
    expect(first).toHaveFocus();
    expect(onReorder).not.toHaveBeenCalled();

    fireEvent.keyDown(first, { key: 'ArrowRight', altKey: true });
    expect(onReorder).toHaveBeenCalledWith(0, 1);
    expect(
      screen.getByText('Rev moved to position 2 of 3')
    ).toBeInTheDocument();
    // Not past either end.
    fireEvent.keyDown(first, { key: 'ArrowLeft', altKey: true });
    expect(onReorder).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(second, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('keeps focus on a thumb moved with the keyboard', () => {
    let list = items(3);
    const view = renderStrip({ items: list });
    const moveFirst = () => {
      const [moved] = list.splice(0, 1);
      list = [list[0], moved, ...list.slice(1)];
      view.rerender(
        <ThemeProvider theme={createTheme()}>
          <RevBatchStrip
            items={list}
            active={1}
            max={10}
            onSelect={vi.fn()}
            onAdd={vi.fn()}
            onRemove={vi.fn()}
            onReorder={vi.fn()}
          />
        </ThemeProvider>
      );
    };
    const [first] = thumbs();
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight', altKey: true });
    moveFirst();
    expect(thumbs()[1]).toHaveAttribute('data-rev-id', 'r1');
    expect(thumbs()[1]).toHaveFocus();
  });

  it('hands the focus on to a neighbour when a thumb is taken out with Delete', () => {
    const list = items(3);
    const view = renderStrip({ items: list, active: 1 });
    thumbs()[1].focus();
    fireEvent.keyDown(thumbs()[1], { key: 'Delete' });
    view.rerender(
      <ThemeProvider theme={createTheme()}>
        <RevBatchStrip
          items={[list[0], list[2]]}
          active={1}
          max={10}
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          onRemove={vi.fn()}
          onReorder={vi.fn()}
        />
      </ThemeProvider>
    );
    expect(thumbs()[1]).toHaveAttribute('data-rev-id', 'r3');
    expect(thumbs()[1]).toHaveFocus();
  });

  it('scrolls sideways with a mouse wheel once the thumbs overflow', () => {
    renderStrip({ items: items(9) });
    const strip = screen.getByTestId('rev-strip');
    let left = 0;
    Object.defineProperties(strip, {
      scrollWidth: { value: 500 },
      clientWidth: { value: 300 },
      scrollLeft: {
        get: () => left,
        set: (value: number) => {
          left = value;
        },
      },
    });
    const turn = (init: WheelEventInit) => {
      const wheel = new WheelEvent('wheel', { cancelable: true, ...init });
      strip.dispatchEvent(wheel);
      return wheel.defaultPrevented;
    };

    expect(turn({ deltaY: 120 })).toBe(true);
    expect(left).toBe(120);
    // A sideways scroll (a trackpad) and a zoom are left to the browser.
    expect(turn({ deltaX: 40, deltaY: 10 })).toBe(false);
    expect(turn({ deltaY: 120, ctrlKey: true })).toBe(false);
    expect(left).toBe(120);
  });

  it('marks a Rev that couldn’t be kept, and shows no picture until one is ready', () => {
    renderStrip({
      items: [
        { id: 'r1', src: null, type: 'image', unkept: true },
        { id: 'r2', src: null, type: 'video' },
      ],
    });
    expect(thumbs()[0]).toHaveAccessibleName(
      'Rev 1 of 2, not kept on this device'
    );
    expect(thumbs()[0].querySelector('svg')).toBeNull();
    expect(
      thumbs()[0].parentElement!.querySelector('[data-testid="CloudOffIcon"]')
    ).not.toBeNull();
    expect(thumbs()[1]).toHaveAccessibleName('Rev 2 of 2, video');
    expect(
      thumbs()[1].querySelector('[data-testid="VideocamIcon"]')
    ).not.toBeNull();
  });

  it('takes nothing while posting', () => {
    const { onReorder, onSelect, onRemove, onAdd } = renderStrip({
      disabled: true,
    });
    const [first] = thumbs();
    mouseDrag(first, 2 * PITCH);
    fireEvent.pointerUp(first, { pointerId: 1, pointerType: 'mouse' });
    fireEvent.click(first);
    fireEvent.keyDown(first, { key: 'ArrowRight', altKey: true });
    fireEvent.keyDown(first, { key: 'Delete' });
    fireEvent.click(screen.getByRole('button', { name: 'Add another Rev' }));
    expect(screen.queryByRole('button', { name: /^Remove Rev/ })).toBeNull();
    expect(onReorder).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onRemove).not.toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });
});
