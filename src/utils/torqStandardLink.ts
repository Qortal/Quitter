import { currentQortalAppName } from './hubLocation';
import { TORQ_APP_NAME } from './quitterCompat';

/**
 * The link to the Torq Standard guide. Posts show it as a card, and opening
 * it starts Torq with the guide open. It always names Torq, so it works for
 * everyone, whichever copy of Torq copied it.
 */
export const TORQ_STANDARD_LINK = `qortal://APP/${TORQ_APP_NAME}/standard`;

const STANDARD_LINK_RE =
  /^qortal:\/\/APP\/([^/?#\s]+)\/standard\/?(?:[?#]\S*)?$/i;

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part).trim();
  } catch {
    return '';
  }
}

/** A link to the guide: in Torq, or in the copy of Torq that is running. */
export function isTorqStandardLink(input: string): boolean {
  const url = String(input || '')
    .trim()
    .replace(/[.,;:!?)\]]+$/, '');
  const match = url.match(STANDARD_LINK_RE);
  if (!match) return false;
  const app = decodePart(match[1]).toLowerCase();
  return [TORQ_APP_NAME, currentQortalAppName()].some(
    (name) => name.toLowerCase() === app
  );
}
