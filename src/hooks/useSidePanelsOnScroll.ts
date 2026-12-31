import { useEffect, type RefObject } from 'react';
import { pageScrollTop, subscribePageScroll } from '../utils/pageScroll';

/** Always show the column contents when the page is this close to the top. */
export const SIDE_PANEL_TOP_PX = 48;

export type SidePanelShift = {
  shift: number;
  last: number;
};

export function currentScrollTop(): number {
  return pageScrollTop();
}

/**
 * Move side-panel contents with the feed. Downward scroll pushes them up by
 * the same distance, and upward scroll brings them back at that same speed.
 * The shift stops once the contents have left the column.
 */
export function nextSidePanelShift(
  current: number,
  state: SidePanelShift,
  maxShift: number,
  topPx = SIDE_PANEL_TOP_PX
): SidePanelShift {
  const limit = Math.max(0, maxShift);
  if (current <= topPx) return { shift: 0, last: current };
  const delta = current - state.last;
  const shift = Math.min(limit, Math.max(0, state.shift + delta));
  return { shift, last: current };
}

function panelNodes(
  panels: Array<RefObject<HTMLElement | null> | undefined>
): HTMLElement[] {
  return panels
    .map((panel) => panel?.current)
    .filter((node): node is HTMLElement => Boolean(node));
}

function contentOf(panel: HTMLElement): HTMLElement | null {
  return panel.querySelector<HTMLElement>('[data-side-panel-content]');
}

export function applySidePanelShift(panels: HTMLElement[], shift: number) {
  for (const panel of panels) {
    const height = panel.clientHeight;
    const hidden = height > 0 && shift >= height - 1;
    const content = contentOf(panel);
    if (content) {
      content.style.transform =
        shift > 0 ? `translate3d(0, ${-shift}px, 0)` : '';
      content.dataset.shift = String(Math.round(shift));
    }
    panel.dataset.away = hidden ? 'true' : 'false';
    panel.style.overflow = shift > 0 ? 'hidden' : '';
    if (hidden) panel.setAttribute('aria-hidden', 'true');
    else panel.removeAttribute('aria-hidden');
  }
}

export function useSidePanelContentShift(
  enabled = true,
  ...panels: Array<RefObject<HTMLElement | null> | undefined>
) {
  useEffect(() => {
    const nodes = () => panelNodes(panels);
    if (!enabled) {
      applySidePanelShift(nodes(), 0);
      return;
    }

    const limit = () => {
      const height = Math.max(0, ...nodes().map((node) => node.clientHeight));
      return height > 0 ? height : window.innerHeight || 0;
    };

    const top = currentScrollTop();
    let state: SidePanelShift = {
      last: top,
      shift: top <= SIDE_PANEL_TOP_PX ? 0 : Math.min(limit(), top),
    };
    let frame = 0;

    const paint = () => {
      applySidePanelShift(nodes(), state.shift);
    };

    const apply = (nextTop: number) => {
      state = nextSidePanelShift(nextTop, state, limit());
      paint();
    };

    paint();
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        apply(currentScrollTop());
      });
    };

    const stop = subscribePageScroll(onScroll);
    return () => {
      stop();
      if (frame) window.cancelAnimationFrame(frame);
      applySidePanelShift(nodes(), 0);
    };
    // Refs are stable; the effect should follow the setting, not ref identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}
