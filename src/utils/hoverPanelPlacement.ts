/** Space kept between a hover panel and the edge of the screen or top bars. */
const EDGE_GAP = 8;
/** Shortest panel worth showing when neither side has room for all of it. */
const MIN_PANEL_HEIGHT = 160;

export interface HoverPanelPlacement {
  below: boolean;
  /** Set only when the panel is taller than the room on its side. */
  maxHeight?: number;
}

/**
 * A count's hover panel opens above it, unless the top bars or the top of the
 * screen would cut it and there is more room below. A panel taller than the
 * room on its side gets a cap so its list scrolls instead.
 */
export function placeHoverPanel(
  anchor: { top: number; bottom: number },
  panelHeight: number,
  view: { top: number; bottom: number },
  gap: number
): HoverPanelPlacement {
  const above = anchor.top - view.top - gap - EDGE_GAP;
  const below = view.bottom - anchor.bottom - gap - EDGE_GAP;
  const drop = panelHeight > above && below > above;
  const room = drop ? below : above;
  if (panelHeight <= room) return { below: drop };
  return {
    below: drop,
    maxHeight: Math.max(Math.floor(room), MIN_PANEL_HEIGHT),
  };
}

/** Bottom edge of the sticky or fixed bars across the top of the screen at x. */
export function topBarsEdge(x: number, ignore?: Element | null): number {
  if (typeof document.elementsFromPoint !== 'function') return 0;
  let edge = 0;
  for (const element of document.elementsFromPoint(x, 1)) {
    if (ignore?.contains(element)) continue;
    const { position } = window.getComputedStyle(element);
    if (position !== 'sticky' && position !== 'fixed') continue;
    const rect = element.getBoundingClientRect();
    // A full-screen layer (a backdrop or background video) is not a bar.
    if (rect.top > 1 || rect.height > window.innerHeight / 2) continue;
    edge = Math.max(edge, rect.bottom);
  }
  return edge;
}
