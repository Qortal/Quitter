import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const qortalRequest = vi.fn();
(globalThis as { qortalRequest?: unknown }).qortalRequest = qortalRequest;

import { useGlobal } from 'qapp-core';
import { useInitializeNotificationPermission } from '../../hooks/useInitializeNotificationPermission';
import { createStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  declinedNotificationPermissionAtom,
  notificationPermissionAtom,
} from '../../state/global/notifications';

const ADDRESS = 'QaliceAddress';

// Hub with the permission saved from an earlier visit. It answers
// NOTIFICATION_PERMISSION without a dialog; `resume` decides how.
function savedPermissionHub(resume: () => Promise<unknown>) {
  qortalRequest.mockImplementation(async (request: { action: string }) => {
    switch (request.action) {
      case 'SHOW_ACTIONS':
        return ['NOTIFICATION_PERMISSION', 'NOTIFICATION_HAS_PERMISSION'];
      case 'NOTIFICATION_HAS_PERMISSION':
        return true;
      case 'NOTIFICATION_PERMISSION':
        return resume();
      default:
        return undefined;
    }
  });
}

function permissionCalls() {
  return qortalRequest.mock.calls.filter(
    ([request]) => request.action === 'NOTIFICATION_PERMISSION'
  ).length;
}

function renderPermission() {
  const store = createStore();
  const view = renderHook(() => useInitializeNotificationPermission(), {
    wrapper: jotaiWrapper(store),
  });
  return { store, ...view };
}

describe('useInitializeNotificationPermission', () => {
  beforeEach(() => {
    vi.mocked(useGlobal).mockReturnValue({
      auth: { name: 'alice', address: ADDRESS },
    } as unknown as ReturnType<typeof useGlobal>);
  });

  afterEach(() => {
    qortalRequest.mockReset();
  });

  // Hub's NOTIFICATION_ADD needs this session's grant, not only the saved one.
  it('asks Hub for the session grant before counting a saved permission', async () => {
    let grant: (value: boolean) => void = () => {};
    savedPermissionHub(
      () =>
        new Promise((resolve) => {
          grant = resolve;
        })
    );
    const { store, unmount } = renderPermission();

    await waitFor(() => expect(permissionCalls()).toBe(1));
    // Alerts are registered only once Hub has granted the session.
    expect(store.get(notificationPermissionAtom)).toBeNull();

    await act(async () => grant(true));
    expect(store.get(notificationPermissionAtom)).toBe(true);
    unmount();
  });

  it('does not count a failed session grant as a decline, and retries on return', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    savedPermissionHub(() => Promise.reject(new Error('Hub is busy')));
    const { store, unmount } = renderPermission();

    await waitFor(() => expect(errors).toHaveBeenCalled());
    expect(store.get(notificationPermissionAtom)).toBeNull();
    expect(store.get(declinedNotificationPermissionAtom)).toEqual({});

    // Coming back to Torq asks again.
    savedPermissionHub(async () => true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() =>
      expect(store.get(notificationPermissionAtom)).toBe(true)
    );
    expect(permissionCalls()).toBe(2);
    errors.mockRestore();
    unmount();
  });
});
