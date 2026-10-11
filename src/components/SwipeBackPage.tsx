import { useLayoutEffect, useState, type ReactNode } from 'react';
import { styled } from '@mui/material/styles';
import { appSurface, headerFill } from '../styles/theme/theme';
import { PHONE_LAYOUT_MEDIA } from '../styles/scrollAway';
import { useSwipeBack } from '../hooks/useSwipeBack';
import { playBackSwipeArrival } from '../utils/pageSwipe';

// On a computer it adds no box at all. On a phone it is the page's own
// sheet, laid out as the centre column lays out a page.
const Sheet = styled('div')(({ theme }) => {
  const tint = headerFill(theme, 'chromeFaint');
  return {
    display: 'contents',
    [PHONE_LAYOUT_MEDIA]: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      minWidth: 0,
      // The room the centre column keeps under a page for the round
      // buttons is the sheet's own, so a moving page reaches the bottom.
      marginBottom: 'calc(-70px - var(--torq-safe-bottom))',
      paddingBottom: 'calc(70px + var(--torq-safe-bottom))',
      '& > *': {
        minWidth: 0,
        maxWidth: '100%',
      },
    },
    // While it moves it is a sheet over the dimmed app, filled as the app
    // fills the page behind it.
    '&[data-swipe-back-active]': {
      position: 'relative',
      zIndex: 2,
      background: `linear-gradient(${tint}, ${tint}), ${appSurface(theme)}`,
    },
  };
});

const Scrim = styled('div')({
  position: 'fixed',
  inset: 0,
  zIndex: 1,
  background: 'rgba(0, 0, 0, 0.38)',
  opacity: 0,
  visibility: 'hidden',
  pointerEvents: 'none',
});

/**
 * Headers a page keeps on <body> on a phone, so they stay pinned however
 * the page scrolls (Discover's, Settings'). They are part of the page.
 */
function pinnedHeaders(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[data-torq-pinned-header]')
  );
}

/**
 * A page over Home on a phone, such as Notifications or a profile: swipe it
 * off to the right, or pull in from the right edge as with Android's back,
 * to go back. Tabs on the page keep their own swipes (useTabSwipe).
 */
export function SwipeBackPage({
  enabled,
  onBack,
  children,
}: {
  enabled: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);
  const [scrim, setScrim] = useState<HTMLDivElement | null>(null);
  useSwipeBack(sheet, {
    enabled,
    onBack,
    scrim,
    companions: pinnedHeaders,
  });
  useLayoutEffect(() => {
    playBackSwipeArrival(sheet);
  }, [sheet]);
  return (
    <>
      {enabled ? <Scrim ref={setScrim} aria-hidden /> : null}
      <Sheet ref={setSheet} data-testid="swipe-back-page">
        {children}
      </Sheet>
    </>
  );
}
