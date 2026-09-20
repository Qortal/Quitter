const SELECT_DRAG_THRESHOLD_PX = 6;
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

export function shouldIgnorePostNavigation(
  event: { detail: number; clientX: number; clientY: number; target?: EventTarget | null },
  pointerStart?: { x: number; y: number } | null
) {
  if (suppressPostNavigationUntil && Date.now() < suppressPostNavigationUntil) {
    return true;
  }
  const target = event.target;
  if (
    target instanceof Element &&
    target.closest('[data-post-actions], [data-reaction-users]')
  ) {
    return true;
  }
  if (event.detail > 1) return true;
  if (hasTextSelection()) return true;
  if (!pointerStart) return false;
  return (
    Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) >
    SELECT_DRAG_THRESHOLD_PX
  );
}
