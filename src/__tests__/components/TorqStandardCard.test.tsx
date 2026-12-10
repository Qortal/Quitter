import { describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { TorqStandardHost } from '../../components/torqStandard/TorqStandardHost';
import { torqStandardOpenAtom } from '../../state/global/torqStandard';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function renderPost(source: string, onDismiss?: (url: string) => void) {
  const store = createStore();
  const onPostClick = vi.fn();
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        {/* A post opens its page when clicked; the card keeps its clicks. */}
        <div onClick={onPostClick}>
          <QortalAppEmbeds source={source} onDismiss={onDismiss} />
        </div>
        <TorqStandardHost />
      </ThemeProvider>
    </Provider>
  );
  return { store, onPostClick };
}

describe('TorqStandardCard', () => {
  it('shows the guide link in a post as its own card', () => {
    const request = vi.fn();
    (globalThis as unknown as { qortalRequest: typeof request }).qortalRequest =
      request;
    renderPost('Read this: qortal://APP/Torq/standard');

    const card = screen.getByTestId('torq-standard-card');
    expect(
      within(card).getByText('Torq Standard', { selector: 'p' })
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/A guide for coders and agents/)
    ).toBeVisible();
    expect(within(card).getByText('tqc1')).toBeInTheDocument();
    expect(within(card).getByText('tqe1')).toBeInTheDocument();
    // No app card, and no app lookup for Torq.
    expect(screen.queryAllByTestId(/card/)).toHaveLength(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('opens the guide over the page, not the post', async () => {
    const { store, onPostClick } = renderPost('qortal://APP/Torq/standard');

    fireEvent.click(screen.getByRole('button', { name: 'Open guide' }));
    expect(store.get(torqStandardOpenAtom)).toBe(true);
    expect(onPostClick).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', {
      name: /Torq Standard/,
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close Torq Standard' })
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(store.get(torqStandardOpenAtom)).toBe(false);
  });

  it('can be taken out of a draft', () => {
    const onDismiss = vi.fn();
    renderPost('qortal://APP/Torq/standard', onDismiss);
    const card = screen.getByTestId('torq-standard-card');
    const buttons = within(card).getAllByRole('button');
    const dismiss = buttons.find(
      (button) => button.textContent !== 'Open guide'
    );
    expect(dismiss).toBeDefined();
    fireEvent.click(dismiss!);
    expect(onDismiss).toHaveBeenCalledWith('qortal://APP/Torq/standard');
  });
});
