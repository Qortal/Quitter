import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';
import type { VoterAccount } from '../../utils/pollEligibility';

const showError = vi.hoisted(() => vi.fn());
vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError,
  useGlobal: () => ({ auth: { name: 'alice', address: 'QAlice' } }),
}));

const vote = vi.fn();
const votes = [
  { userName: 'bob', optionId: 'opt_1', timestamp: 30 },
  { userName: 'carol', optionId: 'opt_2', timestamp: 20 },
  { userName: 'dave', optionId: 'opt_2', timestamp: 10 },
];
const pollVotesState = {
  votes,
  votersByOption: {},
  counts: { opt_1: 1, opt_2: 2 },
  total: 3,
  myOptionId: null as string | null,
  isLoading: false,
  isVoting: false,
  vote,
};
vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => pollVotesState,
}));

const account = (address: string, level: number, weight: number) =>
  ({ address, level, weight }) as VoterAccount;
const checks = {
  accounts: {} as Record<string, VoterAccount | null>,
  members: null as Set<string> | null,
  me: undefined as VoterAccount | undefined,
  myCheck: 'anyone' as string,
};
vi.mock('../../hooks/usePollVoterChecks', () => ({
  usePollVoterChecks: () => checks,
}));
vi.mock('../../utils/groupMetadata', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/groupMetadata')>()),
  fetchGroupInfo: vi.fn(async () => null),
}));

import { PostPoll } from '../../components/PostPoll';

const options = [
  { id: 'opt_1', text: 'Sunrise' },
  { id: 'opt_2', text: 'Sunset' },
];

function renderPoll(poll: Parameters<typeof PostPoll>[0]['poll']) {
  return render(
    <Provider store={createStore()}>
      <ThemeProvider theme={createTheme()}>
        <PostPoll postId="post-1" poll={poll} />
      </ThemeProvider>
    </Provider>
  );
}

describe('PostPoll with voting rules', () => {
  beforeEach(() => {
    vote.mockClear();
    showError.mockClear();
    pollVotesState.myOptionId = null;
    checks.accounts = {
      bob: account('QBob', 5, 8000),
      carol: account('QCarol', 1, 1000),
      dave: account('QDave', 3, 1000),
    };
    checks.members = new Set(['QBob', 'QDave', 'QAlice']);
    checks.me = account('QAlice', 4, 50);
    checks.myCheck = 'eligible';
  });

  it('says who can vote and leaves out votes under the level', () => {
    renderPoll({ options, voterRules: { minLevel: 3 } });

    expect(screen.getByTestId('poll-voter-rules')).toHaveTextContent(
      'Only Level 3+ accounts can vote'
    );
    expect(
      screen.getByRole('button', { name: 'Sunrise, 50 percent' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sunset, 50 percent' })
    ).toBeInTheDocument();
    expect(screen.getByText(/2 votes · 1 not counted/)).toBeInTheDocument();
  });

  it('counts only the members of the group', () => {
    renderPoll({
      options,
      voterRules: { groupId: 4, groupName: 'Qortal Devs' },
    });
    expect(screen.getByTestId('poll-voter-rules')).toHaveTextContent(
      'Only members of Qortal Devs can vote'
    );
    expect(screen.getByText(/2 votes · 1 not counted/)).toBeInTheDocument();
  });

  it('shares the results out by minter weight', () => {
    renderPoll({ options, weighting: 'minting' });
    expect(screen.queryByTestId('poll-voter-rules')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Sunrise, 80 percent' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sunset, 20 percent' })
    ).toBeInTheDocument();
    expect(screen.getByText(/3 votes · By minter weight/)).toBeInTheDocument();
  });

  it('tells a reader under the level why they cannot vote', () => {
    checks.me = account('QAlice', 1, 0);
    checks.myCheck = 'ineligible';
    renderPoll({
      options,
      voterRules: { groupId: 4, groupName: 'Qortal Devs', minLevel: 3 },
    });

    expect(screen.getByTestId('poll-voter-rules')).toHaveTextContent(
      "You can't vote: you're Level 1."
    );
    fireEvent.click(screen.getByRole('button', { name: /^Sunrise, / }));
    expect(vote).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith("You can't vote: you're Level 1.");
  });

  it('does not mark a vote that is not counted', () => {
    pollVotesState.myOptionId = 'opt_2';
    checks.me = account('QAlice', 1, 0);
    checks.myCheck = 'ineligible';
    renderPoll({ options, voterRules: { minLevel: 3 } });
    expect(screen.queryByTestId('CheckRoundedIcon')).toBeNull();
  });

  it('names both reasons when the reader is under the level and outside the group', () => {
    checks.me = account('QAlice', 1, 0);
    checks.members = new Set(['QBob']);
    checks.myCheck = 'ineligible';
    renderPoll({
      options,
      voterRules: { groupId: 4, groupName: 'Qortal Devs', minLevel: 3 },
    });
    expect(screen.getByTestId('poll-voter-rules')).toHaveTextContent(
      "You can't vote: you're Level 1 and not in Qortal Devs."
    );
  });

  it('lets a reader who meets the rules vote', () => {
    renderPoll({ options, voterRules: { minLevel: 3 } });
    fireEvent.click(screen.getByRole('button', { name: /^Sunset, / }));
    expect(vote).toHaveBeenCalledWith('opt_2');
  });

  it('shows that voters are still being checked', () => {
    checks.accounts = { bob: account('QBob', 5, 8000) };
    renderPoll({ options, voterRules: { minLevel: 3 } });
    expect(screen.getByText(/Checking voters… · 1 so far/)).toBeInTheDocument();
  });
});
