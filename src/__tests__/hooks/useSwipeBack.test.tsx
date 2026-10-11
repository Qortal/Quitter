import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Dialog } from '@mui/material';
import { useDialogSwipeBack, useSwipeBack } from '../../hooks/useSwipeBack';
import { claimSwipe, releaseSwipe } from '../../utils/tabSwipe';
import { takeBackSwipeArrival } from '../../utils/pageSwipe';
import { resetPostNavigationSuppress } from '../../utils/textSelection';

const PHONE_WIDTH = 390;

function Page({
  onBack,
  enabled = true,
  onPostClick = () => {},
  companions,
  children,
}: {
  onBack: () => void;
  enabled?: boolean;
  onPostClick?: () => void;
  companions?: () => HTMLElement[];
  children?: ReactNode;
}) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [scrim, setScrim] = useState<HTMLDivElement | null>(null);
  useSwipeBack(node, { enabled, onBack, scrim, companions });
  return (
    <>
      <div data-testid="scrim" ref={setScrim} />
      <div data-testid="page" ref={setNode}>
        <button type="button" data-testid="post" onClick={onPostClick}>
          Post
        </button>
        {children}
      </div>
    </>
  );
}

type Touch = { pointerId?: number; pointerType?: string; isPrimary?: boolean };

function touch(extra: Touch = {}) {
  return {
    pointerId: extra.pointerId ?? 1,
    pointerType: extra.pointerType ?? 'touch',
    isPrimary: extra.isPrimary ?? true,
  };
}

function press(target: Element, x: number, extra: Touch = {}) {
  fireEvent.pointerDown(target, { ...touch(extra), clientX: x, clientY: 300 });
}

function moveTo(target: Element, x: number, extra: Touch = {}, y = 300) {
  fireEvent.pointerMove(target, { ...touch(extra), clientX: x, clientY: y });
}

function liftAt(target: Element, x: number, extra: Touch = {}) {
  fireEvent.pointerUp(target, { ...touch(extra), clientX: x, clientY: 300 });
}

/** Press at `from`, move halfway, then to `to`. */
function drag(target: Element, from: number, to: number, extra: Touch = {}) {
  press(target, from, extra);
  moveTo(target, (from + to) / 2, extra);
  moveTo(target, to, extra);
}

