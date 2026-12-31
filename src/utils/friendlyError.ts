/**
 * An error written for the reader, such as "This post is over 5 MB…". A toast
 * shows its message as it is.
 *
 * This file imports nothing, so code that throws one does not pull in the
 * toast library or the error log. showFailure.ts shows them.
 */
export class FriendlyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FriendlyError';
  }
}
