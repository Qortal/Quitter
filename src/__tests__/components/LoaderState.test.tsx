import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  LoaderItem,
  LoaderState,
  renderFeedLoaderItem,
} from '../../components/LoaderState';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import { resetFeedWindow } from '../../utils/feedWindow';
import { holdFeedBodies, resetFeedBodies } from '../../utils/feedBodies';
import { LIST_POSTS_FEED } from '../../constants/qdn';

function allCss() {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
}

describe('LoaderState', () => {
  it('shows an action under the empty message', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <LoaderState
          status="NO_RESULTS"
          emptyTitle="Nothing here"
          emptyMessage="Try something else."
          action={<button type="button">Do it</button>}
        />
      </ThemeProvider>
    );
    const message = screen.getByText('Try something else.');
    const action = screen.getByRole('button', { name: 'Do it' });
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(
      message.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows only a spinner while loading', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <LoaderState
          status="LOADING"
          action={<button type="button">Do it</button>}
        />
      </ThemeProvider>
    );
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Do it' })).toBeNull();
  });

  it('pulses with a keyframe name of its own', () => {
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <LoaderItem />
      </ThemeProvider>
    );
    expect(container.firstElementChild).toBeInTheDocument();
    const css = allCss();
    // A shared name like 'pulse' is replaced by whichever sheet loads last.
    expect(css).not.toMatch(/@keyframes pulse\b/);
    expect(css).toMatch(/@keyframes animation-\w+/);
  });

  describe('in a feed', () => {
    let view: ReturnType<typeof fakeIntersectionObserver>;
    const post = { service: 'DOCUMENT', name: 'Ann', identifier: 'q-post-1' };
    const near = {
      boundingClientRect: { width: 600, height: 160, top: 0, left: 0 },
      rootBounds: { width: 600, height: 2100, top: 0, left: 0 },
    } as unknown as Partial<IntersectionObserverEntry>;

    beforeEach(() => {
      view = fakeIntersectionObserver();
    });

    afterEach(() => {
      resetFeedWindow();
      resetFeedBodies();
      view.restore();
    });

    it("asks for its post's body once its row comes near the screen", async () => {
      const fetchBody = vi.fn();
      holdFeedBodies(LIST_POSTS_FEED, fetchBody);
      const { container } = render(
        <ThemeProvider theme={createTheme()}>
          {renderFeedLoaderItem('LOADING', post)}
        </ThemeProvider>
      );
      await Promise.resolve();
      expect(fetchBody).not.toHaveBeenCalled();

      const slot = container.querySelector('[data-feed-slot]')!;
      view.report(slot, true, near);
      await waitFor(() => expect(fetchBody).toHaveBeenCalledWith(post));
    });

    it('asks for nothing once qapp-core gave up on the body', async () => {
      const fetchBody = vi.fn();
      holdFeedBodies(LIST_POSTS_FEED, fetchBody);
      const { container } = render(
        <ThemeProvider theme={createTheme()}>
          {renderFeedLoaderItem('ERROR', post)}
        </ThemeProvider>
      );
      view.report(container.querySelector('[data-feed-slot]')!, true, near);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fetchBody).not.toHaveBeenCalled();
    });
  });
});
