import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KEY_NOT_YOURS,
  NO_KEY,
  encryptForGroup,
  groupEncryptionError,
} from '../../utils/groupEncryption';
import { FriendlyError } from '../../utils/friendlyError';
import {
  groupKeyProblem,
  resetGroupKeyChecks,
} from '../../hooks/useGroupKeyCheck';

function hubAnswers(answer: () => unknown) {
  const request = vi.fn(async () => answer());
  vi.stubGlobal('qortalRequest', request);
  return request;
}

describe('group encryption', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetGroupKeyChecks();
  });

  it('asks Hub to encrypt for the group and returns its cipher text', async () => {
    const request = hubAnswers(() => 'cipher');
    await expect(encryptForGroup(7, 'e30=')).resolves.toBe('cipher');
    expect(request).toHaveBeenCalledWith({
      action: 'ENCRYPT_QORTAL_GROUP_DATA',
      groupId: 7,
      base64: 'e30=',
    });
  });

  // q-apps.js rejects with Hub's text as it is: a string, or { error, message }.
  it.each([
    ['a string', 'No group key found'],
    [
      'an object',
      { error: 'No group key found', message: 'No group key found' },
    ],
  ])(
    'says the group has no key when Hub answers with %s',
    async (_, reason) => {
      hubAnswers(() => {
        throw reason;
      });
      await expect(encryptForGroup(7, 'e30=')).rejects.toEqual(
        new FriendlyError(NO_KEY)
      );
    }
  );

  it('explains a key made before you joined', async () => {
    hubAnswers(() => {
      throw { error: 'Unable to decrypt', message: 'Unable to decrypt' };
    });
    await expect(encryptForGroup(7, 'e30=')).rejects.toEqual(
      new FriendlyError(KEY_NOT_YOURS)
    );
  });

  it("shows any other reason in Hub's words", () => {
    const error = groupEncryptionError('Group not found.');
    expect(error).toBeInstanceOf(FriendlyError);
    expect((error as Error).message).toBe(
      "Couldn't encrypt this for the group (Group not found). Try again."
    );
  });

  it('leaves a decline alone, so no failure is shown', () => {
    expect(groupEncryptionError('User declined request')).toBe(
      'User declined request'
    );
  });

  it('turns an empty answer into a failure', async () => {
    hubAnswers(() => '');
    await expect(encryptForGroup(7, 'e30=')).rejects.toBeInstanceOf(
      FriendlyError
    );
  });

  it('reports only reasons that stop a post, and trusts a pass for a while', async () => {
    const request = hubAnswers(() => {
      throw 'Unable to decrypt';
    });
    await expect(groupKeyProblem(7)).resolves.toBe(KEY_NOT_YOURS);

    request.mockImplementation(async () => {
      throw 'Network hiccup';
    });
    await expect(groupKeyProblem(7)).resolves.toBeNull();

    request.mockImplementation(async () => 'cipher');
    await expect(groupKeyProblem(7)).resolves.toBeNull();
    await groupKeyProblem(7);
    expect(request).toHaveBeenCalledTimes(3);
  });
});
