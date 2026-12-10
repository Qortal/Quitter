import { recordError } from './errorLog';
import { FriendlyError } from './friendlyError';
import { hubErrorText, isHubDecline } from './hubDecline';

export const NO_KEY =
  "This group has no encryption key yet. A group admin can make one in Hub's group chat, then try again.";
/**
 * Hub opens the group's key before it encrypts. It can't when the key was
 * made before you joined and nobody has renewed it since.
 */
export const KEY_NOT_YOURS =
  "Hub couldn't open this group's encryption key for you. If you joined after the key was made, a group admin needs to renew it in Hub's group chat before you can post here.";

/**
 * Hub answers a failed ENCRYPT_QORTAL_GROUP_DATA with plain text in the
 * reader's language, not an Error. Reading only `error.message` turned every
 * reason, a missing group key too, into a bare "Couldn't publish". The
 * reason is shown, so the reader can act on it or report it.
 */
export function groupEncryptionError(error: unknown): unknown {
  if (error instanceof FriendlyError || isHubDecline(error)) return error;
  const reason = hubErrorText(error).trim().replace(/\.+$/, '');
  if (/no group key/i.test(reason)) return new FriendlyError(NO_KEY);
  if (/decrypt/i.test(reason)) return new FriendlyError(KEY_NOT_YOURS);
  recordError(error, 'Group encryption');
  return new FriendlyError(
    reason
      ? `Couldn't encrypt this for the group (${reason}). Try again.`
      : "Couldn't encrypt this for the group. Try again."
  );
}

/** Encrypts base64 for the group's members, with Hub's reason if it can't. */
export async function encryptForGroup(
  groupId: number,
  base64: string
): Promise<string> {
  let encrypted: unknown;
  try {
    encrypted = await qortalRequest({
      action: 'ENCRYPT_QORTAL_GROUP_DATA',
      groupId,
      base64,
    });
  } catch (error) {
    throw groupEncryptionError(error);
  }
  if (typeof encrypted !== 'string' || !encrypted.trim()) {
    throw new FriendlyError("Couldn't encrypt this for the group. Try again.");
  }
  return encrypted;
}
