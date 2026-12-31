import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  resetScrollChrome,
  revealScrollChrome,
  stepScrollChrome,
  useScrollChromeHidden,
  useScrolledPast,
  type ScrollChromeState,
} from '../../utils/scrollChrome';

const shown: ScrollChromeState = { hidden: false, top: 300, travel: 0 };

function run(start: ScrollChromeState, tops: number[]): ScrollChromeState {
  return tops.reduce((s, top) => stepScrollChrome(s, top, 800), start);
}

describe('stepScrollChrome', () => {
  it('hides only after a run of downward movement, whatever the frame size', () => {
    // 4px a frame never hid with the old per-frame rule.
    expect(run(shown, [304, 308, 312, 316, 320, 324]).hidden).toBe(false);
    expect(run(shown, [304, 308, 312, 316, 320, 324, 328, 332]).hidden).toBe(
      true
    );
  });

  it('comes back after a short move up', () => {
    const hidden = { hidden: true, top: 900, travel: 0 };
    expect(run(hidden, [890, 885]).hidden).toBe(true);
    expect(run(hidden, [890, 880]).hidden).toBe(false);
  });

  it('starts counting again when the direction flips', () => {
    expect(run(shown, [320, 310, 330]).hidden).toBe(false);
    expect(run(shown, [320, 310, 330, 340]).hidden).toBe(true);
  });

  it('always shows near the top', () => {
    expect(
      stepScrollChrome({ hidden: true, top: 200, travel: 0 }, 40, 800).hidden
    ).toBe(false);
  });

  it('ignores jumps such as a restored scroll position', () => {
    const next = stepScrollChrome(shown, 3000, 800);
    expect(next).toEqual({ hidden: false, top: 3000, travel: 0 });
  });
});

function Probe() {
  const hidden = useScrollChromeHidden();
  const past = useScrolledPast(400);
  return <div data-testid="probe" data-hidden={hidden} data-past={past} />;
}

async function scrollTo(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe('useScrollChromeHidden', () => {
  afterEach(async () => {
    await scrollTo(0);
    resetScrollChrome();
  });

  it('follows the page scroll and can be revealed', async () => {
    render(<Probe />);
    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-hidden', 'false');

    await scrollTo(200);
    await scrollTo(260);
    expect(probe).toHaveAttribute('data-hidden', 'true');
    expect(probe).toHaveAttribute('data-past', 'false');

    await scrollTo(500);
    expect(probe).toHaveAttribute('data-past', 'true');

    act(() => revealScrollChrome());
    expect(probe).toHaveAttribute('data-hidden', 'false');

    await scrollTo(470);
    expect(probe).toHaveAttribute('data-hidden', 'false');
  });

  it('stays shown on a page put back further down than the last one', async () => {
    render(<Probe />);
    const probe = screen.getByTestId('probe');
    // Reading down a post hides the chrome.
    await scrollTo(1900);
    await scrollTo(2000);
    expect(probe).toHaveAttribute('data-hidden', 'true');

    // Back on Home, the feed is put back at the post it opened, then the
    // new page reveals the chrome.
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 2300,
    });
    act(() => revealScrollChrome());
    expect(probe).toHaveAttribute('data-hidden', 'false');

    // That jump is not the reader moving down.
    await scrollTo(2300);
    expect(probe).toHaveAttribute('data-hidden', 'false');
    expect(probe).toHaveAttribute('data-past', 'true');
  });
});
