import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useAtomValue } from 'jotai';
import { useUnreadNotificationDot } from '../../hooks/useUnreadNotificationDot';
import {
  hasUnreadNotificationsAtom,
  notificationsAtom,
  type Notification,
} from '../../state/global/notifications';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { rememberSeenNotifications } from '../../utils/notificationTimestamp';
import {
  revPendingOwnerAtom,
  revPendingStoreAtom,
  toggleRevLikeAtom,
} from '../../state/global/revPending';
import { hiddenUsersAtom } from '../../state/global/settings';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

function note(id: string, timestamp: number): Notification {
  return {
    id,
    type: 'reply',
    userName: 'bob',
    message: 'replied to your post',
    timestamp,
    unread: true,
  };
}

function renderDot(notifications: Notification[], viewing: boolean) {
  const store = createTestStore([[notificationsAtom, notifications]]);
  const view = renderHook(
    ({ open }) => {
      useUnreadNotificationDot(open);
      return useAtomValue(hasUnreadNotificationsAtom);
    },
    { wrapper: jotaiWrapper(store), initialProps: { open: viewing } }
  );
  return { ...view, store };
}

describe('useUnreadNotificationDot', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('leaves the bell off for a Rev mention from someone you hid', () => {
    const mention: Notification = {
      ...note('rev-mention-1', Date.now()),
      type: 'rev-mention',
      message: 'mentioned you in a Rev',
    };
    const { result, store } = renderDot([mention], false);
    expect(result.current).toBe(true);

    act(() => store.set(hiddenUsersAtom, ['bob']));
    expect(result.current).toBe(false);
  });

  it('keeps the bell on while Rev likes wait for approval', () => {
    const { result, rerender, store } = renderDot([], false);
    expect(result.current).toBe(false);
    act(() => {
      store.set(revPendingStoreAtom, {});
      store.set(revPendingOwnerAtom, 'alice');
      store.set(toggleRevLikeAtom, {
        rev: { identifier: 'rev-1', name: 'bob' },
        shown: false,
      });
    });
    expect(result.current).toBe(true);
    // The list shows the card for them, so the bell rests while it is open.
    rerender({ open: true });
    expect(result.current).toBe(false);
    rerender({ open: false });
    expect(result.current).toBe(true);
  });

  it('lights the bell for a new notification', () => {
    const { result } = renderDot([note('reply-1', Date.now() - 1000)], false);
    expect(result.current).toBe(true);
  });

  it('turns the bell off while the list is open and after leaving it', () => {
    // A phone clock that runs behind the node sees this one in the future.
    const { result, rerender } = renderDot(
      [note('reply-1', Date.now() + 90_000)],
      false
    );
    expect(result.current).toBe(true);

    rerender({ open: true });
    expect(result.current).toBe(false);

    rerender({ open: false });
    expect(result.current).toBe(false);
  });

  it('keeps the bell off for notifications arriving while the list is open', () => {
    const { result, rerender, store } = renderDot([], true);
    act(() => {
      store.set(notificationsAtom, [note('reply-2', Date.now() + 5000)]);
    });
    expect(result.current).toBe(false);
    rerender({ open: false });
    expect(result.current).toBe(false);
  });

  it('turns the bell off when the only new notification gets seen', () => {
    const fresh = note('post-1', Date.now() - 1000);
    const { result } = renderDot([fresh], false);
    expect(result.current).toBe(true);
    act(() => {
      rememberSeenNotifications('alice', [fresh]);
    });
    expect(result.current).toBe(false);
  });
});
