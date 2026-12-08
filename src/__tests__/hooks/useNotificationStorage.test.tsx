import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({ auth: { name: 'alice' } })),
  showError: vi.fn(),
}));

vi.mock('../../utils/notificationStorageDB', () => ({
  loadShownNotifications: vi.fn(async () => []),
  addShownNotifications: vi.fn(async () => {}),
  loadSnackbarEnabled: vi.fn(async () => false),
  saveSnackbarEnabled: vi.fn(async () => {}),
  loadSoundEnabled: vi.fn(async () => true),
  saveSoundEnabled: vi.fn(async () => {}),
}));

import { showError } from 'qapp-core';
import { useNotificationStorage } from '../../hooks/useNotificationStorage';
import {
  notificationPrefsLoadedForAtom,
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../../state/global/notifications';
import {
  loadShownNotifications,
  saveSnackbarEnabled,
  saveSoundEnabled,
} from '../../utils/notificationStorageDB';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

function renderStorage() {
  const store = createTestStore();
  renderHook(() => useNotificationStorage(), {
    wrapper: jotaiWrapper(store),
  });
  return store;
}

describe('useNotificationStorage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearErrorLog();
  });

  it('shows the stored choices without saving them back', async () => {
    const store = renderStorage();
    expect(store.get(notificationPrefsLoadedForAtom)).toBeNull();

    await waitFor(() => {
      expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    });
    expect(store.get(notificationSoundEnabledAtom)).toBe(true);
    // The backup takes changes from here on as the viewer's.
    expect(store.get(notificationPrefsLoadedForAtom)).toBe('alice');
    expect(saveSnackbarEnabled).not.toHaveBeenCalled();
    expect(saveSoundEnabled).not.toHaveBeenCalled();
  });

  it("saves the viewer's changes", async () => {
    const store = renderStorage();
    await waitFor(() => {
      expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    });

    act(() => store.set(notificationSnackbarEnabledAtom, true));
    act(() => store.set(notificationSoundEnabledAtom, false));

    await waitFor(() => {
      expect(saveSnackbarEnabled).toHaveBeenCalledWith(true);
      expect(saveSoundEnabled).toHaveBeenCalledWith(false);
    });
  });

  it('still loads and saves them when the shown list fails to load', async () => {
    vi.mocked(loadShownNotifications).mockRejectedValueOnce(
      new Error('IndexedDB closed')
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = renderStorage();
    await waitFor(() => {
      expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    });

    act(() => store.set(notificationSnackbarEnabledAtom, true));

    await waitFor(() => {
      expect(saveSnackbarEnabled).toHaveBeenCalledWith(true);
    });
  });

  it('says so when a change could not be saved', async () => {
    vi.mocked(saveSoundEnabled).mockRejectedValueOnce(new Error('quota'));
    const store = renderStorage();
    await waitFor(() => {
      expect(store.get(notificationSnackbarEnabledAtom)).toBe(false);
    });

    act(() => store.set(notificationSoundEnabledAtom, false));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith(
        "Couldn't save that on this device. Try again."
      );
    });
    expect(getErrorLog().map((entry) => entry.source)).toContain(
      'Notification settings'
    );

    // Turning it back on is a change from what is stored, so it saves.
    act(() => store.set(notificationSoundEnabledAtom, true));
    act(() => store.set(notificationSoundEnabledAtom, false));
    await waitFor(() => {
      expect(saveSoundEnabled).toHaveBeenLastCalledWith(false);
    });
  });
});
