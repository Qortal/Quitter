import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { NotificationsPage } from '../../components/NotificationsPage';
import { notificationsAtom } from '../../state/global/notifications';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'me' } }),
}));

function renderPage() {
  const store = createStore();
  store.set(notificationsAtom, []);
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <NotificationsPage />
      </ThemeProvider>
    </Provider>
  );
}

describe('NotificationsPage notes on Mentions and Replies', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('says mentions come from anyone but people you’ve blocked', async () => {
    renderPage();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Mentions' }));

    expect(
      screen.getByText(
        "Mentions from anyone show here, except from people you've blocked."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "When someone mentions you, your Q-App or your website, you'll see it here."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/users you are following/)).toBeNull();
  });

  it('says replies come from anyone but people you’ve blocked', async () => {
    renderPage();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Replies' }));

    expect(
      screen.getByText(
        "Replies from anyone show here, except from people you've blocked."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/users you are following/)).toBeNull();
  });

  it('leaves the note off the other tabs', () => {
    renderPage();
    expect(screen.queryByText(/from anyone show here/)).toBeNull();
  });
});
