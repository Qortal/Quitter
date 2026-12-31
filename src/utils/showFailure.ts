import { showError } from 'qapp-core';
import { recordError } from './errorLog';
import { FriendlyError } from './friendlyError';
import { hubErrorText, isHubDecline } from './hubDecline';

/**
 * What a toast says about a failure: a FriendlyError's own words, else
 * `fallback`, such as "Couldn't follow Mugician. Try again." Anything else
 * (Hub's, Core's or the browser's text) goes to the error log under `source`.
 */
export function failureText(
  error: unknown,
  fallback: string,
  source: string
): string {
  if (error instanceof FriendlyError) return error.message;
  recordError(error, source);
  return fallback;
}

/**
 * Shows a failure as a toast, unless it was declined in Hub: that was a
 * choice. `quiet` matches other choices, such as closing a save dialog.
 */
export function showFailure(
  error: unknown,
  fallback: string,
  source: string,
  quiet?: RegExp
): void {
  if (isHubDecline(error)) return;
  if (quiet && quiet.test(hubErrorText(error))) return;
  showError(failureText(error, fallback, source));
}
