import { describe, expect, it } from 'vitest';
import { createAnonVoteKey } from '../../utils/anonPoll';
import {
  createEmptyPollDraft,
  isAnonymousPoll,
  isValidPoll,
  nextPollOptionId,
  normalizePoll,
  readVoteOptionId,
} from '../../utils/polls';

describe('normalizePoll', () => {
  it('requires two unique filled choices', () => {
    expect(normalizePoll(createEmptyPollDraft())).toBeNull();
    expect(
      normalizePoll([
        { id: 'opt_1', text: 'Apples' },
        { id: 'opt_2', text: '  ' },
      ])
    ).toBeNull();
    expect(
      normalizePoll([
        { id: 'opt_1', text: 'Apples' },
        { id: 'opt_2', text: 'apples' },
      ])
    ).toBeNull();
  });

  it('keeps extra choices and trims them', () => {
    expect(
      normalizePoll([
        { id: 'opt_1', text: '  Red  ' },
        { id: 'opt_2', text: 'Blue' },
        { id: 'opt_3', text: 'Green' },
      ])
    ).toEqual({
      options: [
        { id: 'opt_1', text: 'Red' },
        { id: 'opt_2', text: 'Blue' },
        { id: 'opt_3', text: 'Green' },
      ],
    });
  });

  it('keeps an anon poll sealed with its vote key', () => {
    const voteKey = createAnonVoteKey();
    const options = [
      { id: 'opt_1', text: 'Yes' },
      { id: 'opt_2', text: 'No' },
    ];
    expect(normalizePoll(options, { anonymous: true })).toBeNull();
    expect(normalizePoll(options, { anonymous: true, voteKey })).toEqual({
      options,
      anonymous: true,
      voteKey,
    });
  });
});

describe('nextPollOptionId', () => {
  it('skips ids that are already in use after a removal', () => {
    expect(
      nextPollOptionId([
        { id: 'opt_1' },
        { id: 'opt_3' },
      ])
    ).toBe('opt_4');
  });
});

describe('isValidPoll', () => {
  it('accepts a published poll shape', () => {
    expect(
      isValidPoll({
        options: [
          { id: 'opt_1', text: 'Yes' },
          { id: 'opt_2', text: 'No' },
        ],
      })
    ).toBe(true);
    expect(isValidPoll({ options: [{ id: 'opt_1', text: 'Yes' }] })).toBe(
      false
    );
    const voteKey = createAnonVoteKey();
    const anon = {
      options: [
        { id: 'opt_1', text: 'Yes' },
        { id: 'opt_2', text: 'No' },
      ],
      anonymous: true,
      voteKey,
    };
    expect(isValidPoll(anon)).toBe(true);
    expect(isAnonymousPoll(anon)).toBe(true);
    expect(
      isValidPoll({
        options: anon.options,
        anonymous: true,
      })
    ).toBe(false);
  });
});

describe('readVoteOptionId', () => {
  it('reads the option from document data or metadata title', () => {
    expect(readVoteOptionId({ data: { optionId: 'opt_2' } })).toBe('opt_2');
    expect(readVoteOptionId({ metadata: { title: 'opt_1' } })).toBe('opt_1');
    expect(readVoteOptionId({ qortalMetadata: { title: 'opt_3' } })).toBe(
      'opt_3'
    );
    expect(
      readVoteOptionId({
        data: btoa(JSON.stringify({ optionId: 'opt_4' })),
      })
    ).toBe('opt_4');
    expect(readVoteOptionId({ data: 'not-a-vote' })).toBeNull();
    expect(
      readVoteOptionId({
        metadata: JSON.stringify({ title: 'opt_2', description: 'opt_2' }),
      })
    ).toBe('opt_2');
  });
});
