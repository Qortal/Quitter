import { describe, expect, it } from 'vitest';
import { createAnonVoteKey } from '../../utils/anonPoll';
import {
  createEmptyPollDraft,
  draftFromPoll,
  isAnonymousPoll,
  isPollClosed,
  isValidPoll,
  nextPollOptionId,
  labelPollOptions,
  pollChoiceTextBasis,
  normalizePoll,
  pollDraftProblem,
  pollOptionLabel,
  pollEndsAt,
  pollHasImages,
  pollImageChars,
  pollOptionImageUrl,
  pollTimeLeftLabel,
  pollVoterRules,
  pollVoterRulesSentence,
  pollVoterRulesSummary,
  pollWeighting,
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
    expect(nextPollOptionId([{ id: 'opt_1' }, { id: 'opt_3' }])).toBe('opt_4');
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

describe('poll pictures and end time', () => {
  const PNG =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  it('keeps a picture on each choice that has one, and the end time', () => {
    const poll = normalizePoll(
      [
        { id: 'opt_1', text: 'Cat', image: { src: PNG } },
        { id: 'opt_2', text: 'Dog' },
      ],
      { endsAt: 1_900_000_000_000 }
    );
    expect(poll).toEqual({
      options: [
        { id: 'opt_1', text: 'Cat', image: { src: PNG } },
        { id: 'opt_2', text: 'Dog' },
      ],
      endsAt: 1_900_000_000_000,
    });
    expect(isValidPoll(poll)).toBe(true);
    expect(pollHasImages(poll)).toBe(true);
    expect(pollOptionImageUrl(poll!.options[0])).toBe(
      `data:image/png;base64,${PNG}`
    );
    expect(pollImageChars(poll)).toBe(PNG.length);
  });

  it('drops an empty picture and a broken end time', () => {
    expect(
      normalizePoll(
        [
          { id: 'opt_1', text: 'Cat', image: { src: '  ' } },
          { id: 'opt_2', text: 'Dog' },
        ],
        { endsAt: Number.NaN }
      )
    ).toEqual({
      options: [
        { id: 'opt_1', text: 'Cat' },
        { id: 'opt_2', text: 'Dog' },
      ],
    });
    expect(pollEndsAt({ endsAt: 'soon' })).toBeNull();
  });

  it('keeps an anon poll sealed when it also has an end time', () => {
    const voteKey = createAnonVoteKey();
    const options = [
      { id: 'opt_1', text: 'Yes' },
      { id: 'opt_2', text: 'No' },
    ];
    expect(
      normalizePoll(options, { anonymous: true, voteKey, endsAt: 5_000 })
    ).toEqual({ options, anonymous: true, voteKey, endsAt: 5_000 });
  });

  it('brings the pictures back when a published poll is edited', () => {
    expect(
      draftFromPoll({
        options: [
          { id: 'opt_1', text: 'Cat', image: { src: PNG } },
          { id: 'opt_2', text: 'Dog' },
        ],
      })
    ).toEqual([
      { id: 'opt_1', text: 'Cat', image: { src: PNG } },
      { id: 'opt_2', text: 'Dog' },
    ]);
  });

  it('says how long voting stays open, then that the results are final', () => {
    const now = 1_000_000_000_000;
    const minute = 60_000;
    expect(pollTimeLeftLabel(now + 2 * 24 * 60 * minute + 5, now)).toBe(
      '2 days left'
    );
    expect(pollTimeLeftLabel(now + 24 * 60 * minute, now)).toBe('1 day left');
    expect(pollTimeLeftLabel(now + 5 * 60 * minute + 30, now)).toBe(
      '5 hours left'
    );
    expect(pollTimeLeftLabel(now + 1 * minute, now)).toBe('1 minute left');
    expect(pollTimeLeftLabel(now + 30_000, now)).toBe(
      'Less than a minute left'
    );
    expect(pollTimeLeftLabel(now, now)).toBe('Final results');
    expect(isPollClosed({ endsAt: now }, now)).toBe(true);
    expect(isPollClosed({ endsAt: now + 1 }, now)).toBe(false);
    expect(isPollClosed({}, now)).toBe(false);
  });
});

describe('who can vote and minter weight', () => {
  const options = [
    { id: 'opt_1', text: 'Yes' },
    { id: 'opt_2', text: 'No' },
  ];

  it('keeps the voter rules and weighting it is given', () => {
    expect(
      normalizePoll(options, {
        voterRules: { groupId: 12, groupName: 'Qortal Devs', minLevel: 3 },
        weighting: 'minting',
      })
    ).toEqual({
      options,
      voterRules: { groupId: 12, groupName: 'Qortal Devs', minLevel: 3 },
      weighting: 'minting',
    });
  });

  it('leaves out the defaults and anything broken', () => {
    expect(
      normalizePoll(options, {
        voterRules: { groupId: -1, minLevel: 11 },
        weighting: 'votes',
      })
    ).toEqual({ options });
    expect(pollVoterRules({ voterRules: { minLevel: 0 } })).toBeNull();
    expect(pollVoterRules({ voterRules: { minLevel: 2.5 } })).toBeNull();
    expect(pollWeighting({ weighting: 'stake' })).toBe('votes');
  });

  it('says who may vote', () => {
    expect(pollVoterRulesSummary(null)).toBe('Everyone');
    expect(pollVoterRulesSummary({ minLevel: 3 })).toBe('Level 3+');
    expect(
      pollVoterRulesSummary({ groupId: 4, groupName: 'Devs', minLevel: 3 })
    ).toBe('Level 3+ in Devs');
    expect(pollVoterRulesSentence({ minLevel: 3 })).toBe(
      'Only Level 3+ accounts can vote'
    );
    expect(pollVoterRulesSentence({ groupId: 4, groupName: 'Devs' })).toBe(
      'Only members of Devs can vote'
    );
    expect(
      pollVoterRulesSentence({ groupId: 4, groupName: 'Devs', minLevel: 5 })
    ).toBe('Only Level 5+ members of Devs can vote');
  });

  it('keeps the rules on an anon poll', () => {
    const voteKey = createAnonVoteKey();
    expect(
      normalizePoll(options, {
        anonymous: true,
        voteKey,
        voterRules: { minLevel: 1 },
      })
    ).toMatchObject({ anonymous: true, voterRules: { minLevel: 1 } });
  });
});

describe('pollDraftProblem', () => {
  const draft = (...texts: string[]) =>
    texts.map((text, index) => ({ id: `opt_${index + 1}`, text }));

  it('says nothing about a poll that can go out', () => {
    expect(pollDraftProblem(draft('Yes', 'No'))).toBe('');
    expect(
      pollDraftProblem(draft('Yes', 'No'), {
        anonymous: true,
        voteKey: createAnonVoteKey(),
      })
    ).toBe('');
  });

  it('names what keeps a poll from going out', () => {
    expect(pollDraftProblem(draft('Yes', ' '))).toBe(
      'Give the poll at least 2 choices (words, a photo, or both), or take the poll off.'
    );
    expect(pollDraftProblem(draft('Yes', 'yes '))).toBe(
      'Two poll choices are the same. Change one or take it off.'
    );
    expect(
      pollDraftProblem(draft('Yes', 'No'), { anonymous: true, voteKey: null })
    ).toBe('The Anon Poll key is missing. Turn Anon Poll off and on again.');
  });
});

describe('photo-only poll choices', () => {
  const photo = (src: string) => ({ src });

  it('keeps a choice that is a photo with no words', () => {
    const poll = normalizePoll([
      { id: 'opt_1', text: '', image: photo('AAA') },
      { id: 'opt_2', text: ' ', image: photo('BBB') },
      { id: 'opt_3', text: '' },
    ]);
    expect(poll).toEqual({
      options: [
        { id: 'opt_1', text: '', image: photo('AAA') },
        { id: 'opt_2', text: '', image: photo('BBB') },
      ],
    });
    expect(isValidPoll(poll)).toBe(true);
    expect(pollDraftProblem(poll!.options)).toBe('');
    expect(draftFromPoll(poll!)).toEqual(poll!.options);
  });

  it('treats the same photo with no words as the same choice', () => {
    const options = [
      { id: 'opt_1', text: '', image: photo('AAA') },
      { id: 'opt_2', text: '', image: photo('AAA') },
    ];
    expect(normalizePoll(options)).toBeNull();
    expect(pollDraftProblem(options)).toBe(
      'Two poll choices are the same. Change one or take it off.'
    );
  });

  it('still turns down a choice with neither words nor a photo', () => {
    expect(
      isValidPoll({
        options: [
          { id: 'opt_1', text: '', image: photo('AAA') },
          { id: 'opt_2', text: '' },
        ],
      })
    ).toBe(false);
  });

  it('labels photo-only choices for readers without changing the poll', () => {
    const poll = {
      options: [
        { id: 'opt_1', text: 'Red' },
        { id: 'opt_2', text: '', image: photo('BBB') },
      ],
    };
    expect(labelPollOptions(poll).options.map((option) => option.text)).toEqual(
      ['Red', 'Picture 2']
    );
    expect(poll.options[1].text).toBe('');
    expect(pollOptionLabel(poll.options[1], poll.options)).toBe('Picture 2');
    const worded = {
      options: [
        { id: 'opt_1', text: 'A' },
        { id: 'opt_2', text: 'B' },
      ],
    };
    expect(labelPollOptions(worded)).toBe(worded);
  });
});

describe('pollChoiceTextBasis', () => {
  it('asks for a short choice’s own length, and at most a set width for a long one', () => {
    expect(pollChoiceTextBasis('Yes', false)).toBe('min(140px, calc(3ch))');
    expect(pollChoiceTextBasis('Yes', true)).toBe(
      'min(140px, calc(3ch + 24px))'
    );
    expect(pollChoiceTextBasis('x'.repeat(80), false)).toBe(
      'min(140px, calc(80ch))'
    );
  });
});
