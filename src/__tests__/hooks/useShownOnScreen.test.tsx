import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { useShownOnScreen } from '../../hooks/useShownOnScreen';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';

// Every value the hook gave, render by render.
let seen: boolean[] = [];

function Probe({ watch = true }: { watch?: boolean }) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const shown = useShownOnScreen(watch ? node : null);
  seen.push(shown);
  return <div ref={setNode} data-testid="probe" data-shown={String(shown)} />;
}

function shown() {
  return screen.getByTestId('probe').dataset.shown === 'true';
}

/** The app or window goes to the background, or comes back. */
function setPageHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

afterEach(() => {
  // Back to jsdom's own.
  delete (document as { hidden?: boolean }).hidden;
});

describe('useShownOnScreen', () => {
  let view: ReturnType<typeof fakeIntersectionObserver>;

  beforeEach(() => {
    seen = [];
    view = fakeIntersectionObserver();
  });

  afterEach(() => {
    view.restore();
  });

  it('counts as shown from the start, so the first "in view" never flickers', () => {
    render(<Probe />);
    const probe = screen.getByTestId('probe');
    expect(view.watched(probe)).toBe(true);
    view.report(probe, true);
    expect(shown()).toBe(true);
    expect(seen).not.toContain(false);
  });

  it('is off screen while hidden with display:none, as Hub hides a tab', () => {
    render(<Probe />);
    const probe = screen.getByTestId('probe');
    view.report(probe, false);
    expect(shown()).toBe(false);
    view.report(probe, true);
    expect(shown()).toBe(true);
  });

  it('is off screen while the page is hidden, whatever the element says', () => {
    render(<Probe />);
    const probe = screen.getByTestId('probe');
    setPageHidden(true);
    expect(shown()).toBe(false);
    view.report(probe, true);
    expect(shown()).toBe(false);
    setPageHidden(false);
    expect(shown()).toBe(true);
  });

  it('starts off screen when the page is hidden already', () => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    });
    render(<Probe />);
    expect(shown()).toBe(false);
  });

  it('lets go of an old "out of view" once nothing is watched', () => {
    const { rerender } = render(<Probe />);
    const probe = screen.getByTestId('probe');
    view.report(probe, false);
    expect(shown()).toBe(false);
    rerender(<Probe watch={false} />);
    expect(view.watched(probe)).toBe(false);
    expect(shown()).toBe(true);
  });

  it('stops watching once gone', () => {
    const { unmount } = render(<Probe />);
    const probe = screen.getByTestId('probe');
    unmount();
    expect(view.watched(probe)).toBe(false);
  });
});

describe('useShownOnScreen without IntersectionObserver', () => {
  it('goes by document.hidden alone, as in old WebViews', () => {
    expect(typeof IntersectionObserver).toBe('undefined');
    render(<Probe />);
    expect(shown()).toBe(true);
    setPageHidden(true);
    expect(shown()).toBe(false);
    setPageHidden(false);
    expect(shown()).toBe(true);
  });
});
