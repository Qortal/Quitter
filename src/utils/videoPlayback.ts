import { fileExtension } from './qdnAttachments';

/** Containers Qortal Hub's browser can demux. */
export const HUB_VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'qt', 'webm', '3gp'] as const;

export const HUB_VIDEO_ACCEPT = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/3gpp',
  ...HUB_VIDEO_EXTENSIONS.map((ext) => `.${ext}`),
].join(',');

const BLOCKED_EXTENSIONS: Record<string, string> = {
  mkv: 'MKV',
  avi: 'AVI',
  wmv: 'WMV',
  asf: 'ASF',
  flv: 'FLV',
  mpg: 'MPEG',
  mpeg: 'MPEG',
  ts: 'MPEG-TS',
  m2ts: 'MPEG-TS',
  ogv: 'OGV',
  ogg: 'Ogg',
};

const MP4_CONTAINERS = new Set(['mpeg-4', 'quicktime', '3gpp', 'dash']);
const MP4_VIDEO = new Set(['avc', 'vp9', 'av1']);
const WEBM_VIDEO = new Set(['vp8', 'vp9', 'av1']);
const MP4_AUDIO = new Set(['aac', 'mp3', 'opus', 'flac']);
const WEBM_AUDIO = new Set(['vorbis', 'opus']);

type TrackKind = 'general' | 'video' | 'audio';

type MediaTrack = {
  kind: TrackKind;
  format: string;
};

