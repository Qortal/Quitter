/**
 * The names Q-Tube is published under. The new Q-Tube runs as NewPipe until it
 * takes Q-Tube's place; both read the same videos, playlists and songs, so a
 * link to either is the same thing. Each opens in the app it names.
 */
export type QTubeAppName = 'Q-Tube' | 'NewPipe';

/** For regular expressions: either name, however it is written. */
export const QTUBE_APP_PATTERN = 'Q-?Tube|NewPipe';

const NEWPIPE_LINK_RE = /(?:^|\/)APP\/NewPipe(?:[/?#]|$)/i;

/** The app a Q-Tube link opens in. Links that name none open in Q-Tube. */
export function qtubeAppOf(url: string | null | undefined): QTubeAppName {
  return NEWPIPE_LINK_RE.test(String(url || '')) ? 'NewPipe' : 'Q-Tube';
}

/**
 * SubWire's public podcast episodes, which Q-Tube lists beside its own. An
 * episode of only sound goes by this id; one with a video goes by the video's.
 */
export const SUBWIRE_EPISODE_ID_PREFIX =
  '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-';
