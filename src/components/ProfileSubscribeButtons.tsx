import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Menu, MenuItem, ListItemText } from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import { styled } from '@mui/system';
import {
  showError,
  useCheckSubscriptionStatus,
  useGlobal,
} from 'qapp-core';
import { useProfileSubscriptions } from '../hooks/useProfileSubscriptions';
import {
  lastSubscriptionButtonState,
  rememberSubscriptionButtonState,
  type SubscriptionButtonState,
} from '../utils/profileSubscriptions';
import { MANAGE_OWNED_SUBSCRIPTIONS_PATH } from '../utils/manageOwnedSubscriptions';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
  navigateIfAlreadyOpen?: boolean;
}) => Promise<unknown>;

const AMBER_BUTTON = {
  background:
    'linear-gradient(180deg, #FFCC80 0%, #FFB74D 42%, #FF9800 100%)',
  color: '#3E2200',
  border: '1px solid #F57C00',
  boxShadow:
    'inset 0 1px 0 rgba(255, 243, 224, 0.7), 0 6px 16px rgba(0, 0, 0, 0.28), 0 0 14px rgba(255, 152, 0, 0.32)',
};

const GREEN_BUTTON = {
  background:
    'linear-gradient(180deg, #8EE5AE 0%, #34B86A 46%, #1E8A48 100%)',
  color: '#F7FFF9',
  border: '1px solid #146B36',
  boxShadow:
    'inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 6px 16px rgba(0, 0, 0, 0.28), 0 0 14px rgba(46, 174, 98, 0.35)',
};

const SubscribeButton = styled(Button, {
  shouldForwardProp: (prop) => prop !== 'subscribed',
})<{ subscribed?: boolean }>(({ theme, subscribed }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
  minWidth: '120px',
  whiteSpace: 'nowrap',
  letterSpacing: '0.01em',
  transition: 'background 180ms ease, box-shadow 180ms ease',
  '&&.MuiButton-contained, &&.MuiButton-containedPrimary': subscribed
    ? GREEN_BUTTON
    : AMBER_BUTTON,
  '&&.MuiButton-contained:hover, &&.MuiButton-containedPrimary:hover': subscribed
    ? {
        background:
          'linear-gradient(180deg, #B6F3CB 0%, #4CC97E 46%, #249653 100%)',
        color: '#F7FFF9',
        borderColor: '#178044',
      }
    : {
        background:
          'linear-gradient(180deg, #FFE0B2 0%, #FFCC80 42%, #FFB74D 100%)',
        color: '#3E2200',
        borderColor: '#FF9800',
      },
  [theme.breakpoints.down('sm')]: {
    flex: 1,
    minWidth: 0,
    width: 'auto',
    padding: theme.spacing(0.875, 1.5),
    fontSize: '0.875rem',
  },
}));

const SubscribeMenuButton = styled(SubscribeButton)(({ theme }) => ({
  flex: '0 0 auto',
  minWidth: '36px',
  width: 'auto',
  paddingLeft: '4px',
  paddingRight: '4px',
  [theme.breakpoints.down('sm')]: {
    flex: '0 0 36px',
    width: 'auto',
  },
}));

type SubscriptionSnapshot = {
  status: string;
  isSubscribed: boolean;
  needsPayment: boolean;
  isOwner: boolean;
  loading: boolean;
  refresh: () => void;
};

type ButtonState = SubscriptionButtonState;

function hubQortalRequest() {
  try {
    if (typeof qortalRequest === 'function') return qortalRequest;
  } catch {
    // Hub injects qortalRequest as a page global. A missing binding throws here.
  }
  const fromWindow = (
    globalThis as {
      qortalRequest?: typeof qortalRequest;
    }
  ).qortalRequest;
  return typeof fromWindow === 'function' ? fromWindow : undefined;
}

async function openSubscriptionsLink(
  qortalLink: string,
  unavailableMessage: string
) {
  const request = hubQortalRequest();
  if (!request) {
    showError(unavailableMessage);
    return;
  }
  try {
    await request({
      action: 'OPEN_NEW_TAB',
      qortalLink,
      navigateIfAlreadyOpen: true,
    });
  } catch (error) {
    console.error('Failed to open Subscriptions:', error);
    showError("Couldn't open Subscriptions. Try again.");
  }
}

