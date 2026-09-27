import { describe, expect, it } from 'vitest';
import {
  createAnonVoteKey,
  decryptAnonVote,
  encryptAnonVote,
} from '../../utils/anonPoll';

describe('anon poll encryption', () => {
  it('seals a choice so only the poll key can read it', async () => {
    const voteKey = createAnonVoteKey();
    const box = await encryptAnonVote('opt_2', voteKey);
    expect(box).not.toContain('opt_2');
    await expect(decryptAnonVote(box, voteKey)).resolves.toBe('opt_2');
    await expect(decryptAnonVote(box, createAnonVoteKey())).resolves.toBeNull();
  });
});