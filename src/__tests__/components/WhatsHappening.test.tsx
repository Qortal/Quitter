import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const buildSearchPrefix = vi.fn();

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    identifierOperations: {
      buildSearchPrefix,
    },
  }),
}));

import { WhatsHappening } from '../../components/WhatsHappening';
import { resetHashtagTrendCache } from '../../utils/hashtagTrends';

function renderTrends(onTrendClick = vi.fn()) {
  return render(
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <WhatsHappening onTrendClick={onTrendClick} />
    </ThemeProvider>
  );
}

describe('WhatsHappening', () => {
  beforeEach(() => {
    resetHashtagTrendCache();
    buildSearchPrefix.mockReset();
    buildSearchPrefix.mockResolvedValue('post-prefix');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [
          { metadata: { description: '~#qortal~,~#torq~' } },
          { metadata: { description: '~#qortal~' } },
          { metadata: { description: '~#qortal~' } },
        ],
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders a scrollable list with mention counts', async () => {
    renderTrends();

    const list = await screen.findByTestId('whats-happening-list');
    expect(list).toHaveStyle({ overflowY: 'auto', maxHeight: '356px' });
    expect(list.parentElement).toHaveStyle({ maxHeight: '420px' });
    expect(await screen.findByText('#qortal')).toBeInTheDocument();
    expect(screen.getByText('3 mentions')).toBeInTheDocument();
    expect(screen.queryByText('3', { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText('#torq')).not.toBeInTheDocument();
    expect(screen.queryByText('1 mention')).not.toBeInTheDocument();
  });

  it('opens a hashtag when a row is clicked', async () => {
    const onTrendClick = vi.fn();
    renderTrends(onTrendClick);

    fireEvent.click(await screen.findByRole('button', { name: /#qortal/i }));
    expect(onTrendClick).toHaveBeenCalledWith('#qortal');
  });
});
