import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCallback, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useTabSwipe } from '../../hooks/useTabSwipe';
import { isSwipeClaimed, type SwipeDirection } from '../../utils/tabSwipe';
import {
  resetPostNavigationSuppress,
  shouldIgnorePostNavigation,
  shouldRecoverCancelledPostPress,
} from '../../utils/textSelection';

function Panel({
  canGo = () => true,
  onCommit,
  onPostClick = () => {},
  label,
  children,
}: {
  canGo?: (direction: SwipeDirection) => boolean;
  onCommit: (direction: SwipeDirection) => void;
  onPostClick?: () => void;
  label?: (direction: SwipeDirection) => string | undefined;
  children?: ReactNode;
}) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useTabSwipe(node, { canGo, onCommit, label });
  const ref = useCallback((element: HTMLDivElement | null) => {
    // jsdom lays nothing out: give the panel a phone's width.
    if (element) Object.defineProperty(element, 'clientWidth', { value: 390 });
    setNode(element);
  }, []);
  return (
    <div data-testid="panel" ref={ref}>
      <button type="button" data-testid="post" onClick={onPostClick}>
        Post
      </button>
      {children}
    </div>
  );
}

/** Opens like Post on touch: from a window listener as the finger lifts. */
function PostText({ onOpen }: { onOpen: () => void }) {
  return (
    <p
      data-testid="post-text"
      onPointerDown={(event) => {
        const start = { x: event.clientX, y: event.clientY };
        const finish = (up: PointerEvent) => {
          window.removeEventListener('pointerup', finish, true);
          window.removeEventListener('pointercancel', finish, true);
          if (shouldIgnorePostNavigation(up, start)) return;
          if (
            up.type === 'pointercancel' &&
            !shouldRecoverCancelledPostPress(up, start)
          ) {
            return;
          }
          onOpen();
        };
        window.addEventListener('pointerup', finish, true);
        window.addEventListener('pointercancel', finish, true);
      }}
    >
      Hello
    </p>
  );
}

const TOUCH = { pointerId: 1, pointerType: 'touch', isPrimary: true };

function moveTo(target: Element, x: number) {
  fireEvent.pointerMove(target, { ...TOUCH, clientX: x, clientY: 200 });
}

function liftAt(target: Element, x: number) {
  fireEvent.pointerUp(target, { ...TOUCH, clientX: x, clientY: 200 });
}

type Gesture = {
  from?: number;
  to: number;
  dy?: number;
  pointerType?: string;
  isPrimary?: boolean;
  release?: boolean;
};

function press(target: Element, x: number, extra: Partial<Gesture> = {}) {
  fireEvent.pointerDown(target, {
    pointerId: 1,
    pointerType: extra.pointerType ?? 'touch',
    isPrimary: extra.isPrimary ?? true,
    clientX: x,
    clientY: 200,
  });
}

function swipe(
  target: Element,
  { from = 300, to, dy = 0, release = true, ...extra }: Gesture
) {
  press(target, from, extra);
  const init = {
    pointerId: 1,
    pointerType: extra.pointerType ?? 'touch',
    isPrimary: extra.isPrimary ?? true,
  };
  fireEvent.pointerMove(target, {
    ...init,
    clientX: (from + to) / 2,
    clientY: 200 + dy / 2,
  });
  fireEvent.pointerMove(target, { ...init, clientX: to, clientY: 200 + dy });
  if (release) {
    fireEvent.pointerUp(target, { ...init, clientX: to, clientY: 200 + dy });
  }
}

