/** Helpers the chain cards share. */
import { useGlobal } from 'qapp-core';
import type { Theme } from '@mui/material/styles';
import { useInRouterContext, useNavigate } from 'react-router-dom';

/** How a card's state reads: open, under way, done, or nothing to do. */
export type Tone = 'open' | 'busy' | 'done' | 'muted';

export interface CardActions {
  /** Opens the transaction's own page. Missing on that page. */
  onOpen?: () => void;
  onDismiss?: () => void;
  onUserClick?: (name: string) => void;
  /** In the composer: nothing on the card leaves the post being written. */
  editing?: boolean;
}

/** Some tests render cards without a router. */
export function useNavigateIfRouted() {
  const routed = useInRouterContext();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return routed ? useNavigate() : null;
}

export function stopPress(event: React.SyntheticEvent) {
  event.stopPropagation();
}

export const pressGuards = {
  onPointerDown: stopPress,
  onMouseDown: stopPress,
  onTouchStart: stopPress,
};

export function formatDay(timestamp?: number): string {
  if (!timestamp) return '';
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function toneColor(tone: Tone, theme: Theme): string {
  switch (tone) {
    case 'open':
      return theme.palette.primary.main;
    case 'busy':
      return theme.palette.warning.main;
    case 'done':
      return theme.palette.success.main;
    default:
      return theme.palette.text.secondary;
  }
}

export function openProfile(
  name: string,
  onUserClick: ((name: string) => void) | undefined,
  navigate: ReturnType<typeof useNavigate> | null
) {
  if (onUserClick) onUserClick(name);
  else navigate?.(`/user/${name}`);
}

export function useViewerAddress(): string {
  const { auth } = useGlobal();
  return (auth as { address?: string } | null)?.address || '';
}
