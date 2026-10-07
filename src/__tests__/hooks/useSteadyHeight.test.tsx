import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { useSteadyHeight } from '../../hooks/useSteadyHeight';

let resize: () => void = () => undefined;

class FakeResizeObserver {
  constructor(callback: () => void) {
    resize = callback;
  }
  observe() {}
  disconnect() {}
}

function Stage() {
  const ref = useRef<HTMLDivElement>(null);
  useSteadyHeight(ref);
  return (
    <div data-testid="screen">
      <div ref={ref} data-testid="stage" />
      <textarea aria-label="Words" />
    </div>
  );
}

function setup() {
  const view = render(<Stage />);
  const screen = view.getByTestId('screen');
  const stage = view.getByTestId('stage');
  const size = { width: 400, height: 800 };
  Object.defineProperty(screen, 'clientWidth', { get: () => size.width });
  Object.defineProperty(screen, 'clientHeight', { get: () => size.height });
  const resizeTo = (width: number, height: number) => {
    size.width = width;
    size.height = height;
    act(() => resize());
  };
  return { view, stage, resizeTo };
}

describe('useSteadyHeight', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps its height while the keyboard is up, and after it goes', () => {
    const { view, stage, resizeTo } = setup();
    resizeTo(400, 800);
    expect(stage.style.height).toBe('800px');

    view.getByLabelText('Words').focus();
    resizeTo(400, 480);
    expect(stage.style.height).toBe('800px');

    // Done: the keyboard slides away and the window grows back in steps.
    view.getByLabelText('Words').blur();
    resizeTo(400, 600);
    expect(stage.style.height).toBe('800px');
    resizeTo(400, 800);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(stage.style.height).toBe('800px');
  });

  it('follows the window when it really shrinks or turns', () => {
    const { stage, resizeTo } = setup();
    resizeTo(400, 800);
    resizeTo(400, 700);
    expect(stage.style.height).toBe('700px');
    resizeTo(800, 400);
    expect(stage.style.height).toBe('400px');
  });

  it('catches up if the window stayed smaller once typing stops', () => {
    const { view, stage, resizeTo } = setup();
    resizeTo(400, 800);
    view.getByLabelText('Words').focus();
    resizeTo(400, 500);
    view.getByLabelText('Words').blur();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(stage.style.height).toBe('500px');
  });

  it('lets go when it unmounts', () => {
    const { view, stage } = setup();
    view.unmount();
    expect(stage.style.height).toBe('');
    expect(stage.style.bottom).toBe('');
  });
});
