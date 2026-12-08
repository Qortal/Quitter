import { Outlet } from 'react-router-dom';
import { atom, useSetAtom } from 'jotai';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { styled } from '@mui/system';
import { useIframe } from '../hooks/useIframeListener';
import { useInitializeProfile } from '../hooks/useInitializeProfile';
import { useInitializeName } from '../hooks/useInitializeName';
import { useInitializeOwnedGroups } from '../hooks/useInitializeOwnedGroups';
import { RefObject, useEffect, useRef, useState } from 'react';
import { useGlobal } from 'qapp-core';
import { useFollowingStorage } from '../hooks/useFollowingStorage';
import { useNotificationStorage } from '../hooks/useNotificationStorage';
import { useInitializePublicNode } from '../hooks/useInitializePublicNode';
import { useInitializeNotificationPermission } from '../hooks/useInitializeNotificationPermission';
import { useMentionNotificationRegistration } from '../hooks/useMentionNotificationRegistration';
import { useRevTray } from '../hooks/useRevTray';
import { revPendingOwnerAtom } from '../state/global/revPending';
import { revOwnPendingAtom } from '../state/global/revs';

const LoadingContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  justifyContent: 'center',
  alignItems: 'center',
  minHeight: 'var(--torq-app-height)',
  padding: theme.spacing(3),
  textAlign: 'center',
  backgroundColor: theme.palette.background.default,
}));
export const scrollRefAtom = atom<RefObject<HTMLElement> | null>(null);

// After this long, waiting for Qortal gets a Retry.
const RETRY_AFTER_MS = 15_000;

/** Signing in, or checking which name to use, before Torq shows. */
function Connecting({ onRetry }: { onRetry: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), RETRY_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [attempt]);

  return (
    <LoadingContainer>
      <CircularProgress size={48} aria-hidden />
      <Typography role="status" color="text.secondary" fontWeight={600}>
        Connecting to Qortal…
      </Typography>
      {slow ? (
        <>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ maxWidth: 320 }}
          >
            This is taking a while. If Qortal is asking you to sign in, answer
            that first.
          </Typography>
          <Button
            variant="contained"
            onClick={() => {
              setAttempt((count) => count + 1);
              onRetry();
            }}
            sx={{ borderRadius: 999, fontWeight: 700, textTransform: 'none' }}
          >
            Retry
          </Button>
        </>
      ) : null}
    </LoadingContainer>
  );
}

const Layout = () => {
  useIframe();
  const { auth } = useGlobal();
  const setScrollRef = useSetAtom(scrollRefAtom);
  const scrollRef = useRef<any>(null);

  useEffect(() => {
    // Attach scrollRef to the body element where scrolling happens
    scrollRef.current = document.body;
    setScrollRef(scrollRef);
  }, [setScrollRef]);

  // Initialize profile from IndexedDB cache on mount
  useInitializeProfile();

  // Check for preferred name and auto-switch before loading the app
  const { isCheckingName } = useInitializeName();

  // Initialize owned groups when auth address is available
  useInitializeOwnedGroups();

  // Initialize following storage background sync
  useFollowingStorage();

  // Initialize notification storage background sync
  useNotificationStorage();

  // Initialize public node status
  useInitializePublicNode();

  // Request notification permission when user is authenticated
  useInitializeNotificationPermission();

  // Register for push notifications when someone mentions the user
  useMentionNotificationRegistration();

  // Find Revs and fetch them in full in the background for the top bar
  useRevTray();

  // Rev likes waiting for approval belong to whoever is signed in, and so
  // do Revs just posted: another account mustn't count them as its own.
  const setRevPendingOwner = useSetAtom(revPendingOwnerAtom);
  const setOwnPendingRevs = useSetAtom(revOwnPendingAtom);
  useEffect(() => {
    setRevPendingOwner(auth?.name ?? '');
    setOwnPendingRevs([]);
  }, [auth?.name, setRevPendingOwner, setOwnPendingRevs]);

  // Show loading indicator while authentication is in progress
  if (auth?.isLoadingUser) {
    // Asks again: Hub shows a new sign-in if the first one went missing.
    return <Connecting onRetry={() => void auth.authenticateUser()} />;
  }

  // Show loading indicator while checking for name (only if authenticated)
  if (auth?.name && isCheckingName) {
    // The name check can't be restarted on its own: start Torq again.
    return <Connecting onRetry={() => window.location.reload()} />;
  }

  // Allow access to the app regardless of profile status
  // Users can browse without authentication or profile
  return (
    <main>
      <Outlet />
    </main>
  );
};

export default Layout;
