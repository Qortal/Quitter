import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { POLL_VOTERS_LONG_PRESS_MS } from '../../utils/pollVotersPanel';

const useMediaQuery = vi.fn();

vi.mock('@mui/material', async () => {
  const actual = await vi.importActual<typeof import('@mui/material')>(
    '@mui/material'
  );
  return {
    ...actual,
    useMediaQuery: (query: unknown) => useMediaQuery(query),
  };
});

import { PollVoters } from '../../components/PollVoters';
import {
  resetPostNavigationSuppress,
  shouldIgnorePostNavigation,
} from '../../utils/textSelection';

const voters = [
  { userName: 'alice', optionId: 'opt_1', timestamp: Date.now() - 1000 },
  { userName: 'bob', optionId: 'opt_1', timestamp: Date.now() - 120_000 },
  { userName: 'carol', optionId: 'opt_1', timestamp: Date.now() - 3_600_000 },
  { userName: 'dave', optionId: 'opt_1', timestamp: Date.now() - 86_400_000 },
];

function renderVoters(canHover: boolean, onUserClick = vi.fn()) {
  useMediaQuery.mockReturnValue(canHover);
  return {
    onUserClick,
    user: userEvent.setup(),
    ...render(
      <ThemeProvider theme={createTheme()}>
        <PollVoters
          optionText="Sunrise"
          voters={voters}
          onUserClick={onUserClick}
        />
      </ThemeProvider>
    ),
  };
}

describe('PollVoters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows stacked avatars and voter details on hover', async () => {
    const { user } = renderVoters(true);
    const trigger = screen.getByTestId('poll-voters');

    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.queryByText('@alice')).not.toBeInTheDocument();

    await user.hover(trigger);

    expect(await screen.findByTestId('poll-voters-panel')).toBeInTheDocument();
    expect(screen.getByText('4 votes for Sunrise')).toBeInTheDocument();
    expect(screen.getByText('@alice')).toBeInTheDocument();
    expect(screen.getByText('@dave')).toBeInTheDocument();
    expect(screen.getByText('just now')).toBeInTheDocument();

    await user.unhover(trigger);
    await waitFor(() => {
      expect(screen.queryByTestId('poll-voters-panel')).not.toBeInTheDocument();
    });
  });

  it('opens a profile from the hover panel without treating it as a vote target', async () => {
    const { onUserClick } = renderVoters(true);
    const trigger = screen.getByTestId('poll-voters');
    fireEvent.mouseEnter(trigger);

    const panel = await screen.findByTestId('poll-voters-panel');
    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    expect(onUserClick).toHaveBeenCalledWith('alice');
    expect(panel).toBeTruthy();
  });

  it('opens who voted from the percent on a phone', async () => {
    useMediaQuery.mockReturnValue(false);
    render(
      <ThemeProvider theme={createTheme()}>
        <PollVoters optionText="Sunrise" percent={33} voters={voters} />
      </ThemeProvider>
    );
    await userEvent.click(screen.getByText('33%'));
    expect(await screen.findByTestId('poll-voters-panel')).toBeInTheDocument();
  });

  it('closes the phone panel and ignores the following post tap', () => {
    resetPostNavigationSuppress();
    renderVoters(false);
    fireEvent.click(screen.getByTestId('poll-voters'));
    fireEvent.pointerDown(screen.getByTestId('poll-voters-backdrop'));
    expect(screen.queryByTestId('poll-voters-panel')).not.toBeInTheDocument();
    expect(
      shouldIgnorePostNavigation({ detail: 1, clientX: 0, clientY: 0 })
    ).toBe(true);
    resetPostNavigationSuppress();
  });

  it('opens a mobile-adjusted panel on tap when hover is unavailable', async () => {
    const { user, onUserClick } = renderVoters(false);
    await user.click(screen.getByTestId('poll-voters'));

    expect(await screen.findByTestId('poll-voters-panel')).toBeInTheDocument();
    expect(screen.getByTestId('poll-voters-backdrop')).toBeInTheDocument();
    expect(screen.getByText('@bob')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /@bob/i }));
    expect(onUserClick).toHaveBeenCalledWith('bob');
  });

  it('opens the same details panel on long press', () => {
    vi.useFakeTimers();
    renderVoters(false);
    const trigger = screen.getByTestId('poll-voters');

    fireEvent.pointerDown(trigger, {
      pointerType: 'touch',
      clientX: 24,
      clientY: 24,
    });
    expect(screen.queryByTestId('poll-voters-panel')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(POLL_VOTERS_LONG_PRESS_MS);
    });

    expect(screen.getByTestId('poll-voters-panel')).toBeInTheDocument();
    expect(screen.getByText('4 votes for Sunrise')).toBeInTheDocument();
    expect(screen.getByText('@alice')).toBeInTheDocument();
    vi.useRealTimers();
  });
});
