import { CircularProgress } from '@mui/material';
import { keyframes, styled } from '@mui/system';

const fadeIn = keyframes({ from: { opacity: 0 } });

// Fades in only after React's 300ms hold on a fallback, so a page whose
// file arrives in that time never flashes it.
const Waiting = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  padding: '48px 0',
  animation: `${fadeIn} 200ms ease-out 350ms backwards`,
});

/** Stands in for a page whose file is still loading. */
export function PageWaiting() {
  return (
    <Waiting data-testid="page-waiting">
      <CircularProgress size={28} aria-label="Loading" />
    </Waiting>
  );
}
