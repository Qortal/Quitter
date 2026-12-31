import { act, render as rtlRender, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PullToRefresh } from '../../components/PullToRefresh';
import {
  pullDirection,
  pullDistance,
  PULL_HOLD_PX,
  PULL_MAX_PX,
  PULL_TRIGGER_PX,
} from '../../utils/pullToRefresh';

const render = (ui: ReactElement) =>
  rtlRender(<ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>);

function touch(type: string, target: Element, x = 0, y = 0): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', {
    value:
      type === 'touchend' || type === 'touchcancel'
        ? []
        : [{ clientX: x, clientY: y }],
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

/** Drag straight down from y=100 by `distance`, in small steps like a finger. */
function drag(target: Element, distance: number, dx = 0): Event[] {
  touch('touchstart', target, 100, 100);
  const moves: Event[] = [];
  const steps = Math.max(1, Math.round(distance / 10));
  for (let step = 1; step <= steps; step++) {
    moves.push(
      touch(
        'touchmove',
        target,
        100 + (dx * step) / steps,
        100 + (distance * step) / steps
      )
    );
  }
  act(() => {
    vi.advanceTimersByTime(20);
  });
  return moves;
}

function setup(props: { enabled?: boolean; onRefresh?: () => unknown } = {}) {
  const onRefresh = props.onRefresh ?? vi.fn(() => Promise.resolve());
  render(
    <PullToRefresh
      enabled={props.enabled ?? true}
      onRefresh={onRefresh}
      header={<div>Header</div>}
    >
      <div data-testid="posts">Posts</div>
    </PullToRefresh>
  );
  const posts = screen.getByTestId('posts');
  return {
    onRefresh,
    posts,
    content: posts.parentElement as HTMLElement,
    indicator: screen.getByTestId('pull-refresh-indicator'),
  };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'Date',
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

describe('pull distance', () => {
  it('follows the finger at first, then stiffens up to a limit', () => {
    expect(pullDistance(0)).toBe(0);
    expect(pullDistance(-20)).toBe(0);
    expect(pullDistance(20)).toBeGreaterThan(17);
    expect(pullDistance(90)).toBeLessThan(PULL_TRIGGER_PX);
    expect(pullDistance(100)).toBeGreaterThan(PULL_TRIGGER_PX);
    expect(pullDistance(2000)).toBeLessThanOrEqual(PULL_MAX_PX);
  });

  it('waits for the finger to commit, then tells a pull from a swipe', () => {
    expect(pullDirection(2, 3)).toBeNull();
    expect(pullDirection(1, 12)).toBe('pull');
    expect(pullDirection(12, 10)).toBe('other');
    expect(pullDirection(0, -12)).toBe('other');
  });
});

describe('PullToRefresh', () => {
  it('pulls the feed down, refreshes it, and eases back up', async () => {
    let finish: () => void = () => {};
    const onRefresh = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve))
    );
    const { posts, content, indicator } = setup({ onRefresh });

    const moves = drag(posts, 160);
    expect(moves[moves.length - 1].defaultPrevented).toBe(true);
    expect(indicator.dataset.phase).toBe('armed');
    expect(content.style.transform).toMatch(
      /translate3d\(0, \d+(\.\d+)?px, 0\)/
    );

    touch('touchend', posts);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(indicator.dataset.phase).toBe('refreshing');
    expect(content.style.transform).toBe(
      `translate3d(0, ${PULL_HOLD_PX}px, 0)`
    );
    expect(indicator.textContent).toContain('Refreshing feed');

    // A second pull while it spins does nothing.
    drag(posts, 160);
    touch('touchend', posts);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(indicator.dataset.phase).toBe('settling');
    expect(content.style.transform).toBe('translate3d(0, 0px, 0)');

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(indicator.dataset.phase).toBe('idle');
    expect(content.style.transform).toBe('');
  });

  it('lets a portrait video opened mid-refresh fill the screen', () => {
    const onRefresh = vi.fn(() => new Promise<void>(() => {}));
    const { posts, content } = setup({ onRefresh });

    drag(posts, 160);
    touch('touchend', posts);
    expect(getComputedStyle(content).transform).toBe(
      `translate3d(0, ${PULL_HOLD_PX}px, 0)`
    );

    // A transform would make the feed, not the screen, hold the fixed stage.
    posts.setAttribute('data-portrait-stage', 'true');
    expect(getComputedStyle(content).transform).toBe('none');
  });

  it('springs back without refreshing after a short pull', () => {
    const { onRefresh, posts, indicator, content } = setup();

    drag(posts, 50);
    expect(indicator.dataset.phase).toBe('pulling');
    touch('touchend', posts);

    expect(onRefresh).not.toHaveBeenCalled();
    expect(indicator.dataset.phase).toBe('settling');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(content.style.transform).toBe('');
  });

  it('stops the spinner if the node never answers', async () => {
    const onRefresh = vi.fn(() => new Promise<void>(() => {}));
    const { posts, indicator } = setup({ onRefresh });

    drag(posts, 160);
    touch('touchend', posts);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_050);
    });
    expect(indicator.dataset.phase).toBe('settling');
  });

  it('leaves normal scrolling alone below the top of the feed', () => {
    Object.defineProperty(window, 'scrollY', {
      value: 300,
      configurable: true,
    });
    const { onRefresh, posts, indicator } = setup();

    const moves = drag(posts, 160);
    touch('touchend', posts);

    expect(moves.some((event) => event.defaultPrevented)).toBe(false);
    expect(indicator.dataset.phase).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('ignores sideways swipes and upward scrolls', () => {
    const { onRefresh, posts, indicator } = setup();

    drag(posts, 40, 120);
    touch('touchend', posts);
    drag(posts, -120);
    touch('touchend', posts);

    expect(indicator.dataset.phase).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('does not pull while the reader is typing a post', () => {
    render(
      <PullToRefresh enabled onRefresh={vi.fn()}>
        <div contentEditable tabIndex={0} data-testid="composer" />
        <div data-testid="post">Post</div>
      </PullToRefresh>
    );
    const composer = screen.getByTestId('composer');
    composer.focus();

    drag(screen.getByTestId('post'), 160);

    expect(screen.getByTestId('pull-refresh-indicator').dataset.phase).toBe(
      'idle'
    );
  });

  it('does nothing when turned off', () => {
    const { onRefresh, posts, indicator } = setup({ enabled: false });

    drag(posts, 160);
    touch('touchend', posts);

    expect(indicator.dataset.phase).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
