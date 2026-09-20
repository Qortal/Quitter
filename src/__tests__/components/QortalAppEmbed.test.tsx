import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { resetQortalAppMetadataCache } from '../../utils/qortalAppMetadata';
import { resetHubAppRatingCache } from '../../utils/hubAppRating';

const qortalRequest = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function renderEmbeds(source: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={source} />
    </ThemeProvider>
  );
}

describe('QortalAppEmbeds', () => {
  beforeEach(() => {
    resetQortalAppMetadataCache();
    resetHubAppRatingCache();
    vi.clearAllMocks();
    (
      global as unknown as { qortalRequest: typeof qortalRequest }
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
  });
});
