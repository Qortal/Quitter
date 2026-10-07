const SELECT_DRAG_THRESHOLD_PX = 24;
const POST_NAV_SUPPRESS_MS = 500;

let suppressPostNavigationUntil = 0;

export function suppressPostNavigation(ms = POST_NAV_SUPPRESS_MS) {
  suppressPostNavigationUntil = Date.now() + ms;
}

export function resetPostNavigationSuppress() {
  suppressPostNavigationUntil = 0;
}

export function stopPostCardNavigation(event: {
  stopPropagation(): void;
  preventDefault?: () => void;
}) {
  event.stopPropagation();
  event.preventDefault?.();
  suppressPostNavigation();
}

export function hasTextSelection() {
  if (typeof window === 'undefined') return false;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return false;
  }
  return selection.toString().trim().length > 0;
}

/** A reply-count render can cancel the pointer. Open if the press barely moved. */
export function shouldRecoverCancelledPostPress(
  event: { clientX: number; clientY: number },
  pointerStart?: { x: number; y: number } | null
) {
  if (suppressPostNavigationUntil && Date.now() < suppressPostNavigationUntil) {
    return false;
  }
  if (hasTextSelection()) return false;
  if (!pointerStart) return false;
  return (
    Math.hypot(
      event.clientX - pointerStart.x,
      event.clientY - pointerStart.y
    ) <= SELECT_DRAG_THRESHOLD_PX
  );
}

const POST_CONTROL_SELECTOR =
  '[data-post-control], [data-qortal-app-embed], [data-post-actions], [data-reaction-users], [data-post-attachments], [data-audio-player], .MuiRating-root, .MuiMenu-root, .MuiSelect-root, [role="listbox"], [role="option"]';

export function shouldIgnorePostNavigation(
  event: {
    detail: number;
    clientX: number;
    clientY: number;
    target?: EventTarget | null;
  },
  pointerStart?: { x: number; y: number } | null,
  options?: { controlRoot?: EventTarget | null }
) {
  if (suppressPostNavigationUntil && Date.now() < suppressPostNavigationUntil) {
    return true;
  }
  const target = event.target;
  if (target instanceof Element) {
    const control = target.closest(POST_CONTROL_SELECTOR);
    if (control && control !== options?.controlRoot) return true;
  }
  if (event.detail > 1) return true;
  if (hasTextSelection()) return true;
  if (!pointerStart) return false;
  return (
    Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) >
    SELECT_DRAG_THRESHOLD_PX
  );
}

/** Gap between a wrapped link's lines that still counts as the link. */
const LINK_GAP_SLOP_PX = 2;

/**
 * A link that wraps onto two lines only covers its text, so a press on the
 * line spacing between them lands on the post. Returns the link it belongs to.
 */
export function linkInLineGap(
  root: Element | null | undefined,
  x: number,
  y: number
): HTMLElement | null {
  if (!root) return null;
  const links = root.querySelectorAll<HTMLElement>('[data-post-link]');
  for (const link of links) {
    const rects = Array.from(link.getClientRects())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .sort((a, b) => a.top - b.top);
    for (let i = 0; i + 1 < rects.length; i += 1) {
      const above = rects[i];
      const below = rects[i + 1];
      if (below.top <= above.top + 1) continue; // same line
      const top = Math.min(above.bottom, below.top) - LINK_GAP_SLOP_PX;
      const bottom = Math.max(above.bottom, below.top) + LINK_GAP_SLOP_PX;
      const left = Math.min(above.left, below.left);
      const right = Math.max(above.right, below.right);
      if (y >= top && y <= bottom && x >= left && x <= right) return link;
    }
  }
  return null;
}

/** Sends a press in a wrapped link's line gap to the link. True when it did. */
export function clickLinkInLineGap(event: {
  currentTarget: EventTarget | null;
  clientX: number;
  clientY: number;
  stopPropagation(): void;
  preventDefault?: () => void;
}): boolean {
  const root =
    event.currentTarget instanceof Element ? event.currentTarget : null;
  const link = linkInLineGap(root, event.clientX, event.clientY);
  if (!link) return false;
  stopPostCardNavigation(event);
  link.click();
  return true;
}
