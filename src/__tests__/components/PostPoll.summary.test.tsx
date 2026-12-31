import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice' } }),
}));

const votes = [
  { userName: 'bob', optionId: 'opt_1', timestamp: 20 },
  { userName: 'carol', optionId: 'opt_1', timestamp: 10 },
  { userName: 'erin', optionId: 'opt_1', timestamp: 15 },
  { userName: 'dave', optionId: 'opt_2', timestamp: 30 },
];
const pollVotesState = {
  votes,
  votersByOption: undefined as Record<string, typeof votes> | undefined,
  counts: { opt_1: 3, opt_2: 1 } as Record<string, number>,
  total: 4,
  myOptionId: null as string | null,
  isLoading: false,
  isVoting: false,
  vote: vi.fn(),
};
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => pollVotesState,
}));

import { PostPoll } from '../../components/PostPoll';

const ENDED = Date.now() - 60_000;
const poll = {
  endsAt: ENDED,
  options: [
    { id: 'opt_1', text: 'Sunrise' },
    { id: 'opt_2', text: 'Sunset' },
  ],
};

function renderPoll(props: Partial<Parameters<typeof PostPoll>[0]> = {}) {
  return render(
    <Provider store={createStore()}>
      <ThemeProvider theme={createTheme()}>
        <PostPoll postId="post-1" poll={poll} {...props} />
      </ThemeProvider>
    </Provider>
  );
}

describe('PostPoll results summary, once a timed poll has ended', () => {
  beforeEach(() => {
    pollVotesState.votes = votes;
    pollVotesState.counts = { opt_1: 3, opt_2: 1 };
    pollVotesState.total = 4;
    pollVotesState.isLoading = false;
  });

  it('leads with the winner and its stats', () => {
    renderPoll();

    const card = screen.getByTestId('poll-results-summary');
    expect(card).toHaveAttribute('data-outcome', 'winner');
    expect(screen.getByTestId('poll-results-winner')).toHaveTextContent(
      'Sunrise'
    );
    expect(card).toHaveTextContent('75%');
    expect(card).toHaveTextContent(/3 of 4 votes · “Sunset” next at 25%/);
    expect(card).toHaveTextContent('+50');
    expect(card).toHaveTextContent(/Chosen by bob, carol and 1 other/);
    expect(screen.getByAltText('bob avatar')).toBeInTheDocument();
  });

  it('says when the poll ended in a tie', () => {
    pollVotesState.counts = { opt_1: 2, opt_2: 2 };
    pollVotesState.votes = [
      { userName: 'bob', optionId: 'opt_1', timestamp: 1 },
      { userName: 'carol', optionId: 'opt_1', timestamp: 2 },
      { userName: 'dave', optionId: 'opt_2', timestamp: 3 },
      { userName: 'erin', optionId: 'opt_2', timestamp: 4 },
    ];
    renderPoll();

    const card = screen.getByTestId('poll-results-summary');
    expect(card).toHaveAttribute('data-outcome', 'tie');
    expect(card).toHaveTextContent("It's a tie");
    expect(card).toHaveTextContent('2 choices tied · 2 votes each');
  });

  it('notes a closed poll that got no votes', () => {
    pollVotesState.counts = {};
    pollVotesState.votes = [];
    pollVotesState.total = 0;
    renderPoll();

    expect(screen.getByTestId('poll-results-summary')).toHaveTextContent(
      'Poll closed with no votes'
    );
  });

  it('shows nothing until a timed poll has ended', () => {
    const { unmount } = renderPoll({
      poll: { ...poll, endsAt: Date.now() + 3_600_000 },
    });
    expect(screen.queryByTestId('poll-results-summary')).toBeNull();
    unmount();

    // A poll with no end never closes.
    renderPoll({ poll: { options: poll.options } });
    expect(screen.queryByTestId('poll-results-summary')).toBeNull();
  });
});
