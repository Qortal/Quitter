import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const vote = vi.fn();
const votes = [
  { userName: 'bob', optionId: 'opt_1', timestamp: 20 },
  { userName: 'carol', optionId: 'opt_1', timestamp: 10 },
  { userName: 'dave', optionId: 'opt_2', timestamp: 30 },
];
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    votes,
    votersByOption: {
      opt_1: votes.filter((entry) => entry.optionId === 'opt_1'),
      opt_2: votes.filter((entry) => entry.optionId === 'opt_2'),
    },
    counts: { opt_1: 2, opt_2: 1 },
    total: 3,
    myOptionId: 'opt_1',
    isLoading: false,
    isVoting: false,
    vote,
  }),
}));

import { PostPoll } from '../../components/PostPoll';

describe('PostPoll', () => {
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
    expect(screen.getByText(/3 votes/)).toBeInTheDocument();
    expect(screen.getByLabelText('2 votes for Sunrise')).toBeInTheDocument();
    expect(screen.getByLabelText('1 vote for Sunset')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sunset, 33 percent' }));
    expect(vote).toHaveBeenCalledWith('opt_2');

    vote.mockClear();
    fireEvent.click(screen.getByLabelText('2 votes for Sunrise'));
    expect(vote).not.toHaveBeenCalled();
  });
});