export async function openSubscriptionsApp() {
  await openSubscriptionsLink(
    'qortal://APP/Subscriptions',
    'Open Torq in Qortal Hub to manage subscriptions'
  );
}

export async function openSubscriptionApp(groupId: number) {
  await openSubscriptionsLink(
    `qortal://APP/Subscriptions/subscription/subscription-${groupId}`,
    'Open this profile in Qortal Hub to subscribe'
  );
}

export function subscriptionButtonState(
  snapshot: SubscriptionSnapshot | undefined
): ButtonState {
  if (!snapshot || snapshot.loading) return 'subscribe';
  if (snapshot.isOwner || snapshot.status === 'owner') return 'owner';
  if (snapshot.needsPayment || snapshot.status === 'subscribed-unpaid') {
    return 'payment';
  }
  if (snapshot.isSubscribed || snapshot.status === 'subscribed-paid') {
    return 'subscribed';
  }
  return 'subscribe';
}

function buttonLabel(state: ButtonState): string {
  if (state === 'subscribed') return 'Subscribed';
  if (state === 'payment') return 'Payment required';
  if (state === 'owner') return 'Manage Subs';
  return 'Subscribe';
}

/** Who is looking, for the button labels kept on this device. */
function viewerKey(name: string | null, address: string | null) {
  return name && address ? `${address}:${name}` : null;
}

function SubscriptionWatcher({
  groupId,
  name,
  address,
  onChange,
}: {
  groupId: number;
  name: string | null;
  address: string | null;
  onChange: (groupId: number, snapshot: SubscriptionSnapshot) => void;
}) {
  const status = useCheckSubscriptionStatus({
    name,
    address,
    groupId,
    enabled: Boolean(groupId && name && address),
  });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const viewer = viewerKey(name, address);
  // The hook answers once before its first check starts, and keeps the last
  // viewer's answer for a moment after a switch. Neither is this viewer's.
  const checked = useRef(false);
  const lastViewer = useRef(viewer);

  useEffect(() => {
    const switched = lastViewer.current !== viewer;
    lastViewer.current = viewer;
    if (status.loading) checked.current = true;
    const settled =
      !switched &&
      !status.loading &&
      (checked.current || status.status !== 'no-subscription');
    const snapshot = {
      status: status.status,
      isSubscribed: status.isSubscribed,
      needsPayment: status.needsPayment,
      isOwner: status.isOwner,
      loading: !settled,
      refresh: status.refresh,
    };
    if (settled) {
      rememberSubscriptionButtonState(
        viewer,
        groupId,
        subscriptionButtonState(snapshot)
      );
    }
    onChangeRef.current(groupId, snapshot);
  }, [
    address,
    groupId,
    name,
    status.isOwner,
    status.isSubscribed,
    status.loading,
    status.needsPayment,
    status.refresh,
    status.status,
    viewer,
  ]);

  return null;
}

/**
 * Subscribe button for a profile that has launched a subscription.
 * Visible to every viewer, including people who leave Torq subscriptions off.
 * Several private subscriptions collapse into one button with a dropdown.
 */
