import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkVoter,
  fetchJoinedGroups,
  fetchVoterAccount,
  minterWeight,
  resetPollEligibilityCache,
  tallyPollVotes,
  type VoterAccount,
} from '../../utils/pollEligibility';

const account = (address: string, level: number, weight: number) =>
  ({ address, level, weight }) as VoterAccount;

const votes = [
  { userName: 'ann', optionId: 'opt_1', timestamp: 3 },
  { userName: 'ben', optionId: 'opt_2', timestamp: 2 },
  { userName: 'cat', optionId: 'opt_2', timestamp: 1 },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

describe('minterWeight', () => {
  it('is blocks minted less the penalty, as Qortal Core weighs poll votes', () => {
    expect(
      minterWeight({ blocksMinted: 1200, blocksMintedPenalty: -200 })
    ).toBe(1000);
    expect(minterWeight({ blocksMinted: 5, blocksMintedPenalty: -50 })).toBe(0);
    expect(minterWeight({})).toBe(0);
  });
});

describe('checkVoter', () => {
  const rules = { groupId: 7, groupName: 'Devs', minLevel: 3 };

  it('lets anyone vote on a poll without rules', () => {
    expect(checkVoter(undefined, null, undefined)).toBe('eligible');
  });

  it('waits for the account and the member list', () => {
    expect(checkVoter(undefined, rules, new Set())).toBe('pending');
    expect(checkVoter(account('QA', 5, 0), rules, null)).toBe('pending');
  });

  it('needs the level and the group', () => {
    const members = new Set(['QA', 'QB']);
    expect(checkVoter(account('QA', 5, 0), rules, members)).toBe('eligible');
    expect(checkVoter(account('QB', 2, 0), rules, members)).toBe('ineligible');
    expect(checkVoter(account('QC', 9, 0), rules, members)).toBe('ineligible');
    expect(checkVoter(null, rules, members)).toBe('ineligible');
  });
});

describe('tallyPollVotes', () => {
  const accounts = {
    ann: account('QA', 4, 9000),
    ben: account('QB', 1, 500),
    cat: account('QC', 3, 500),
  };

  it('leaves out votes from accounts under the level', () => {
    const tally = tallyPollVotes(votes, {
      rules: { minLevel: 3 },
      weighting: 'votes',
      accounts,
    });
    expect(tally.counts).toEqual({ opt_1: 1, opt_2: 1 });
    expect(tally.shares).toEqual({ opt_1: 1, opt_2: 1 });
    expect(tally.totalShare).toBe(2);
    expect(tally.excluded).toBe(1);
    expect(tally.votes.map((vote) => vote.userName)).toEqual(['ann', 'cat']);
  });

  it('counts only group members', () => {
    const tally = tallyPollVotes(votes, {
      rules: { groupId: 7 },
      weighting: 'votes',
      accounts,
      members: new Set(['QB', 'QC']),
    });
    expect(tally.counts).toEqual({ opt_2: 2 });
    expect(tally.votersByOption.opt_2.map((vote) => vote.userName)).toEqual([
      'ben',
      'cat',
    ]);
    expect(tally.excluded).toBe(1);
  });

  it('shares the results out by blocks minted', () => {
    const tally = tallyPollVotes(votes, {
      rules: null,
      weighting: 'minting',
      accounts,
    });
    expect(tally.counts).toEqual({ opt_1: 1, opt_2: 2 });
    expect(tally.shares).toEqual({ opt_1: 9000, opt_2: 1000 });
    expect(tally.totalShare).toBe(10000);
  });

  it('holds back votes whose accounts are still being looked up', () => {
    const tally = tallyPollVotes(votes, {
      rules: null,
      weighting: 'minting',
      accounts: { ann: accounts.ann },
    });
    expect(tally.votes).toHaveLength(1);
    expect(tally.pending).toBe(2);
    expect(tally.excluded).toBe(0);
  });
});

describe('account lookups', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetPollEligibilityCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('finds the level and weight behind a name, once', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === '/names/Ann'
        ? json({ owner: 'QA' })
        : json({ level: 4, blocksMinted: 300, blocksMintedPenalty: -10 })
    );
    await expect(fetchVoterAccount('Ann')).resolves.toEqual({
      address: 'QA',
      level: 4,
      weight: 290,
    });
    await fetchVoterAccount('ann');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('has no account for a name nobody owns', async () => {
    fetchMock.mockResolvedValue(json({ error: 401 }, 404));
    await expect(fetchVoterAccount('ghost')).resolves.toBeNull();
  });

  it('tries a failed lookup again instead of keeping it', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchVoterAccount('Ann')).rejects.toThrow('offline');
    fetchMock.mockImplementation(async (url: string) =>
      url === '/names/Ann' ? json({ owner: 'QA' }) : json({ level: 1 })
    );
    await expect(fetchVoterAccount('Ann')).resolves.toMatchObject({
      level: 1,
    });
  });

  it('lists public and private groups, by name, with their owners', async () => {
    fetchMock.mockResolvedValue(
      json([
        { groupId: 3, groupName: 'zebra', isOpen: true, memberCount: 2 },
        { groupId: 4, groupName: 'Secret', isOpen: false, memberCount: 9 },
        {
          groupId: 5,
          groupName: 'Apple',
          isOpen: true,
          memberCount: 40,
          ownerPrimaryName: 'Owner',
        },
      ])
    );
    await expect(fetchJoinedGroups('QA')).resolves.toEqual([
      {
        groupId: 5,
        groupName: 'Apple',
        memberCount: 40,
        isOpen: true,
        ownerName: 'Owner',
      },
      {
        groupId: 4,
        groupName: 'Secret',
        memberCount: 9,
        isOpen: false,
        ownerName: '',
      },
      {
        groupId: 3,
        groupName: 'zebra',
        memberCount: 2,
        isOpen: true,
        ownerName: '',
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/groups/member/QA');
  });
});
