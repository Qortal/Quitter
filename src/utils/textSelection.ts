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
