import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: null }),
}));

import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { clearAppMentionCache } from '../../utils/appMentions';

const LINK = 'qortal://APP/Publisher?identifier=go-widget-news';
const PAGE = 'qortal://use-app-page/APP/Publisher?identifier=go-widget-news';

function widgetRows(tags = ['go-widget']) {
  return [
    // Core matches part of an identifier: a longer one comes back too.
    {
      name: 'Publisher',
      identifier: 'go-widget-news-old',
      metadata: { title: 'Old News', tags: ['go-widget'] },
    },
    {
      name: 'Publisher',
      identifier: 'go-widget-news',
      metadata: {
        title: 'Daily News',
        description: 'Headlines on your Home',
        tags,
      },
    },
  ];
}

let request: ReturnType<typeof vi.fn>;

function renderEmbed(source = `Put this on Home ${LINK}`) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={source} />
    </ThemeProvider>
  );
}

describe('widget links in posts', () => {
  beforeEach(() => {
    clearAppMentionCache();
    request = vi.fn(async (params: { action: string }) =>
      params.action === 'SEARCH_QDN_RESOURCES' ? widgetRows() : null
    );
    (globalThis as { qortalRequest?: unknown }).qortalRequest = request;
  });

  afterEach(() => {
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('shows the widget itself, not the name’s main Q-App', async () => {
    renderEmbed();
    expect(await screen.findByTestId('widget-embed-title')).toHaveTextContent(
      'Daily News'
    );
    expect(screen.getByText('Headlines on your Home')).toBeInTheDocument();
    expect(document.querySelector('[data-qortal-app-embed]')).toBeNull();
  });

  it('opens the widget’s page in Hub to add it to Home', async () => {
    renderEmbed();
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Home' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: PAGE,
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: LINK,
      })
    );
  });

  it('opens the widget itself when Hub can’t open widget pages yet', async () => {
    request.mockImplementation(
      async (params: { action: string; qortalLink?: string }) => {
        if (params.action === 'SEARCH_QDN_RESOURCES') return widgetRows();
        if (params.qortalLink === PAGE) throw new Error('Invalid link');
        return null;
      }
    );
    renderEmbed();
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Home' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: LINK,
      })
    );
  });

  it('offers no Add to Home once its publisher retired it', async () => {
    request.mockImplementation(async (params: { action: string }) =>
      params.action === 'SEARCH_QDN_RESOURCES' ? widgetRows(['news']) : null
    );
    renderEmbed();
    expect(
      await screen.findByText('No longer offered as a widget by its publisher.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to Home' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  });
});
