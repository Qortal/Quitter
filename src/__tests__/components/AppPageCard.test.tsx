import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetHubAppRatingCache } from '../../utils/hubAppRating';
import { resetQAppDataCache } from '../../utils/qappData';
import { resetQortalAppMetadataCache } from '../../utils/qortalAppMetadata';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const LINK = 'qortal://use-app-page/APP/Alice%20App';
const request = vi.fn();
let answers: Array<[string, unknown]> = [];

function renderPost(text: string, onDismiss?: (url: string) => void) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={text} onDismiss={onDismiss} />
    </ThemeProvider>
  );
}

const search = (service: string, identifier: string) =>
  `/arbitrary/resources/search?excludeblocked=true&service=${service}&name=Alice+App&exactmatchnames=true&identifier=${identifier}`;

beforeEach(() => {
  resetQAppDataCache();
  resetHubAppRatingCache();
  resetQortalAppMetadataCache();
  answers = [
    [
      search('JSON', 'qhub_app_page_v1_APP'),
      [{ name: 'Alice App', identifier: 'qhub_app_page_v1_APP' }],
    ],
    [
      search('IMAGE', 'qhub_app_shots_v1_APP'),
      [
        {
          name: 'Alice App',
          identifier: 'qhub_app_shots_v1_APP',
          updated: 7,
        },
      ],
    ],
    [
      '/arbitrary/JSON/Alice%20App/qhub_app_page_v1_APP',
      {
        v: 1,
        about: 'Everything about gardens.',
        whatsNew: '## 1.4\n- Seeds',
        version: '1.4',
        links: { source: 'https://example.org/code' },
      },
    ],
    [
      '/arbitrary/IMAGE/Alice%20App/qhub_app_shots_v1_APP?filepath=shots.json',
      {
        v: 1,
        shots: [
          { file: '1.webp', caption: 'The garden', width: 1600, height: 1000 },
          { file: '2.webp', caption: '', width: 1600, height: 1000 },
        ],
      },
    ],
  ];
  request.mockReset();
  request.mockImplementation(async ({ action }: { action: string }) => {
    if (action === 'SEARCH_QDN_RESOURCES') {
      return [
        {
          name: 'Alice App',
          metadata: { title: 'Gardens', description: 'Grow things.' },
        },
      ];
    }
    return true;
  });
  vi.stubGlobal('qortalRequest', request);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const answer = answers.find(([path]) => url.startsWith(path));
      return {
        ok: Boolean(answer),
        status: answer ? 200 : 404,
        text: async () => JSON.stringify(answer?.[1] ?? { error: 401 }),
        json: async () => answer?.[1] ?? null,
      };
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('app page cards', () => {
  it('shows the screenshots, words, news and links of the page', async () => {
    renderPost(LINK);
    expect(
      await screen.findByRole('heading', { name: 'Gardens' })
    ).toBeInTheDocument();
    const first = await screen.findByRole('button', { name: 'The garden' });
    expect(first.querySelector('img')).toHaveAttribute(
      'src',
      '/arbitrary/IMAGE/Alice%20App/qhub_app_shots_v1_APP?filepath=1.webp&v=7'
    );
    expect(
      screen.getByRole('button', { name: 'Screenshot 2 of 2' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('embed-description')).toHaveTextContent(
      'Grow things. Everything about gardens.'
    );
    const news = screen.getByRole('button', { name: 'What’s new in 1.4' });
    expect(screen.queryByText(/Seeds/)).toBeNull();
    fireEvent.click(news);
    expect(screen.getByText(/• Seeds/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Source code/ })
    ).toBeInTheDocument();
  });

  it('slides with a mouse without opening a screenshot', async () => {
    renderPost(LINK);
    const shot = await screen.findByRole('button', { name: 'The garden' });
    const row = shot.parentElement as HTMLElement;
    row.scrollLeft = 100;
    fireEvent.pointerDown(shot, {
      pointerType: 'mouse',
      button: 0,
      clientX: 200,
    });
    fireEvent.pointerMove(shot, {
      pointerType: 'mouse',
      buttons: 1,
      clientX: 140,
    });
    expect(row.scrollLeft).toBe(160);
    fireEvent.pointerUp(shot, { pointerType: 'mouse' });
    fireEvent.click(shot);
    expect(screen.queryByRole('dialog')).toBeNull();
    // A plain press still opens it.
    fireEvent.pointerDown(shot, {
      pointerType: 'mouse',
      button: 0,
      clientX: 200,
    });
    fireEvent.pointerUp(shot, { pointerType: 'mouse' });
    fireEvent.click(shot);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('leaves out a screenshot that can’t load, and the row with the last', async () => {
    renderPost(LINK);
    const shot = await screen.findByRole('button', { name: 'The garden' });
    fireEvent.error(shot.querySelector('img') as HTMLImageElement);
    expect(
      screen.getByRole('button', { name: 'Screenshot 1 of 1' })
    ).toBeInTheDocument();
    fireEvent.error(
      screen
        .getByRole('button', { name: 'Screenshot 1 of 1' })
        .querySelector('img') as HTMLImageElement
    );
    expect(screen.queryByTestId('screenshot-slider')).toBeNull();
  });

  it('opens the app, and its page or the app where pages can’t open', async () => {
    renderPost(LINK);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Q-App' }));
    expect(request).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Alice%20App',
    });
    request.mockClear();
    request.mockRejectedValueOnce(new Error('Invalid link'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'See its page' }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(request.mock.calls.map(([call]) => call.qortalLink)).toEqual([
      LINK,
      'qortal://APP/Alice%20App',
    ]);
  });

  it('stays a plain card for an app without a page', async () => {
    answers = [];
    const onDismiss = vi.fn();
    renderPost(LINK, onDismiss);
    expect(await screen.findByText('Grow things.')).toBeInTheDocument();
    expect(screen.queryByTestId('screenshot-slider')).toBeNull();
    expect(screen.queryByRole('button', { name: /What’s new/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /remove|dismiss/i }));
    expect(onDismiss).toHaveBeenCalledWith(LINK);
  });

  it('shows a widget’s page as the widget', async () => {
    const link = `${LINK}?identifier=go-widget-seeds`;
    const onDismiss = vi.fn();
    renderPost(link, onDismiss);
    expect(
      await screen.findByRole('button', { name: /Add to Home/ })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('app-page-card')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /remove|dismiss/i }));
    expect(onDismiss).toHaveBeenCalledWith(link);
  });
});
