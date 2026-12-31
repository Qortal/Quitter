import { describe, expect, it } from 'vitest';
import { createAnonVoteKey } from '../../utils/anonPoll';
import { pollChoiceFor, pollChoiceMap } from '../../utils/pollChoice';

const poll = {
  options: [
    { id: 'opt_1', text: 'Sunrise' },
    { id: 'opt_2', text: 'Sunset' },
  ],
};

describe('pollChoiceMap', () => {
  it('maps a voter to the answer they chose', () => {
    const choices = pollChoiceMap(poll, [
      { userName: 'Alice', optionId: 'opt_2' },
      { userName: 'bob', optionId: 'opt_1' },
    ]);
    expect(pollChoiceFor(choices, 'alice')).toBe('Sunset');
    expect(pollChoiceFor(choices, 'Bob')).toBe('Sunrise');
    expect(pollChoiceFor(choices, 'carol')).toBeNull();
  });

  it('leaves anonymous polls unnamed', () => {
    expect(
      pollChoiceMap(
        { ...poll, anonymous: true, voteKey: createAnonVoteKey() },
        [{ userName: 'alice', optionId: 'opt_1' }]
      )
    ).toEqual({});
  });
});
