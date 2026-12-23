import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore, useAtomValue } from 'jotai';
import { publishedPollChoicesAtom } from '../../state/global/polls';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice' } }),
}));

const vote = vi.fn();
const votes = [
  { userName: 'bob', optionId: 'opt_1', timestamp: 20 },
  { userName: 'carol', optionId: 'opt_1', timestamp: 10 },
  { userName: 'dave', optionId: 'opt_2', timestamp: 30 },
];
const pollVotesState = {
  votes,
  votersByOption: {
    opt_1: votes.filter((entry) => entry.optionId === 'opt_1'),
    opt_2: votes.filter((entry) => entry.optionId === 'opt_2'),
  },
  counts: { opt_1: 2, opt_2: 1 },
  total: 3,
  myOptionId: 'opt_1' as string | null,
  isLoading: false,
  isVoting: false,
  vote,
};
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => pollVotesState,
}));

import { createAnonVoteKey } from '../../utils/anonPoll';
import { PostPoll } from '../../components/PostPoll';

describe('PostPoll', () => {
  beforeEach(() => {
    pollVotesState.votes = votes;
    pollVotesState.votersByOption = {
      opt_1: votes.filter((entry) => entry.optionId === 'opt_1'),
      opt_2: votes.filter((entry) => entry.optionId === 'opt_2'),
    };
    pollVotesState.counts = { opt_1: 2, opt_2: 1 };
    pollVotesState.total = 3;
    pollVotesState.myOptionId = 'opt_1';
    pollVotesState.isLoading = false;
    pollVotesState.isVoting = false;
  });

  it('shows results after a vote and can change the choice', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            options: [
              { id: 'opt_1', text: 'Sunrise' },
              { id: 'opt_2', text: 'Sunset' },
            ],
          }}
          isAuthor
        />
      </ThemeProvider>
    );

    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveStyle({ width: '67%' });
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-fill', 'color');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveStyle({ width: '33%' });
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-fill', 'color');
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-wave', 'true');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-wave', 'true');
    expect(screen.getByText(/3 votes/)).toBeInTheDocument();
    expect(screen.getByLabelText('2 votes for Sunrise')).toBeInTheDocument();
    expect(screen.getByLabelText('1 vote for Sunset')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sunset, 33 percent' }));
    expect(vote).toHaveBeenCalledWith('opt_2');

    vote.mockClear();
    fireEvent.click(screen.getByLabelText('2 votes for Sunrise'));
    expect(vote).not.toHaveBeenCalled();
  });

  it('lets the votes go under a long choice when both do not fit', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            options: [
              { id: 'opt_1', text: 'Yes' },
              {
                id: 'opt_2',
                text: 'No. Two accounts run by one person count as one too many.',
              },
            ],
          }}
        />
      </ThemeProvider>
    );
    const long = screen.getByTestId('poll-choice-opt_2');
    expect(getComputedStyle(long.parentElement!).flexWrap).toBe('wrap');
  });

  it('colors every choice that has votes, including the larger share', () => {
    pollVotesState.counts = { opt_1: 1, opt_2: 5 };
    pollVotesState.total = 6;
    pollVotesState.myOptionId = 'opt_1';

    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            options: [
              { id: 'opt_1', text: '1,000$ a month for life.' },
              { id: 'opt_2', text: '100,000$ right now.' },
            ],
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByText('17%')).toBeInTheDocument();
    expect(screen.getByText('83%')).toBeInTheDocument();
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-fill', 'color');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-fill', 'color');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveStyle({ width: '83%' });
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-wave', 'true');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-wave', 'true');
  });

  it('shows a loading state while votes have not been fetched', () => {
    pollVotesState.isLoading = true;
    pollVotesState.myOptionId = null;
    pollVotesState.total = 0;
    pollVotesState.counts = {};
    pollVotesState.votes = [];

    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            options: [
              { id: 'opt_1', text: 'Sunrise' },
              { id: 'opt_2', text: 'Sunset' },
            ],
          }}
          isAuthor
        />
      </ThemeProvider>
    );

    expect(screen.getByText('Loading votes…')).toBeInTheDocument();
    expect(screen.getByTestId('post-poll')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('No votes yet')).not.toBeInTheDocument();
    expect(screen.queryByText('67%')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Vote for Sunrise' })
    ).toBeInTheDocument();
  });

  it('keeps the loading label visible when some votes have already arrived', () => {
    pollVotesState.isLoading = true;
    pollVotesState.total = 2;
    pollVotesState.counts = { opt_1: 2, opt_2: 0 };
    pollVotesState.myOptionId = null;

    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            options: [
              { id: 'opt_1', text: 'Sunrise' },
              { id: 'opt_2', text: 'Sunset' },
            ],
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByText(/Loading votes…/)).toBeInTheDocument();
    expect(screen.getByText(/2 so far/)).toBeInTheDocument();
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-fill', 'color');
    expect(screen.getByTestId('poll-fill-opt_1')).toHaveAttribute('data-wave', 'false');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-fill', 'empty');
    expect(screen.getByTestId('poll-fill-opt_2')).toHaveAttribute('data-wave', 'false');
    expect(screen.queryByText('No votes yet')).not.toBeInTheDocument();
  });

  it('shows anonymous votes, counts, and percentages without names', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <PostPoll
          postId="post-1"
          poll={{
            anonymous: true,
            voteKey: createAnonVoteKey(),
            options: [
              { id: 'opt_1', text: 'Sunrise' },
              { id: 'opt_2', text: 'Sunset' },
            ],
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByText('Anonymous poll · 3 votes · Tap another choice to change your vote')).toBeInTheDocument();
    expect(screen.getByLabelText('2 anonymous votes for Sunrise')).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.queryByText('bob')).not.toBeInTheDocument();
    expect(screen.queryByText('carol')).not.toBeInTheDocument();
    expect(screen.queryByText('dave')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('2 anonymous votes for Sunrise'));
    expect(vote).not.toHaveBeenCalled();
    expect(screen.getAllByText('Anonymous')).toHaveLength(2);
  });

  it('publishes each voter’s choice for replies, and keeps anonymous polls unnamed', () => {
    const store = createStore();
    function Choices() {
      const maps = useAtomValue(publishedPollChoicesAtom);
      return <span data-testid="bob-choice">{maps['post-9']?.bob || 'none'}</span>;
    }

    const view = render(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPoll
            postId="post-9"
            poll={{
              options: [
                { id: 'opt_1', text: 'Sunrise' },
                { id: 'opt_2', text: 'Sunset' },
              ],
            }}
          />
          <Choices />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByTestId('bob-choice')).toHaveTextContent('Sunrise');

    function AnonChoices() {
      const maps = useAtomValue(publishedPollChoicesAtom);
      return (
        <span data-testid="anon-choice">{maps['post-anon']?.bob || 'none'}</span>
      );
    }

    view.rerender(
      <Provider store={store}>
        <ThemeProvider theme={createTheme()}>
          <PostPoll
            postId="post-anon"
            poll={{
              anonymous: true,
              voteKey: createAnonVoteKey(),
              options: [
                { id: 'opt_1', text: 'Sunrise' },
                { id: 'opt_2', text: 'Sunset' },
              ],
            }}
          />
          <AnonChoices />
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByTestId('anon-choice')).toHaveTextContent('none');
  });

  it('counts its time left down each minute and shows the final results at the close', () => {
    vi.useFakeTimers();
    try {
      const endsAt = Date.now() + 2 * 60_000 + 30_000;
      render(
        <ThemeProvider theme={createTheme()}>
          <PostPoll
            postId="post-clock"
            poll={{
              options: [
                { id: 'opt_1', text: 'Sunrise' },
                { id: 'opt_2', text: 'Sunset' },
              ],
              endsAt,
            }}
          />
        </ThemeProvider>
      );
      expect(screen.getByText(/2 minutes left/)).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.getByText(/1 minute left/)).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(90_000 + 50);
      });
      expect(screen.getByText(/Final results/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
