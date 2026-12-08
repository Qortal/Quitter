import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetRichQAppCache } from '../../utils/qappRichLinks';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const fetchMock = vi.fn();
const pages = new Map<string, unknown>();

function renderPost(text: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={text} />
    </ThemeProvider>
  );
}

beforeEach(() => {
  resetRichQAppCache();
  pages.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const match = /^\/arbitrary\/JSON\/([^/]+)\/linqs_profile$/.exec(url);
    const page = match ? pages.get(decodeURIComponent(match[1])) : undefined;
    return {
      ok: page !== undefined,
      text: async () =>
        page === undefined ? '{"error":401}' : JSON.stringify(page),
      json: async () => page ?? null,
    };
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Linqs cards', () => {
  it('shows the page in its own colours with its first rows', async () => {
    pages.set('Mugician', {
      v: 1,
      app: 'linqs',
      name: 'Mugician',
      title: 'Mugician',
      bio: 'Hi! Here is everything I do in one place.',
      theme: { bg: '#0f241b', bg2: '#25573f', text: '#e9f3ea', button: 'pill' },
      blocks: [
        {
          id: 'a',
          type: 'link',
          title: 'Qortal World',
          url: 'qortal://APP/Qortal%20World',
          icon: '🌎',
        },
        {
          id: 'b',
          type: 'link',
          title: 'Cooperate',
          url: 'qortal://APP/Cooperate',
        },
        {
          id: 'c',
          type: 'link',
          title: 'Hidden',
          url: 'qortal://APP/X',
          hidden: true,
        },
        {
          id: 'd',
          type: 'link',
          title: 'Fascicle',
          url: 'qortal://APP/Fascicle',
        },
        { id: 'e', type: 'link', title: 'Qrisp', url: 'qortal://APP/Qrisp' },
        {
          id: 'f',
          type: 'link',
          title: 'Q-Builder',
          url: 'qortal://APP/Q-Builder',
        },
        { id: 'g', type: 'tip', title: 'Support me' },
      ],
      pay: { coins: { QORT: true, BTC: '1J5p9UMaxTDYK96RzqNosfDqtmzsVxvTf' } },
    });
    renderPost('My page qortal://APP/Linqs/Mugician');

    const card = await screen.findByTestId('linqs-card');
    const preview = await within(card).findByTestId('linqs-preview');
    expect(
      within(preview).getByText('Hi! Here is everything I do in one place.')
    ).toBeTruthy();
    const rows = within(preview).getAllByTestId('linqs-row');
    expect(rows.map((row) => row.textContent)).toEqual([
      '🌎Qortal World',
      'Cooperate',
      'Fascicle',
      'Qrisp',
    ]);
    expect(within(preview).getByText('+2 more')).toBeTruthy();
    expect(within(card).getByText('5 links · Tips in 2 coins')).toBeTruthy();
    expect(
      within(card).getByRole('button', { name: /Open page/ })
    ).toBeTruthy();
  });

  it('says so when the name has no page', async () => {
    renderPost('qortal://APP/Linqs/nobody');
    expect(
      await screen.findByText('nobody has no Linqs page yet.')
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /Open Linqs/ })).toBeTruthy();
  });
});
