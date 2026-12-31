import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetRichQAppCache } from '../../utils/qappRichLinks';
import { openQortalAppOrWebsite } from '../../utils/qortalAppMetadata';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../utils/qortalAppMetadata', async (original) => ({
  ...(await original<object>()),
  openQortalAppOrWebsite: vi.fn(async () => undefined),
}));

const ALICE = 'QaXicAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const LINK = 'qortal://APP/QCV/cv/alice';

const answers = new Map<string, unknown>();
const fetchMock = vi.fn();

function renderPost(text: string, onDismiss?: (url: string) => void) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={text} onDismiss={onDismiss} />
    </ThemeProvider>
  );
}

function account(record: Record<string, unknown> | null) {
  answers.set('/names/alice', { name: 'alice', owner: ALICE });
  answers.set(`/addresses/${ALICE}`, { level: 5, blocksMinted: 1200 });
  answers.set(`/groups/member/${ALICE}`, [{ groupId: 694 }]);
  answers.set(`/names/primary/${ALICE}`, { name: 'alice' });
  answers.set(`/transactions/address/${ALICE}`, [
    { timestamp: Date.UTC(2023, 4, 15) },
  ]);
  if (record) {
    answers.set('/arbitrary/resources/search?excludeblocked', [
      { name: 'alice', identifier: 'qcv-cv' },
    ]);
    answers.set('/arbitrary/JSON/alice/qcv-cv', {
      schema: 'qcv-pinned-cv-v1',
      address: ALICE,
      about: 'I make small tools.',
      pinnedAt: Date.UTC(2026, 11, 20),
      ...record,
    });
  }
}

/** The kinds of work they have none of, looked up last. */
function emptyPlaces() {
  for (const service of ['VIDEO', '']) {
    answers.set(`/arbitrary/resources/search?mode=ALL&service=${service}`, []);
  }
}

