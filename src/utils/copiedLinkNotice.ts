import { showSuccess } from 'qapp-core';

const NOTICE_GAP_MS = 800;

let lastUrl = '';
let lockedUntil = 0;

/**
 * A phone tap can deliver the click twice. The second call for the same
 * link inside the gap is ignored so the copied notice stays a single toast
 * at the top of the view.
 */
export function claimCopiedWebLink(url: string, now = Date.now()): boolean {
  if (url === lastUrl && now < lockedUntil) return false;
  lastUrl = url;
  lockedUntil = now + NOTICE_GAP_MS;
  return true;
}

export function releaseCopiedWebLink(): void {
  lastUrl = '';
  lockedUntil = 0;
}

export function showCopiedWebLink(message: string): void {
  showSuccess(message);
}