function videoMime(mimeType?: string): string {
  return String(mimeType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

function trackName(format: string): string {
  return format.trim().toLowerCase();
}

export function readMediaInfoTracks(text: string): MediaTrack[] {
  const tracks: MediaTrack[] = [];
  let kind: TrackKind | null = null;
  let format = '';
  const flush = () => {
    if (kind && format) tracks.push({ kind, format });
    format = '';
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const header = /^(General|Video|Audio)(?:\s+#\d+)?$/.exec(line);
    if (header) {
      flush();
      kind = header[1].toLowerCase() as TrackKind;
      continue;
    }
    if (!kind || format) continue;
    const match = /^Format\s+:\s+(.+)$/.exec(line);
    if (match) format = match[1].trim();
  }
  flush();
  return tracks;
}

function containerFamily(format: string): 'mp4' | 'webm' | 'other' {
  const name = trackName(format);
  if (MP4_CONTAINERS.has(name)) return 'mp4';
  if (name === 'webm') return 'webm';
  return 'other';
}

function containerLabel(format: string): string {
  const name = trackName(format);
  if (name === 'matroska') return 'MKV';
  if (name === 'avi' || name === 'opendml') return 'AVI';
  if (name === 'flash video') return 'FLV';
  if (name === 'ogg') return 'Ogg';
  if (name === 'windows media') return 'WMV';
  if (name === 'mpeg-ps' || name === 'mpeg-ts') return 'MPEG';
  return format.trim() || 'This file';
}

function isHevc(format: string): boolean {
  const name = trackName(format);
  return name === 'hevc' || name === 'h.265' || name === 'h265';
}

/**
 * MediaInfo reports the codec profile inside `Format`, so an ordinary AAC
 * track reads `AAC LC`, and HE-AAC reads `AAC LC SBR` or `HE-AAC`. Chromium
 * decodes every AAC profile MediaInfo names, so compare on the codec family
 * rather than the exact string. `E-AC-3` and `AC-3` must not fall in here.
 */
function audioFamily(format: string): string {
  const name = trackName(format);
  if (/(?:^|[\s-])aac(?:$|[\s-])/.test(name)) return 'aac';
  if (name === 'mpeg audio' || name === 'mp3') return 'mp3';
  if (name.startsWith('opus')) return 'opus';
  if (name.startsWith('flac')) return 'flac';
  if (name.startsWith('vorbis')) return 'vorbis';
  return name;
}

function saveAsPlayable(): string {
  return 'Save it as MP4 or WebM.';
}

function blockedContainerMessage(filename: string, label: string): string {
  return `${filename} can't play in Qortal Hub. The ${label} container is not supported. ${saveAsPlayable()}`;
}

/**
 * Hub plays MP4, M4V, MOV, 3GP, and WebM when the codecs inside are ones
 * Chromium decodes. Returns a sentence when this file is outside that set.
 */
export function unsupportedHubVideoMessage(
  filename: string,
  reportText: string | null
): string | null {
  const name = filename.trim() || 'This video';
  const ext = fileExtension(filename);
  if (!reportText?.trim()) {
    const blocked = BLOCKED_EXTENSIONS[ext];
    if (blocked) return blockedContainerMessage(name, blocked);
    return null;
  }

  const tracks = readMediaInfoTracks(reportText);
  const general = tracks.find((track) => track.kind === 'general');
  const video = tracks.find((track) => track.kind === 'video');
  const audio = tracks.find((track) => track.kind === 'audio');
  if (!general && !video) {
    const blocked = BLOCKED_EXTENSIONS[ext];
    if (blocked) return blockedContainerMessage(name, blocked);
    return null;
  }

  const family = general ? containerFamily(general.format) : ext === 'webm' ? 'webm' : 'mp4';
  if (general && family === 'other') return blockedContainerMessage(name, containerLabel(general.format));
  if (!video) return `${name} has no video Hub can play.`;
  if (isHevc(video.format)) {
    return `${name} uses HEVC, which Qortal Hub cannot play. Export it as H.264 and try again.`;
  }

  const videoName = trackName(video.format);
  const videoOk = family === 'webm' ? WEBM_VIDEO.has(videoName) : MP4_VIDEO.has(videoName);
  if (!videoOk) {
    if (family === 'webm' && videoName === 'avc') {
      return `${name} is H.264 in a WebM file, which can't play in Qortal Hub. Save it as MP4.`;
    }
    if (family === 'mp4' && videoName === 'vp8') {
      return `${name} is VP8 in an MP4 file, which can't play in Qortal Hub. Save it as WebM.`;
    }
    const target = family === 'webm' ? 'VP9' : 'H.264';
    return `${name} uses ${video.format} video, which can't play in Qortal Hub. Re-encode the video as ${target} and try again.`;
  }

  if (audio) {
    const audioOk =
      family === 'webm'
        ? WEBM_AUDIO.has(audioFamily(audio.format))
        : MP4_AUDIO.has(audioFamily(audio.format));
    if (!audioOk) {
      // The container is already one Hub can demux, so re-wrapping it as
      // "MP4 or WebM" would change nothing. Only the audio needs re-encoding.
      const target = family === 'webm' ? 'Opus' : 'AAC';
      return `${name} uses ${audio.format} audio, which can't play in Qortal Hub. Re-encode the audio as ${target} and try again.`;
    }
  }
  return null;
}

/** Mime type Hub's player should use for a container it can demux. */
export function playableVideoMimeType(mimeType?: string, filename?: string): string {
  const mime = videoMime(mimeType);
  const ext = fileExtension(filename || '');
  if (mime === 'video/webm') return 'video/webm';
  if (
    mime === 'video/mp4' ||
    mime === 'video/quicktime' ||
    mime === 'video/x-quicktime' ||
    mime === 'video/x-m4v' ||
    mime === 'video/m4v' ||
    mime === 'video/3gpp'
  ) {
    return 'video/mp4';
  }
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp4' || ext === 'm4v' || ext === 'mov' || ext === 'qt' || ext === '3gp') {
    return 'video/mp4';
  }
  if (mime.startsWith('video/')) return mime;
  return 'video/mp4';
}

export function hubPlaybackMime(
  filename: string,
  mimeType: string | undefined,
  reportText: string | null
): string {
  if (reportText?.trim()) {
    const general = readMediaInfoTracks(reportText).find((track) => track.kind === 'general');
    if (general) {
      const family = containerFamily(general.format);
      if (family === 'webm') return 'video/webm';
      if (family === 'mp4') return 'video/mp4';
    }
  }
  return playableVideoMimeType(mimeType, filename);
}

export function videoPublishFile(file: File, mimeType?: string): File {
  const type = mimeType || playableVideoMimeType(file.type, file.name);
  if (videoMime(file.type) === videoMime(type)) return file;
  return new File([file], file.name, {
    type,
    lastModified: file.lastModified,
  });
}
