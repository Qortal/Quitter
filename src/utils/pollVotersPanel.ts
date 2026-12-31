export const POLL_VOTERS_PANEL_MARGIN = 12;
export const POLL_VOTERS_PANEL_DESKTOP_WIDTH = 280;
export const POLL_VOTERS_PANEL_MOBILE_MAX_WIDTH = 360;
export const POLL_VOTERS_COMPACT_WIDTH = 1000;
export const POLL_VOTERS_LONG_PRESS_MS = 450;

export function pollVotersPanelWidth(viewportWidth: number): number {
  const compact = viewportWidth <= POLL_VOTERS_COMPACT_WIDTH;
  const preferred = compact
    ? POLL_VOTERS_PANEL_MOBILE_MAX_WIDTH
    : POLL_VOTERS_PANEL_DESKTOP_WIDTH;
  return Math.max(
    0,
    Math.min(preferred, viewportWidth - POLL_VOTERS_PANEL_MARGIN * 2)
  );
}

export function estimatePollVotersPanelHeight(voterCount: number): number {
  return 52 + Math.min(Math.max(voterCount, 1), 6) * 52;
}

export function placePollVotersPanel({
  trigger,
  viewportWidth,
  viewportHeight,
  panelWidth,
  panelHeight,
  margin = POLL_VOTERS_PANEL_MARGIN,
}: {
  trigger: Pick<DOMRect, 'top' | 'left' | 'width' | 'height' | 'bottom'>;
  viewportWidth: number;
  viewportHeight: number;
  panelWidth: number;
  panelHeight: number;
  margin?: number;
}): {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  placement: 'above' | 'below';
} {
  const width = Math.min(panelWidth, Math.max(0, viewportWidth - margin * 2));
  const spaceAbove = trigger.top - margin;
  const spaceBelow = viewportHeight - trigger.bottom - margin;
  const placement: 'above' | 'below' =
    spaceBelow >= Math.min(panelHeight, 168) && spaceBelow >= spaceAbove
      ? 'below'
      : 'above';
  const maxHeight = Math.max(120, placement === 'below' ? spaceBelow : spaceAbove);
  const height = Math.min(panelHeight, maxHeight);
  const gap = 8;
  const compact = viewportWidth <= POLL_VOTERS_COMPACT_WIDTH;
  const centerX = trigger.left + trigger.width / 2;
  const left = compact
    ? Math.max(margin, (viewportWidth - width) / 2)
    : Math.min(
        Math.max(margin, centerX - width / 2),
        Math.max(margin, viewportWidth - width - margin)
      );
  const rawTop =
    placement === 'below' ? trigger.bottom + gap : trigger.top - gap - height;
  const top = Math.min(
    Math.max(margin, rawTop),
    Math.max(margin, viewportHeight - height - margin)
  );

  return { left, top, width, maxHeight, placement };
}
