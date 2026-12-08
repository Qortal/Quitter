import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import {
  FEED_SLOT_SETTLE_MS,
  FeedWindowSlot,
} from '../../components/FeedWindowSlot';
import {
  FEED_WINDOW_FAR,
  FEED_WINDOW_NEAR,
  FEED_WINDOW_RETRY_MS,
  resetFeedWindow,
} from '../../utils/feedWindow';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import { useNearInFeedWindow } from '../../hooks/useFeedWindowNear';

function box(width: number, height: number) {
  return { width, height, top: 0, left: 0, right: width, bottom: height };
}

/** Where a card three screens below a 600px screen reports from. */
const FAR = {
  boundingClientRect: box(600, 420),
  rootBounds: box(600, 4200),
} as unknown as Partial<IntersectionObserverEntry>;
const NEAR = {
  boundingClientRect: box(600, 420),
  rootBounds: box(600, 2100),
} as unknown as Partial<IntersectionObserverEntry>;

const lifecycle = { mounts: 0, unmounts: 0 };

function Card({ children }: { children?: ReactNode }) {
  useEffect(() => {
    lifecycle.mounts += 1;
    return () => {
      lifecycle.unmounts += 1;
    };
  }, []);
  return <div data-testid="card">{children}</div>;
}

function NearProbe() {
  return <span data-testid="near">{String(useNearInFeedWindow())}</span>;
}

/** Only the observer that says whether a card is within NEAR hears it. */
const nearOnly = (options: IntersectionObserverInit) =>
  options.rootMargin === `${FEED_WINDOW_NEAR} 0px`;

function slotOf(container: HTMLElement) {
  return container.querySelector('[data-feed-slot]') as HTMLElement;
}

describe('FeedWindowSlot', () => {
  let view: ReturnType<typeof fakeIntersectionObserver>;

  beforeEach(() => {
    lifecycle.mounts = 0;
    lifecycle.unmounts = 0;
    view = fakeIntersectionObserver();
  });

  afterEach(() => {
    resetFeedWindow();
    view.restore();
    vi.useRealTimers();
  });

  it('lets a far card go, keeps its height, and brings it back near the screen', () => {
    vi.useFakeTimers();
    const { container } = render(
      <FeedWindowSlot>
        <Card />
      </FeedWindowSlot>
    );
    const slot = slotOf(container);
    expect(view.watched(slot)).toBe(true);

    view.report(slot, false, FAR);
    expect(screen.queryByTestId('card')).toBeNull();
    expect(lifecycle.unmounts).toBe(1);
    expect(slot).toHaveAttribute('data-feed-slot', 'away');
    expect(slot.style.height).toBe('420px');

    view.report(slot, true, NEAR);
    expect(screen.getByTestId('card')).toBeInTheDocument();
    expect(lifecycle.mounts).toBe(2);
    expect(slot).toHaveAttribute('data-feed-slot', 'shown');
    // While the card renders again, nothing above the screen shrinks.
    expect(slot.style.minHeight).toBe('420px');
    expect(slot.style.height).toBe('');

    act(() => {
      vi.advanceTimersByTime(FEED_SLOT_SETTLE_MS);
    });
    expect(slot.style.minHeight).toBe('');
  });

  it('tells its card when it is near, so the card loads its parts ahead of the screen', () => {
    const { container } = render(
      <FeedWindowSlot>
        <NearProbe />
      </FeedWindowSlot>
    );
    const slot = slotOf(container);
    expect(screen.getByTestId('near')).toHaveTextContent('false');

    view.report(slot, true, NEAR);
    expect(screen.getByTestId('near')).toHaveTextContent('true');

    // Further off, not yet far: what it loaded stays loaded.
    view.report(slot, false, FAR, nearOnly);
    expect(slot).toHaveAttribute('data-feed-slot', 'shown');
    expect(screen.getByTestId('near')).toHaveTextContent('true');

    // Gone and back: near from its first render.
    view.report(slot, false, FAR);
    expect(screen.queryByTestId('near')).toBeNull();
    view.report(slot, true, NEAR);
    expect(screen.getByTestId('near')).toHaveTextContent('true');
  });

  it('leaves a card alone while it or the app is hidden', () => {
    const { container } = render(
      <FeedWindowSlot>
        <Card />
      </FeedWindowSlot>
    );
    const slot = slotOf(container);

    // display: none, as under another page or as a hidden row.
    view.report(slot, false, {
      boundingClientRect: box(0, 0),
      rootBounds: box(600, 4200),
    } as unknown as Partial<IntersectionObserverEntry>);
    // A Hub tab hidden with display: none has no screen at all.
    view.report(slot, false, {
      boundingClientRect: box(600, 420),
      rootBounds: box(0, 0),
    } as unknown as Partial<IntersectionObserverEntry>);

    expect(screen.getByTestId('card')).toBeInTheDocument();
    expect(lifecycle.unmounts).toBe(0);
  });

  it('keeps a card while it plays or holds typing, and lets it go after', () => {
    vi.useFakeTimers();
    const { container } = render(
      <>
        <FeedWindowSlot>
          <Card>
            <video data-testid="video" />
          </Card>
        </FeedWindowSlot>
        <FeedWindowSlot>
          <Card>
            <textarea aria-label="Reply" />
          </Card>
        </FeedWindowSlot>
      </>
    );
    const [playing, typing] = Array.from(
      container.querySelectorAll<HTMLElement>('[data-feed-slot]')
    );
    const video = screen.getByTestId('video');
    Object.defineProperty(video, 'paused', {
      value: false,
      configurable: true,
    });
    const reply = screen.getByRole('textbox', { name: 'Reply' });
    reply.focus();

    view.report(playing, false, FAR);
    view.report(typing, false, FAR);

    expect(screen.getAllByTestId('card')).toHaveLength(2);
    expect(lifecycle.unmounts).toBe(0);

    // Paused, and the reply sent: they go at the next look.
    Object.defineProperty(video, 'paused', { value: true });
    reply.blur();
    for (const slot of [playing, typing]) {
      vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue(
        box(600, 420) as DOMRect
      );
    }
    act(() => {
      vi.advanceTimersByTime(FEED_WINDOW_RETRY_MS);
    });
    expect(screen.queryByTestId('card')).toBeNull();
    expect(lifecycle.unmounts).toBe(2);
  });

  it('watches the scroller the page really scrolls in', () => {
    // Framed by Hub or GO on a phone, the page scrolls inside #root.
    const app = document.createElement('div');
    app.id = 'root';
    document.body.appendChild(app);
    const { container } = render(
      <FeedWindowSlot>
        <Card />
      </FeedWindowSlot>,
      { container: app }
    );
    const slot = slotOf(container);
    expect(view.optionsFor(slot).map((options) => options.root)).toEqual([
      document,
      document,
    ]);

    fireEvent.scroll(app);

    const options = view.optionsFor(slot);
    expect(options.map((each) => each.root)).toEqual([app, app]);
    expect(options.map((each) => each.rootMargin)).toEqual([
      `${FEED_WINDOW_NEAR} 0px`,
      `${FEED_WINDOW_FAR} 0px`,
    ]);
    // Chrome reads a percentage scrollMargin as far too wide.
    expect(options.some((each) => 'scrollMargin' in each)).toBe(false);
    app.remove();
  });

  it('shows every card where nothing can tell how far it is', () => {
    view.restore();
    const { container } = render(
      <FeedWindowSlot>
        <Card />
      </FeedWindowSlot>
    );
    expect(slotOf(container)).toHaveAttribute('data-feed-slot', 'shown');
    expect(screen.getByTestId('card')).toBeInTheDocument();
  });
});
