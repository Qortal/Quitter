import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice' } }),
}));

vi.mock('../../components/ImageViewer', () => ({
  ImageViewer: ({
    open,
    images,
    index,
  }: {
    open: boolean;
    images: string[];
    index: number;
  }) =>
    open ? (
      <div data-testid="picture-viewer">
        {index + 1} / {images.length}
      </div>
    ) : null,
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
  counts: { opt_1: 2, opt_2: 1 } as Record<string, number>,
  total: 3,
  myOptionId: null as string | null,
  isLoading: false,
  isVoting: false,
  vote,
};
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => pollVotesState,
}));

import { PostPoll } from '../../components/PostPoll';
import type { PostPoll as PostPollData } from '../../utils/polls';

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const DAY = 24 * 60 * 60_000;

function picturePoll(extra: Partial<PostPollData> = {}): PostPollData {
  return {
    options: [
      { id: 'opt_1', text: 'Cat', image: { src: PNG } },
      { id: 'opt_2', text: 'Dog', image: { src: PNG } },
      { id: 'opt_3', text: 'Neither' },
    ],
    ...extra,
  };
}

function renderPoll(poll: PostPollData, isAuthor = false) {
  return render(
    <Provider store={createStore()}>
      <ThemeProvider theme={createTheme()}>
        <PostPoll postId="post-1" poll={poll} isAuthor={isAuthor} />
      </ThemeProvider>
    </Provider>
  );
}

describe('PostPoll with pictures', () => {
  beforeEach(() => {
    vote.mockReset();
    pollVotesState.myOptionId = null;
    pollVotesState.isLoading = false;
  });

  it('shows picture choices large until the reader votes', () => {
    renderPoll(picturePoll());

    expect(screen.getByTestId('poll-image-choices')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByText('67%')).not.toBeInTheDocument();
    expect(screen.getByText('3 votes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Vote for Dog' }));
    expect(vote).toHaveBeenCalledWith('opt_2');
  });

  it('names photo-only choices by their place, before and after voting', () => {
    const photosOnly: PostPollData = {
      options: [
        { id: 'opt_1', text: '', image: { src: PNG } },
        { id: 'opt_2', text: '', image: { src: PNG } },
      ],
    };
    const { unmount } = renderPoll(photosOnly);
    fireEvent.click(screen.getByRole('radio', { name: 'Vote for Picture 2' }));
    expect(vote).toHaveBeenCalledWith('opt_2');
    expect(screen.getByText('Picture 1')).toBeInTheDocument();
    unmount();

    pollVotesState.myOptionId = 'opt_1';
    renderPoll(photosOnly);
    expect(
      screen.getByRole('button', { name: /^Picture 1, \d+ percent$/ })
    ).toBeInTheDocument();
  });

  it('lays the picture choices out in a grid, all in view, not a row to scroll', () => {
    renderPoll(picturePoll());

    const choices = screen.getByTestId('poll-image-choices');
    expect(getComputedStyle(choices).display).toBe('grid');
    // Three choices fit one row of three.
    expect(getComputedStyle(choices).gridTemplateColumns).toBe(
      'repeat(3, minmax(0, 1fr))'
    );
    expect(getComputedStyle(choices).overflowX).not.toBe('auto');
    expect(screen.queryByLabelText('Next choices')).not.toBeInTheDocument();
  });

  it('opens a picture full screen without voting', () => {
    renderPoll(picturePoll());

    fireEvent.click(
      screen.getByRole('button', { name: 'View the picture for Dog' })
    );

    expect(screen.getByTestId('picture-viewer')).toHaveTextContent('2 / 2');
    expect(vote).not.toHaveBeenCalled();
  });

  it('turns into result bars with small pictures once the reader has voted', () => {
    pollVotesState.myOptionId = 'opt_1';
    renderPoll(picturePoll());

    expect(screen.queryByTestId('poll-image-choices')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cat, 67 percent' })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /View the picture for/ })
    ).toHaveLength(2);
    expect(
      screen.getByText('3 votes · Tap another choice to change your vote')
    ).toBeInTheDocument();
  });

  it('shows the author the results straight away', () => {
    renderPoll(picturePoll(), true);
    expect(screen.queryByTestId('poll-image-choices')).not.toBeInTheDocument();
  });

  it('shows final results and stops voting once the poll has closed', () => {
    renderPoll(picturePoll({ endsAt: Date.now() - 1000 }));

    expect(screen.queryByTestId('poll-image-choices')).not.toBeInTheDocument();
    expect(screen.getByText('3 votes · Final results')).toBeInTheDocument();
    const winner = screen.getByRole('button', { name: 'Cat, 67 percent' });
    expect(winner).toBeDisabled();
    fireEvent.click(winner);
    expect(vote).not.toHaveBeenCalled();
  });
});

describe('PostPoll end time', () => {
  beforeEach(() => {
    pollVotesState.myOptionId = 'opt_1';
  });

  it('says how long a text poll stays open', () => {
    renderPoll({
      options: [
        { id: 'opt_1', text: 'Sunrise' },
        { id: 'opt_2', text: 'Sunset' },
      ],
      endsAt: Date.now() + 2 * DAY + 60_000,
    });

    expect(
      screen.getByText(
        '3 votes · 2 days left · Tap another choice to change your vote'
      )
    ).toBeInTheDocument();
  });
});
