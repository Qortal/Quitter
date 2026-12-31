import { showError, showSuccess } from 'qapp-core';
import { applyBlockChange } from './blockedNames';
import { recordError } from './errorLog';
import { isHubDecline } from './hubDecline';

function who(names: string[]): string {
  return names.length === 1 ? names[0] : `${names.length} people`;
}

/**
 * Blocks or unblocks names through Hub, keeps the change in Torq's block list
 * at once and says how it went. Declining in Hub says nothing. Resolves true
 * when the change was made.
 */
export async function changeBlock(
  names: string[],
  blocked: boolean,
  request: (names: string[]) => Promise<unknown>
): Promise<boolean> {
  if (names.length === 0) return false;
  try {
    await request(names);
  } catch (error) {
    if (!isHubDecline(error)) {
      recordError(error, blocked ? 'Block' : 'Unblock');
      showError(
        `Couldn't ${blocked ? 'block' : 'unblock'} ${who(names)}. Try again.`
      );
    }
    return false;
  }
  applyBlockChange(names, blocked);
  showSuccess(`${blocked ? 'Blocked' : 'Unblocked'} ${who(names)}`);
  return true;
}
