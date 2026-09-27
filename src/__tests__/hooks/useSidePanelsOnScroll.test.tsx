import { describe, expect, it } from 'vitest';
import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  nextSidePanelShift,
  useSidePanelContentShift,
} from '../../hooks/useSidePanelsOnScroll';

function Probe({ enabled = true, height = 400 }: { enabled?: boolean; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useSidePanelContentShift(enabled, ref);
  return (
    <div
      ref={(node) => {
        ref.current = node;
        if (node) {
          Object.defineProperty(node, 'clientHeight', {
            configurable: true,
            value: height,
          });
        }
      }}
      data-testid="panel"
      style={{ height }}
    >
      <div data-side-panel-content data-testid="content">
        Home
      </div>
    </div>
  );
}

function setScroll(y: number) {
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    value: y,
  });
  fireEvent.scroll(window);
}

async function flushScroll() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe('nextSidePanelShift', () => {
  it('moves the contents by the same distance as the scroll', () => {
    const start = { shift: 0, last: 0 };
    const down = nextSidePanelShift(180, start, 400);
    expect(down.shift).toBe(180);

    const more = nextSidePanelShift(700, down, 400);
    expect(more.shift).toBe(400);

    const back = nextSidePanelShift(640, more, 400);
    expect(back.shift).toBe(340);
  });

  it('shows the contents again near the top of the page', () => {
    expect(nextSidePanelShift(20, { shift: 400, last: 800 }, 400).shift).toBe(0);
  });
});

describe('useSidePanelContentShift', () => {
  it('slides the contents with the scroll and leaves the column in place', async () => {
    setScroll(0);
    render(<Probe />);
    const panel = screen.getByTestId('panel');
    const content = screen.getByTestId('content');

    setScroll(150);
    await flushScroll();
    expect(content.dataset.shift).toBe('150');
    expect(content.style.transform).toBe('translate3d(0, -150px, 0)');
    expect(panel.style.transform).toBe('');
    expect(panel).toHaveAttribute('data-away', 'false');

    setScroll(500);
    await flushScroll();
    expect(content.dataset.shift).toBe('400');
    expect(panel).toHaveAttribute('data-away', 'true');

    setScroll(460);
    await flushScroll();
    expect(content.dataset.shift).toBe('360');
    expect(panel).toHaveAttribute('data-away', 'false');
  });

  it('keeps the contents in place when hide-on-scroll is turned off', async () => {
    setScroll(0);
    render(<Probe enabled={false} />);
    const content = screen.getByTestId('content');

    setScroll(900);
    await flushScroll();
    expect(content.dataset.shift).toBe('0');
    expect(content.style.transform).toBe('');
  });
});
