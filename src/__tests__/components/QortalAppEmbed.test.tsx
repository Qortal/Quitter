import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { EMBED_DISMISS_NOTE } from '../../components/EmbedDismissButton';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetQortalAppMetadataCache } from '../../utils/qortalAppMetadata';
import { resetHubAppRatingCache } from '../../utils/hubAppRating';

const qortalRequest = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'alice', address: 'Qalice', publicKey: 'pk-alice' },
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function renderEmbeds(
  source: string,
  onDismiss?: (url: string) => void,
  plainLinks?: string[]
) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds
        source={source}
        onDismiss={onDismiss}
        plainLinks={plainLinks}
      />
    </ThemeProvider>
  );
}

describe('QortalAppEmbeds', () => {
  let voterPublicKey = '';

  beforeEach(() => {
    voterPublicKey = '';
    resetQortalAppMetadataCache();
    resetHubAppRatingCache();
    vi.clearAllMocks();
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequest }
    ).qortalRequest = qortalRequest;
    qortalRequest.mockImplementation(async (request: { action: string }) => {
      if (request.action === 'SEARCH_QDN_RESOURCES') {
        return [
          {
            name: 'Q-Tube',
            service: 'APP',
            metadata: {
              title: 'Q-Tube',
              description: 'Watch videos on Qortal',
              categoryName: 'Entertainment',
            },
          },
        ];
      }
      if (request.action === 'CREATE_POLL' || request.action === 'VOTE_ON_POLL') {
        return { type: request.action };
      }
      return null;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.startsWith('/polls/votes/')) {
          return {
            ok: true,
            json: async () => ({
              totalVotes: 1,
              voteCounts: [
                { optionName: '1', voteCount: 0 },
                { optionName: '2', voteCount: 0 },
                { optionName: '3', voteCount: 0 },
                { optionName: '4', voteCount: 0 },
                { optionName: '5', voteCount: 0 },
                { optionName: 'initialValue-5', voteCount: 1 },
              ],
              votes: voterPublicKey
                ? [{ voterPublicKey }]
                : [],
            }),
          };
        }
        if (url.startsWith('/polls/')) {
          return {
            ok: true,
            json: async () => ({
              pollName: 'app-library-APP-rating-Q-Tube',
              pollOptions: [
                { optionName: '1' },
                { optionName: '2' },
                { optionName: '3' },
                { optionName: '4' },
                { optionName: '5' },
                { optionName: 'initialValue-5' },
              ],
            }),
          };
        }
        return { ok: false, json: async () => ({}) };
      })
    );
  });

  it('shows avatar details, description, and Hub rating', async () => {
    renderEmbeds('Check qortal://APP/Q-Tube');

    await waitFor(() => {
      expect(screen.getByText('Watch videos on Qortal')).toBeInTheDocument();
    });
    expect(screen.getByText('Q-App')).toBeInTheDocument();
    expect(screen.getByText(/Entertainment/)).toBeInTheDocument();
    expect(screen.getByText(/5.0/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Q-App' })).toBeInTheDocument();
  });

  it('publishes a Hub-compatible vote', async () => {
    renderEmbeds('Check qortal://APP/Q-Tube');
    await waitFor(() => {
      expect(screen.getByText('Watch videos on Qortal')).toBeInTheDocument();
    });

    const stars = screen.getByRole('radio', { name: '4 Stars' });
    fireEvent.click(stars);

    await waitFor(() => {
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'VOTE_ON_POLL',
        pollName: 'app-library-APP-rating-Q-Tube',
        optionIndex: 3,
      });
    });
    expect(screen.getByLabelText('You already rated this app')).toBeInTheDocument();
  });

  it('shows a green check beside the rating count when this account already voted', async () => {
    voterPublicKey = 'pk-alice';
    renderEmbeds('Check qortal://APP/Q-Tube');

    const mark = await screen.findByLabelText('You already rated this app');
    expect(mark.compareDocumentPosition(screen.getByText(/2 ratings/))).toBe(
      Node.DOCUMENT_POSITION_PRECEDING
    );
    expect(window.getComputedStyle(mark).color).toBe('rgb(46, 125, 50)');
    fireEvent.mouseOver(mark);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'You already rated this app'
    );
  });

  it('shows a channel card with the name avatar instead of the Q-Tube app card', () => {
    const onDismiss = vi.fn();
    renderEmbeds(
      'Watch qortal://APP/Q-Tube/channel/Dane%20Wigington/videos',
      onDismiss
    );

    const card = screen
      .getByTestId('qtube-channel-card')
      .closest('[data-qtube-channel-embed]');
    expect(card).toHaveTextContent('Dane Wigington');
    expect(
      screen.getByRole('button', { name: 'Open channel on Q-Tube' })
    ).toBeInTheDocument();
    expect(screen.getByAltText('Dane Wigington avatar')).toHaveAttribute(
      'src',
      expect.stringContaining('/arbitrary/THUMBNAIL/Dane%20Wigington/qortal_avatar')
    );
    expect(screen.queryByText('Q-App')).not.toBeInTheDocument();
    expect(screen.queryByText('Watch videos on Qortal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: EMBED_DISMISS_NOTE }));
    expect(onDismiss).toHaveBeenCalledWith(
      'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'
    );

    // The link opens exactly as it was posted.
    fireEvent.click(
      screen.getByRole('button', { name: 'Open channel on Q-Tube' })
    );
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos',
    });
  });

  it('gives films, series, playlists and people their own cards, each dismissable', async () => {
    const film =
      'qortal://APP/Q-Tube/title/DOCUMENT/Stonecrow/qtube_vid_the-gentlemen_j8rWjB_metadata';
    const series =
      'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_futureman?episode=0&title=Future%20Man';
    const playlist =
      'qortal://APP/Q-Tube/playlist/Stonecrow/qtube_playlist_future-man-season-3_61KCnO';
    const person = 'qortal://APP/Q-Tube/people/Matt%20Damon';
    const onDismiss = vi.fn();
    renderEmbeds(`${film}\n${series}\n${playlist}\n${person}`, onDismiss);

    expect(screen.getByTestId('qtube-film-card')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('qtube-tv-series-card')).toHaveTextContent(
        'Future Man'
      )
    );
    expect(screen.getByTestId('qtube-playlist-card')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('qtube-person-card')).toHaveTextContent(
        'Matt Damon'
      )
    );
    // Not the plain app card.
    expect(screen.queryByText('Watch videos on Qortal')).not.toBeInTheDocument();

    const dismiss = screen.getAllByRole('button', { name: EMBED_DISMISS_NOTE });
    expect(dismiss).toHaveLength(4);
    dismiss.forEach((button) => fireEvent.click(button));
    expect(onDismiss.mock.calls.map(([url]) => url)).toEqual([
      film,
      series,
      playlist,
      person,
    ]);
  });

  it('says website when the rated link is a website', async () => {
    voterPublicKey = 'pk-alice';
    renderEmbeds('Check qortal://WEBSITE/MySite');

    expect(
      await screen.findByLabelText('You already rated this website')
    ).toBeInTheDocument();
  });
});