export function ProfileSubscribeButtons({
  userName,
  groupIds,
}: {
  userName: string;
  groupIds?: number[];
}) {
  const { auth } = useGlobal();
  const { subscriptions } = useProfileSubscriptions(userName, groupIds);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [statuses, setStatuses] = useState<
    Record<number, SubscriptionSnapshot>
  >({});
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const refreshers = useRef(new Map<number, () => void>());

  const rememberStatus = useCallback(
    (groupId: number, snapshot: SubscriptionSnapshot) => {
      refreshers.current.set(groupId, snapshot.refresh);
      setStatuses((current) => {
        const previous = current[groupId];
        if (
          previous &&
          previous.status === snapshot.status &&
          previous.isSubscribed === snapshot.isSubscribed &&
          previous.needsPayment === snapshot.needsPayment &&
          previous.isOwner === snapshot.isOwner &&
          previous.loading === snapshot.loading
        ) {
          return current;
        }
        return { ...current, [groupId]: snapshot };
      });
    },
    []
  );

  useEffect(() => {
    const refreshAll = () => {
      refreshers.current.forEach((refresh) => refresh());
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshAll();
    };
    window.addEventListener('focus', refreshAll);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refreshAll);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const viewer = viewerKey(auth?.name ?? null, auth?.address ?? null);
  // While a check runs, the button keeps what it said last time.
  const stateOf = (groupId: number): ButtonState => {
    const snapshot = statuses[groupId];
    if (snapshot && !snapshot.loading) return subscriptionButtonState(snapshot);
    return lastSubscriptionButtonState(viewer, groupId) ?? 'subscribe';
  };
  const active =
    subscriptions.find((subscription) => subscription.groupId === selectedId) ||
    subscriptions[0];
  const activeState = active ? stateOf(active.groupId) : 'subscribe';
  const subscribed = activeState === 'subscribed';
  const hasMenu = subscriptions.length > 1;

  const navigate = useNavigate();

  const openOwnedSubscriptions = () => {
    navigate(MANAGE_OWNED_SUBSCRIPTIONS_PATH);
  };

  const choose = (groupId: number) => {
    setSelectedId(groupId);
    setMenuAnchor(null);
    const state = stateOf(groupId);
    if (state === 'owner') {
      openOwnedSubscriptions();
      return;
    }
    void openSubscriptionApp(groupId);
  };

  const openActive = () => {
    if (!active) return;
    if (activeState === 'owner') {
      openOwnedSubscriptions();
      return;
    }
    void openSubscriptionApp(active.groupId);
  };

  if (subscriptions.length === 0 || !active) {
    return (
      <>
        {subscriptions.map((subscription) => (
          <SubscriptionWatcher
            key={subscription.groupId}
            groupId={subscription.groupId}
            name={auth?.name ?? null}
            address={auth?.address ?? null}
            onChange={rememberStatus}
          />
        ))}
      </>
    );
  }

  return (
    <>
      {subscriptions.map((subscription) => (
        <SubscriptionWatcher
          key={subscription.groupId}
          groupId={subscription.groupId}
          name={auth?.name ?? null}
          address={auth?.address ?? null}
          onChange={rememberStatus}
        />
      ))}
      <Box
        data-testid="profile-subscribe-control"
        sx={{
          alignItems: 'stretch',
          display: 'inline-flex',
          maxWidth: '100%',
          minWidth: 0,
          width: 'auto',
          '& > .MuiButton-root': { minWidth: 0 },
        }}
      >
      <SubscribeButton
        variant="contained"
        disableElevation
        subscribed={subscribed}
        data-state={activeState}
        data-testid={`profile-subscribe-${active.groupId}`}
        aria-label={buttonLabel(activeState)}
        onClick={openActive}
        sx={
          hasMenu
            ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 }
            : undefined
        }
      >
        {buttonLabel(activeState)}
      </SubscribeButton>
      {hasMenu ? (
        <SubscribeMenuButton
          variant="contained"
          disableElevation
          subscribed={subscribed}
          aria-label="Other subscriptions"
          aria-haspopup="menu"
          data-testid="profile-subscribe-menu"
          onClick={(event) => setMenuAnchor(event.currentTarget)}
          sx={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }}
        >
          <ArrowDropDownIcon />
        </SubscribeMenuButton>
      ) : null}
      </Box>
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
      >
        {subscriptions.map((subscription) => {
          const state = stateOf(subscription.groupId);
          const selected = subscription.groupId === active.groupId;
          return (
            <MenuItem
              key={subscription.groupId}
              selected={selected}
              data-testid={`profile-subscribe-option-${subscription.groupId}`}
              onClick={() => choose(subscription.groupId)}
            >
              <ListItemText
                primary={subscription.title || `Subscription ${subscription.groupId}`}
                secondary={buttonLabel(state)}
              />
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