beforeEach(() => {
  resetRichQAppCache();
  answers.clear();
  vi.mocked(openQortalAppOrWebsite).mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const key = [...answers.keys()].find((path) => url.startsWith(path));
    const body = key === undefined ? { error: 401 } : answers.get(key);
    return {
      ok: key !== undefined,
      status: key === undefined ? 404 : 200,
      text: async () => JSON.stringify(body),
      json: async () => body,
    };
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('QCV cards', () => {
  it('shows a pinned CV from its saved copy, without the slow reads', async () => {
    account({
      snapshot: {
        at: Date.UTC(2026, 6, 15),
        made: 340,
        days: 41,
        first: Date.UTC(2022, 2, 3),
        months: [
          [2022 * 12 + 2, 40],
          [2026 * 12 + 5, 300],
        ],
        sites: [['app', 'Alice App', 1]],
        apps: [['Q-Tube', 12]],
        works: 13,
      },
    });
    renderPost(LINK);
    const card = await screen.findByTestId('qcv-card');
    expect(await within(card).findByText('I make small tools.')).toBeVisible();
    expect(within(card).getByRole('heading', { name: 'alice' })).toBeVisible();
    expect(within(card).getByText('Minter')).toBeInTheDocument();
    // QCV's picture, as its name has it on QDN.
    expect(
      card.querySelector('img[src*="/THUMBNAIL/QCV/qortal_avatar"]')
    ).not.toBeNull();
    expect(await within(card).findByText(/On Qortal since/)).toHaveTextContent(
      '2022'
    );
    expect(within(card).getByText('Alice App · Q-App')).toBeInTheDocument();
    expect(within(card).getByText('12 videos on Q-Tube')).toBeInTheDocument();
    expect(
      within(card).getByRole('img', { name: /340 transactions on 41/ })
    ).toBeInTheDocument();
    // The figures are as old as the copy, and the chart ends with it.
    const activity = within(card).getByTestId('qcv-activity');
    expect(activity).toHaveTextContent(/as of .*2026/);
    expect(activity).toHaveTextContent(/Jul 2026$/);
    const paths = fetchMock.mock.calls.map(([url]) => String(url));
    expect(paths.some((path) => path.startsWith('/transactions/'))).toBe(false);
    expect(paths.some((path) => path.includes('?mode=ALL&service='))).toBe(
      false
    );
  });

  it('reads the chain and QDN for a CV that is not pinned', async () => {
    account(null);
    answers.set(`/names/address/${ALICE}`, [{ name: 'alice' }]);
    emptyPlaces();
    answers.set('/arbitrary/resources/search?mode=ALL&service=VIDEO', [
      {
        name: 'alice',
        service: 'VIDEO',
        identifier: 'qtube_vid_one_1',
        size: 900,
        created: 5,
      },
    ]);
    renderPost(LINK);
    const card = await screen.findByTestId('qcv-card');
    expect(
      await within(card).findByText('1 video on Q-Tube')
    ).toBeInTheDocument();
    expect(await within(card).findByText(/On Qortal since/)).toHaveTextContent(
      '2023'
    );
    expect(within(card).queryByTestId('qcv-about')).toBeNull();
    expect(within(card).queryByTestId('qcv-activity')).toBeNull();
    expect(within(card).queryByText(/Pinned/)).toBeNull();
  });

  it('gives no counts when not every publish could be read', async () => {
    account(null);
    answers.set(`/names/address/${ALICE}`, [{ name: 'alice' }]);
    emptyPlaces();
    answers.set(
      '/arbitrary/resources/search?mode=ALL&service=VIDEO',
      Array.from({ length: 5000 }, (_, index) => ({
        name: 'alice',
        service: 'VIDEO',
        identifier: `qtube_vid_${index}`,
        size: 900,
        created: 5,
      }))
    );
    renderPost(LINK);
    expect(await screen.findByText('Videos on Q-Tube')).toBeInTheDocument();
    expect(screen.queryByText('Published')).toBeNull();
  });

  it('opens the link as written, and can be dismissed', async () => {
    account({});
    const onDismiss = vi.fn();
    renderPost(LINK, onDismiss);
    fireEvent.click(await screen.findByRole('button', { name: 'Open CV' }));
    expect(openQortalAppOrWebsite).toHaveBeenCalledWith(LINK);
    fireEvent.click(screen.getByRole('button', { name: /remove|dismiss/i }));
    expect(onDismiss).toHaveBeenCalledWith(LINK);
  });

  it('shows the pictures and links they added', async () => {
    account({
      pictures: [{ slot: 1, at: 5, text: 'On the hill' }],
      links: [{ title: 'My shop', url: 'qortal://APP/Q-Shop/alice/one' }],
    });
    renderPost(LINK);
    expect(
      await screen.findByRole('button', { name: 'On the hill' })
    ).toBeInTheDocument();
    const link = screen.getByRole('button', { name: /My shop/ });
    // A title can say anything: where it goes shows under it.
    expect(link).toHaveTextContent('APP/Q-Shop/alice/one');
    const request = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', request);
    fireEvent.click(link);
    expect(request).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Q-Shop/alice/one',
    });
    fireEvent.error(
      screen
        .getByRole('button', { name: 'On the hill' })
        .querySelector('img') as HTMLImageElement
    );
    expect(screen.queryByTestId('qcv-pictures')).toBeNull();
  });

  it('says so when nobody has the name', async () => {
    renderPost('qortal://APP/QCV/cv/nobody');
    expect(
      await screen.findByText(/No account has this name or address/)
    ).toBeInTheDocument();
  });

  it('lists pinned CVs, each opening that person’s', async () => {
    account({});
    renderPost('qortal://APP/QCV/pinned');
    fireEvent.click(await screen.findByRole('button', { name: 'alice' }));
    expect(openQortalAppOrWebsite).toHaveBeenCalledWith(LINK);
    expect(screen.getByText('1 pinned')).toBeInTheDocument();
  });
});
