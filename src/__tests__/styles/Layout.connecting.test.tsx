import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from '../../styles/Layout';

const state = vi.hoisted(() => ({
  auth: {
    name: '',
    address: '',
    isLoadingUser: true,
    authenticateUser: vi.fn(async () => {}),
  },
  isCheckingName: false,
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: state.auth }),
}));

vi.mock('../../hooks/useInitializeName', () => ({
  useInitializeName: () => ({ isCheckingName: state.isCheckingName }),
}));

vi.mock('../../hooks/useIframeListener', () => ({ useIframe: () => {} }));
vi.mock('../../hooks/useInitializeProfile', () => ({
  useInitializeProfile: () => {},
}));
vi.mock('../../hooks/useInitializeOwnedGroups', () => ({
  useInitializeOwnedGroups: () => {},
}));
vi.mock('../../hooks/useFollowingStorage', () => ({
  useFollowingStorage: () => {},
}));
vi.mock('../../hooks/useNotificationStorage', () => ({
  useNotificationStorage: () => {},
}));
vi.mock('../../hooks/useInitializePublicNode', () => ({
  useInitializePublicNode: () => {},
}));
vi.mock('../../hooks/useInitializeNotificationPermission', () => ({
  useInitializeNotificationPermission: () => {},
}));
vi.mock('../../hooks/useMentionNotificationRegistration', () => ({
  useMentionNotificationRegistration: () => {},
}));
vi.mock('../../hooks/useRevTray', () => ({ useRevTray: () => {} }));

function renderLayout() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <MemoryRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<p>Home feed</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  state.auth = {
    name: '',
    address: '',
    isLoadingUser: true,
    authenticateUser: vi.fn(async () => {}),
  };
  state.isCheckingName = false;
});

describe('Connecting to Qortal', () => {
  it('says what it is waiting for, and offers Retry after 15 seconds', () => {
    renderLayout();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Connecting to Qortal…'
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(14_000);
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(
      screen.getByText(/If Qortal is asking you to sign in, answer that first/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(state.auth.authenticateUser).toHaveBeenCalledTimes(1);
    // A fresh wait before Retry shows again.
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows Torq once signed in', () => {
    state.auth = { ...state.auth, name: 'bob', isLoadingUser: false };
    renderLayout();

    expect(screen.getByText('Home feed')).toBeInTheDocument();
    expect(screen.queryByText('Connecting to Qortal…')).toBeNull();
  });

  it('starts Torq again from a stuck name check', () => {
    state.auth = { ...state.auth, name: 'bob', isLoadingUser: false };
    state.isCheckingName = true;
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    try {
      renderLayout();
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

      expect(reload).toHaveBeenCalledTimes(1);
      expect(state.auth.authenticateUser).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