describe('useTabSwipe', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetPostNavigationSuppress();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens the next tab after a swipe to the left, once the content slides out', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    const panel = screen.getByTestId('panel');

    swipe(screen.getByTestId('post'), { to: 150 });
    expect(panel.style.opacity).toBe('0');
    expect(panel.style.transform).toMatch(/^translate3d\(-/);
    expect(onCommit).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(onCommit).toHaveBeenCalledWith(1);
    // Nothing is left on the content once it rests.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(panel.style.transform).toBe('');
    expect(panel.style.opacity).toBe('');
  });

  it('opens the tab before after a swipe to the right', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    swipe(screen.getByTestId('post'), { from: 100, to: 250 });
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(onCommit).toHaveBeenCalledWith(-1);
  });

  it('follows the finger while it moves, fading a little', () => {
    render(<Panel onCommit={() => {}} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 240, release: false });
    expect(panel.style.transform).toBe('translate3d(-60px, 0, 0)');
    const opacity = Number(panel.style.opacity);
    expect(opacity).toBeLessThan(1);
    expect(opacity).toBeGreaterThan(0.85);
  });

  it('gives only a little and springs back where there is no tab', () => {
    const onCommit = vi.fn();
    render(
      <Panel canGo={(direction) => direction === -1} onCommit={onCommit} />
    );
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 100, release: false });
    const shift = Number(
      panel.style.transform.match(/translate3d\((-?[\d.]+)px/)?.[1]
    );
    expect(shift).toBeLessThan(0);
    expect(shift).toBeGreaterThanOrEqual(-28);

    fireEvent.pointerUp(panel, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: 100,
      clientY: 200,
    });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
    expect(panel.style.transition).toBe('');
  });

  it('ignores a mouse, so text can still be selected', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 100, pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });

  it('leaves an upright gesture to the page scroll', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { from: 300, to: 260, dy: 200 });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe('');
  });

  it('ignores a second finger', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    swipe(screen.getByTestId('panel'), { to: 100, isPrimary: false });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('leaves the screen edges to the Android back gesture', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    swipe(screen.getByTestId('panel'), { from: 10, to: 200 });
    swipe(screen.getByTestId('panel'), {
      from: window.innerWidth - 8,
      to: 700,
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('leaves places with their own sideways swipe alone', () => {
    const onCommit = vi.fn();
    render(
      <Panel onCommit={onCommit}>
        <div data-no-tab-swipe="">
          <span data-testid="calendar-day">1</span>
        </div>
      </Panel>
    );
    swipe(screen.getByTestId('calendar-day'), { to: 100 });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('springs back when the browser takes the gesture', () => {
    render(<Panel onCommit={() => {}} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 240, release: false });
    expect(panel.style.transform).not.toBe('');
    fireEvent.pointerCancel(panel, { pointerId: 1, pointerType: 'touch' });
    expect(panel.style.transform).toBe('');
    expect(panel.style.transition).toMatch(/^transform/);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(panel.style.transition).toBe('');
    expect(panel.style.willChange).toBe('');
  });

  it('does not open the post under the finger after a swipe', () => {
    const onPostClick = vi.fn();
    render(<Panel onCommit={() => {}} onPostClick={onPostClick} />);
    const post = screen.getByTestId('post');
    swipe(post, { to: 260 });
    fireEvent.click(post);
    expect(onPostClick).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.click(post);
    expect(onPostClick).toHaveBeenCalledTimes(1);
  });

  it('lets the next tap through when no click followed the swipe', () => {
    // Android sends no click once the finger has moved past its touch slop.
    const onPostClick = vi.fn();
    render(<Panel onCommit={() => {}} onPostClick={onPostClick} />);
    const post = screen.getByTestId('post');
    swipe(post, { to: 289 });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    press(post, 200);
    liftAt(post, 200);
    fireEvent.click(post);
    expect(onPostClick).toHaveBeenCalledTimes(1);
  });

  it('does not open a post when a swipe is dragged back to where it started', () => {
    const onOpen = vi.fn();
    const onCommit = vi.fn();
    render(
      <Panel onCommit={onCommit}>
        <PostText onOpen={onOpen} />
      </Panel>
    );
    const text = screen.getByTestId('post-text');
    press(text, 300);
    moveTo(text, 260);
    moveTo(text, 220);
    moveTo(text, 260);
    moveTo(text, 282);
    // Resting the finger before letting go still keeps the post shut.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    liftAt(text, 282);
    expect(onOpen).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('does not open a post when the browser takes a swipe back near its start', () => {
    const onOpen = vi.fn();
    render(
      <Panel onCommit={() => {}}>
        <PostText onOpen={onOpen} />
      </Panel>
    );
    const text = screen.getByTestId('post-text');
    press(text, 300);
    moveTo(text, 240);
    moveTo(text, 290);
    fireEvent.pointerCancel(text, { ...TOUCH, clientX: 290, clientY: 200 });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('opens posts on a tap again soon after a swipe ends', () => {
    const onOpen = vi.fn();
    render(
      <Panel onCommit={() => {}}>
        <PostText onOpen={onOpen} />
      </Panel>
    );
    const text = screen.getByTestId('post-text');
    press(text, 200);
    liftAt(text, 200);
    expect(onOpen).toHaveBeenCalledTimes(1);

    swipe(text, { to: 260 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    press(text, 200);
    liftAt(text, 200);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('leaves a control that takes every touch gesture to itself', () => {
    const onCommit = vi.fn();
    render(
      <Panel onCommit={onCommit}>
        <div style={{ display: 'flex', touchAction: 'none' }}>
          <button type="button" data-testid="score-9">
            9
          </button>
        </div>
      </Panel>
    );
    const panel = screen.getByTestId('panel');
    swipe(screen.getByTestId('score-9'), { to: 160, release: false });
    expect(panel.style.transform).toBe('');
    liftAt(screen.getByTestId('score-9'), 160);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('changes tab at once, without moving, when motion is reduced', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList
    );
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 240, release: false });
    expect(panel.style.transform).toBe('');
    fireEvent.pointerUp(panel, {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: 150,
      clientY: 200,
    });
    expect(onCommit).toHaveBeenCalledWith(1);
    expect(panel.style.transform).toBe('');
    expect(panel.style.opacity).toBe('');
  });

  it('opens the first tab at once when a second swipe starts as it slides out', () => {
    const onCommit = vi.fn();
    render(<Panel onCommit={onCommit} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 150 });
    expect(onCommit).not.toHaveBeenCalled();
    swipe(panel, { to: 150, release: false });
    expect(onCommit).toHaveBeenCalledTimes(1);
    // The new swipe moves the content from where the finger is.
    expect(panel.style.opacity).not.toBe('0');
    expect(panel.style.transform).toBe('translate3d(-150px, 0, 0)');
  });

  it('leaves a swipe back past the first tab to the window around it', () => {
    const onCommit = vi.fn();
    render(
      <div data-swipe-back="on">
        <Panel canGo={(direction) => direction === 1} onCommit={onCommit} />
      </div>
    );
    const panel = screen.getByTestId('panel');
    swipe(panel, { from: 100, to: 250, release: false });
    expect(isSwipeClaimed(1)).toBe(false);
    expect(panel.style.transform).toBe('');
    liftAt(panel, 250);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps a swipe back to the tab before, so the window stays', () => {
    const onCommit = vi.fn();
    render(
      <div data-swipe-back="on">
        <Panel onCommit={onCommit} />
      </div>
    );
    const panel = screen.getByTestId('panel');
    swipe(panel, { from: 100, to: 250, release: false });
    expect(isSwipeClaimed(1)).toBe(true);
    liftAt(panel, 250);
    expect(isSwipeClaimed(1)).toBe(false);
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(onCommit).toHaveBeenCalledWith(-1);
  });

  it('names the tab that way beside the content as it moves', () => {
    render(
      <Panel
        onCommit={() => {}}
        label={(direction) => (direction === 1 ? 'Replies' : 'Posts')}
      />
    );
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 260, release: false });
    const peek = document.querySelector<HTMLElement>('[data-swipe-peek]');
    expect(peek?.textContent).toBe('Replies');
    expect(peek?.getAttribute('aria-hidden')).toBe('true');
    expect(Number(peek?.style.opacity)).toBeGreaterThan(0);

    // Back the other way, it names the tab before.
    moveTo(panel, 360);
    expect(peek?.textContent).toBe('Posts');

    liftAt(panel, 360);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(document.querySelector('[data-swipe-peek]')).toBeNull();
  });

  it('fills the name in once letting go would open the tab', () => {
    render(<Panel onCommit={() => {}} label={() => 'Replies'} />);
    const panel = screen.getByTestId('panel');
    swipe(panel, { to: 270, release: false });
    const peek = document.querySelector<HTMLElement>('[data-swipe-peek]');
    const resting = peek?.style.backgroundColor;
    moveTo(panel, 150);
    expect(peek?.style.backgroundColor).not.toBe(resting);
    expect(peek?.style.scale).toBe('1.06');
    liftAt(panel, 150);
  });

  it('names no tab where there is none', () => {
    render(
      <Panel
        canGo={(direction) => direction === -1}
        onCommit={() => {}}
        label={() => 'Replies'}
      />
    );
    swipe(screen.getByTestId('panel'), { to: 150, release: false });
    expect(document.querySelector('[data-swipe-peek]')).toBeNull();
  });
});
