/** Revs: Torq's stories. A person's newest Revs show in the top bar. */

/** How many of a person's newest Revs show in the top bar and the viewer. */
export const REV_MAX_ACTIVE = 10;
/** A Rev leaves the top bar and the avatar ring after this long. */
export const REV_ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** How many of a person's newest Revs their profile shows first, however old. */
export const REV_PROFILE_LATEST = 10;

/**
 * Longest video Rev. A clip a few frames over three minutes still counts.
 * Torq 2.0.2 and older refuse a Rev over one minute and skip it.
 */
export const REV_MAX_VIDEO_MS = 3 * 60_000;
export const REV_VIDEO_GRACE_MS = 500;
/**
 * Every viewer's node downloads the whole video before the Rev shows, so the
 * size cap stays at 100 MB however long a Rev may be.
 */
export const REV_MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/** How long a photo Rev stays on screen. */
export const REV_IMAGE_DURATION_MS = 6_000;
export const REV_MIN_IMAGE_DURATION_MS = 2_000;
export const REV_MAX_IMAGE_DURATION_MS = 15_000;

/** Photos keep this many pixels on their longer side, so a zoomed crop stays sharp. */
export const REV_IMAGE_MAX_SIDE = 2160;
export const REV_IMAGE_QUALITY = 0.82;

/**
 * Every layer is placed on a 1080 × 1920 stage, the shape of a phone screen.
 * Screens scale the whole stage, so a Rev looks the same at any size.
 */
export const REV_STAGE_WIDTH = 1080;
export const REV_STAGE_HEIGHT = 1920;

/** Small 9:16 picture of a Rev for the grid, calendar, and top bar. */
export const REV_POSTER_WIDTH = 360;
export const REV_POSTER_HEIGHT = 640;
export const REV_POSTER_QUALITY = 0.78;

/** Widest a caption may be before its text wraps, in stage pixels. */
export const REV_LAYER_MAX_WIDTH = 940;

export const REV_MAX_LAYERS = 40;
/** Photos stuck on one Rev, each its own download; they count as layers. */
export const REV_MAX_PHOTO_LAYERS = 4;
/** A photo layer's file keeps this many pixels on its longer side. */
export const REV_PHOTO_MAX_SIDE = 1080;
export const REV_MAX_TEXT_CHARS = 500;
export const REV_MAX_MENTIONS = 20;

/** Most Revs one Share can post together: as many as show per person. */
export const REV_MAX_BATCH = REV_MAX_ACTIVE;
/** A set bigger than this asks before sharing (videos can be 100 MB each). */
export const REV_BATCH_WARN_BYTES = 150 * 1024 * 1024;
