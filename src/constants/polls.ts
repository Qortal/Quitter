export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 6;
export const MAX_POLL_OPTION_LENGTH = 80;
export const POLL_VOTE_SEARCH_LIMIT = 200;
/** A choice picture is a small tile, so it stays well inside the post budget. */
export const POLL_IMAGE_MAX_SIDE = 720;
export const POLL_IMAGE_QUALITY = 0.72;
/** The soonest a poll may close, counted from when its end is picked. */
export const POLL_MIN_DURATION_MS = 5 * 60_000;
export const POLL_MAX_DURATION_DAYS = 30;
/** End times snap to this many minutes. */
export const POLL_END_MINUTE_STEP = 5;
/** Qortal minting levels run from 0 to 10. */
export const POLL_MAX_LEVEL = 10;
