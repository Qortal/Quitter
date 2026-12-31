import { describe, expect, it } from 'vitest';
import {
  hubPlaybackMime,
  playableVideoMimeType,
  unsupportedHubVideoMessage,
  videoPublishFile,
} from '../../utils/videoPlayback';

const avcMov = `
General
Format                                   : MPEG-4
Format profile                           : QuickTime

Video
Format                                   : AVC
Format/Info                              : Advanced Video Codec

Audio
Format                                   : AAC LC
Format/Info                              : Advanced Audio Codec Low Complexity
`;

/** What a video saved from X reports. Hub plays it; Torq used to refuse it. */
const aacLcMp4 = `
General
Format                                   : MPEG-4
Format profile                           : Base Media

Video
Format                                   : AVC

Audio
Format                                   : AAC LC
Format/Info                              : Advanced Audio Codec Low Complexity
`;

const heAacMp4 = `
General
Format                                   : MPEG-4

Video
Format                                   : AVC

Audio
Format                                   : AAC LC SBR
`;

const mp3Mp4 = `
General
Format                                   : MPEG-4

Video
Format                                   : AVC

Audio
Format                                   : MPEG Audio
`;

const ac3Mp4 = `
General
Format                                   : MPEG-4

Video
Format                                   : AVC

Audio
Format                                   : E-AC-3
`;

const hevcMov = `
General
Format                                   : MPEG-4

Video
Format                                   : HEVC
`;

const vp9Webm = `
General
Format                                   : WebM

Video
Format                                   : VP9

Audio
Format                                   : Opus
`;

const av1Mp4 = `
General
Format                                   : MPEG-4

Video
Format                                   : AV1

Audio
Format                                   : Opus
`;

const pcmMov = `
General
Format                                   : QuickTime

Video
Format                                   : AVC

Audio
Format                                   : PCM
`;

const matroska = `
General
Format                                   : Matroska

Video
Format                                   : AVC

Audio
Format                                   : AAC LC
`;

describe('playableVideoMimeType', () => {
  it('plays Hub containers with the mime Chromium accepts', () => {
    expect(playableVideoMimeType('video/quicktime', 'clip.mov')).toBe('video/mp4');
    expect(playableVideoMimeType('video/x-m4v', 'clip.m4v')).toBe('video/mp4');
    expect(playableVideoMimeType('video/3gpp', 'clip.3gp')).toBe('video/mp4');
    expect(playableVideoMimeType('', 'phone.MOV')).toBe('video/mp4');
    expect(playableVideoMimeType('', 'clip.qt')).toBe('video/mp4');
    expect(playableVideoMimeType('video/webm', 'clip.webm')).toBe('video/webm');
    expect(playableVideoMimeType('', 'clip.webm')).toBe('video/webm');
    expect(playableVideoMimeType('video/mp4', 'clip.mp4')).toBe('video/mp4');
  });
});

describe('unsupportedHubVideoMessage', () => {
  it('allows the codecs Hub can decode', () => {
    expect(unsupportedHubVideoMessage('trip.mov', avcMov)).toBeNull();
    expect(unsupportedHubVideoMessage('talk.webm', vp9Webm)).toBeNull();
    expect(unsupportedHubVideoMessage('feature.mp4', av1Mp4)).toBeNull();
    expect(unsupportedHubVideoMessage('clip.m4v', null)).toBeNull();
    expect(unsupportedHubVideoMessage('phone.3gp', null)).toBeNull();
  });

  it('accepts every AAC profile MediaInfo names', () => {
    // MediaInfo writes the profile into Format, so an ordinary AAC track
    // reads "AAC LC". Hub plays all of these.
    expect(unsupportedHubVideoMessage('from-x.mp4', aacLcMp4)).toBeNull();
    expect(unsupportedHubVideoMessage('radio.mp4', heAacMp4)).toBeNull();
    expect(unsupportedHubVideoMessage('old.mp4', mp3Mp4)).toBeNull();
  });

  it('refuses containers and codecs Hub cannot decode', () => {
    expect(unsupportedHubVideoMessage('phone.mov', hevcMov)).toMatch(/HEVC/);
    expect(unsupportedHubVideoMessage('film.mkv', matroska)).toMatch(/MKV/);
    expect(unsupportedHubVideoMessage('film.mkv', null)).toMatch(/MKV/);
    expect(unsupportedHubVideoMessage('film.avi', null)).toMatch(/AVI/);
    expect(unsupportedHubVideoMessage('camera.mov', pcmMov)).toMatch(/PCM/);
    expect(unsupportedHubVideoMessage('movie.mp4', ac3Mp4)).toMatch(/E-AC-3/);
  });

  it('asks for a codec, not a container, when the container is already fine', () => {
    // "Save it as MP4" is useless advice for a file that is already MP4.
    const message = unsupportedHubVideoMessage('camera.mov', pcmMov);
    expect(message).toMatch(/Re-encode the audio as AAC/);
    expect(message).not.toMatch(/Save it as/);
  });
});

describe('hubPlaybackMime', () => {
  it('labels QuickTime and 3GP as MP4 and keeps WebM', () => {
    expect(hubPlaybackMime('trip.mov', 'video/quicktime', avcMov)).toBe('video/mp4');
    expect(hubPlaybackMime('clip.webm', '', vp9Webm)).toBe('video/webm');
    expect(hubPlaybackMime('clip.m4v', 'video/x-m4v', null)).toBe('video/mp4');
  });
});

describe('videoPublishFile', () => {
  it('labels a .mov upload as MP4 without changing the filename', () => {
    const source = new File([new Uint8Array([1, 2, 3])], 'beach.mov', {
      type: 'video/quicktime',
    });
    const published = videoPublishFile(source);
    expect(published).not.toBe(source);
    expect(published.name).toBe('beach.mov');
    expect(published.type).toBe('video/mp4');
    expect(published.size).toBe(source.size);
  });

  it('labels an M4V upload as MP4', () => {
    const source = new File([new Uint8Array([1])], 'clip.m4v', { type: 'video/x-m4v' });
    expect(videoPublishFile(source).type).toBe('video/mp4');
  });

  it('leaves an MP4 file unchanged', () => {
    const source = new File([new Uint8Array([1])], 'clip.mp4', { type: 'video/mp4' });
    expect(videoPublishFile(source)).toBe(source);
  });

  it('labels an unlabeled WebM upload as WebM', () => {
    const source = new File([new Uint8Array([1])], 'clip.webm', { type: '' });
    const published = videoPublishFile(source);
    expect(published.type).toBe('video/webm');
    expect(published.name).toBe('clip.webm');
  });
});
