import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { createStore, Provider } from 'jotai';
import { GroupsPage } from '../../components/GroupsPage';
import {
  memberGroupsAtom,
  memberGroupsFailedAtom,
  memberGroupsReloadAtom,
} from '../../state/global/profile';

const { prefix } = vi.hoisted(() => {
  const buildSearchPrefix = vi.fn(async () => 'group-prefix');
  return {
    prefix: {
      buildSearchPrefix,
      operations: { buildSearchPrefix },
    },
  };
});

vi.mock('../../components/AddGroupPage', () => ({
  AddGroupPage: () => null,
}));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: () => null,
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ identifierOperations: prefix.operations }),
  ResourceListDisplay: () => <div data-testid="group-feed" />,
  showError: vi.fn(),
  checkGroupHasSubscription: vi.fn(),
  useCheckSubscriptionStatus: () => ({
    status: 'no-subscription',
    isSubscribed: false,
    needsPayment: false,
    isOwner: false,
    loading: false,
    refresh: () => {},
  }),
}));

function renderPage(store: ReturnType<typeof createStore>) {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ThemeProvider theme={createTheme()}>
          <GroupsPage />
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );
}

describe('Subscriptions when loading fails', () => {
  it('offers Retry when the groups could not be fetched', () => {
    const store = createStore();
    store.set(memberGroupsFailedAtom, true);
    renderPage(store);

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't load your subscriptions"
    );
    expect(screen.queryByText('No Subscriptions Yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(store.get(memberGroupsReloadAtom)).toBe(1);
  });

  it('waits, without an error, while the groups load', () => {
    renderPage(createStore());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('shows no subscriptions as empty, not as a failure', () => {
    const store = createStore();
    store.set(memberGroupsAtom, new Map());
    renderPage(store);
    expect(screen.getByText('No Subscriptions Yet')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(prefix.buildSearchPrefix).not.toHaveBeenCalled();
  });

  it('offers Retry when the group search cannot be built', async () => {
    prefix.buildSearchPrefix.mockRejectedValueOnce(new Error('hash failed'));
    const store = createStore();
    store.set(memberGroupsAtom, new Map([[5, 'Club']]));
    renderPage(store);

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('group-feed')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() =>
      expect(prefix.buildSearchPrefix).toHaveBeenCalledTimes(2)
    );
  });
});