describe('useSwipeBack', () => {
  const innerWidth = window.innerWidth;

  beforeEach(() => {
    vi.useFakeTimers();
    resetPostNavigationSuppress();
    Object.defineProperty(window, 'innerWidth', {
      value: PHONE_WIDTH,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    takeBackSwipeArrival();
    Object.defineProperty(window, 'innerWidth', {
      value: innerWidth,
      configurable: true,
    });
  });

  it('marks the page so tabs inside hand it swipes back, and the page still scrolls', () => {
    const { rerender } = render(<Page onBack={() => {}} />);
    const page = screen.getByTestId('page');
    expect(page.getAttribute('data-swipe-back')).toBe('on');
    expect(page.style.touchAction).toBe('pan-y pinch-zoom');

    rerender(<Page onBack={() => {}} enabled={false} />);
    expect(page.hasAttribute('data-swipe-back')).toBe(false);
    expect(page.style.touchAction).toBe('');
  });

  it('follows the finger to the right, over a shade that lightens as it goes', () => {
    render(<Page onBack={() => {}} />);
    const page = screen.getByTestId('page');
    const scrim = screen.getByTestId('scrim');
    drag(screen.getByTestId('post'), 100, 200);
    expect(page.style.transform).toBe('translate3d(100px, 0, 0)');
    expect(page.getAttribute('data-swipe-back-active')).toBe('slide');
    expect(page.style.boxShadow).not.toBe('');
    expect(scrim.style.visibility).toBe('visible');
    expect(Number(scrim.style.opacity)).toBeCloseTo(1 - 100 / PHONE_WIDTH);
  });

  it('slides the page off and goes back once it has gone', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 260);
    liftAt(page, 260);
    expect(page.style.transform).toBe(
      `translate3d(${PHONE_WIDTH + 24}px, 0, 0)`
    );
    expect(onBack).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onBack).toHaveBeenCalledTimes(1);
    // The page under it fades in.
    expect(takeBackSwipeArrival()).toBe(true);
  });

  it('springs back after a short swipe and leaves nothing behind', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    const scrim = screen.getByTestId('scrim');
    drag(page, 100, 160);
    liftAt(page, 160);
    expect(page.style.transform).toBe('translate3d(0, 0, 0)');
    expect(page.style.transition).toMatch(/^transform/);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onBack).not.toHaveBeenCalled();
    expect(page.style.transform).toBe('');
    expect(page.style.transition).toBe('');
    expect(page.style.boxShadow).toBe('');
    expect(page.hasAttribute('data-swipe-back-active')).toBe(false);
    expect(scrim.style.opacity).toBe('');
    expect(scrim.style.visibility).toBe('');
  });

  it('shrinks the page under a pull in from the right edge, then goes back', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, PHONE_WIDTH - 10, PHONE_WIDTH - 100);
    expect(page.getAttribute('data-swipe-back-active')).toBe('edge');
    const scale = Number(page.style.transform.match(/scale\(([\d.]+)\)/)?.[1]);
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(0.9);
    expect(page.style.clipPath).toMatch(/round 24px/);

    liftAt(page, PHONE_WIDTH - 100);
    expect(page.style.opacity).toBe('0');
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('slides from the left edge too', () => {
    render(<Page onBack={() => {}} />);
    const page = screen.getByTestId('page');
    drag(page, 6, 90);
    expect(page.getAttribute('data-swipe-back-active')).toBe('slide');
  });

  it('leaves a swipe to the left alone away from the edge', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 300, 100);
    liftAt(page, 100);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(page.style.transform).toBe('');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('leaves a swipe that tabs inside took to them', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    press(page, 100);
    claimSwipe(1);
    moveTo(page, 160);
    moveTo(page, 260);
    liftAt(page, 260);
    releaseSwipe(1);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(page.style.transform).toBe('');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('leaves an upright gesture to the page scroll', () => {
    render(<Page onBack={() => {}} />);
    const page = screen.getByTestId('page');
    press(page, 100);
    moveTo(page, 110, {}, 360);
    moveTo(page, 200, {}, 400);
    expect(page.style.transform).toBe('');
  });

  it('ignores a mouse, so text can still be selected', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 300, { pointerType: 'mouse' });
    liftAt(page, 300, { pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(page.style.transform).toBe('');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('ends the swipe when a second finger comes down', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 300);
    press(page, 200, { pointerId: 2, isPrimary: false });
    expect(page.style.transform).toBe('translate3d(0, 0, 0)');
    liftAt(page, 300);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onBack).not.toHaveBeenCalled();
  });

  it('springs back when the browser takes the gesture', () => {
    render(<Page onBack={() => {}} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 200);
    fireEvent.pointerCancel(page, { pointerId: 1, pointerType: 'touch' });
    expect(page.style.transform).toBe('translate3d(0, 0, 0)');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(page.style.transform).toBe('');
  });

  it('carries a header pinned to the screen along with the page', () => {
    render(
      <Page onBack={() => {}}>
        <header data-testid="header" style={{ position: 'fixed', top: 0 }} />
      </Page>
    );
    const page = screen.getByTestId('page');
    const header = screen.getByTestId('header');
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({
      top: -500,
      bottom: 1500,
      left: 0,
      right: PHONE_WIDTH,
      width: PHONE_WIDTH,
      height: 2000,
      x: 0,
      y: -500,
      toJSON: () => ({}),
    });
    drag(page, 100, 160);
    // Placed in the moving page where it already shows on screen.
    expect(header.style.top).toBe('500px');
    liftAt(page, 160);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(header.style.top).toBe('0px');
  });

  it('takes a header kept elsewhere in the page along with it', () => {
    const header = document.createElement('header');
    document.body.appendChild(header);
    render(<Page onBack={() => {}} companions={() => [header]} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 200);
    expect(header.style.transform).toBe('translate3d(100px, 0, 0)');
    liftAt(page, 200);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(header.style.transform).toBe('');
    expect(header.style.transition).toBe('');

    // Under a pull from the edge it shrinks with the page, its top corners
    // rounding with the screen's.
    drag(page, PHONE_WIDTH - 10, PHONE_WIDTH - 100);
    expect(header.style.transform).toBe(page.style.transform);
    expect(header.style.clipPath).toMatch(/round 24px 24px/);
    header.remove();
  });

  it('comes back if going back left it on screen', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 300);
    liftAt(page, 300);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onBack).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(page.style.transform).toBe('translate3d(0, 0, 0)');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(page.style.transform).toBe('');
  });

  it('does not open what was under the finger after a swipe', () => {
    const onPostClick = vi.fn();
    render(<Page onBack={() => {}} onPostClick={onPostClick} />);
    const post = screen.getByTestId('post');
    drag(post, 100, 160);
    liftAt(post, 160);
    fireEvent.click(post);
    expect(onPostClick).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.click(post);
    expect(onPostClick).toHaveBeenCalledTimes(1);
  });

  it('does nothing while off, as on a computer', () => {
    const onBack = vi.fn();
    render(<Page onBack={onBack} enabled={false} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 300);
    liftAt(page, 300);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(page.style.transform).toBe('');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('goes back at once, without moving, when motion is reduced', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList
    );
    const onBack = vi.fn();
    render(<Page onBack={onBack} />);
    const page = screen.getByTestId('page');
    drag(page, 100, 300);
    expect(page.style.transform).toBe('');
    liftAt(page, 300);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

function Window({ onClose }: { onClose: () => void }) {
  const ref = useDialogSwipeBack(true, onClose);
  return (
    <Dialog ref={ref} open onClose={onClose} fullScreen>
      <p data-testid="words">What’s new</p>
    </Dialog>
  );
}

describe('useDialogSwipeBack', () => {
  const innerWidth = window.innerWidth;

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      value: PHONE_WIDTH,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    takeBackSwipeArrival();
    Object.defineProperty(window, 'innerWidth', {
      value: innerWidth,
      configurable: true,
    });
  });

  it('slides the window away over its backdrop, then closes it', () => {
    const onClose = vi.fn();
    render(<Window onClose={onClose} />);
    const words = screen.getByTestId('words');
    const paper = words.closest<HTMLElement>('.MuiDialog-paper')!;
    expect(paper.getAttribute('data-swipe-back')).toBe('on');
    vi.useFakeTimers();
    drag(words, 100, 260);
    expect(paper.style.transform).toBe('translate3d(160px, 0, 0)');
    liftAt(words, 260);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
