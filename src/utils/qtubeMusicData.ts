import {
  fileExtension,
  guessMimeFromFilename,
  parseQshareMetadata,
  type PostAttachment,
} from './qdnAttachments';
import { loadMusicSong } from './qappRichLinks';
import {
  descriptionOf,
  loadQdnJson,
  plainText,
  type Loaded,
  type QTubeSong,
} from './qtubeShareData';
import {
  fetchSubwireArticleBody,
  resolveSubwireArticleMedia,
  type SubwirePlayableVideo,
} from './subwireLinks';

/**
 * What the new Q-Tube's Music and Podcasts link to: songs of Ear-Bump and
 * Q-Music, albums that are shares of Q-Share, and SubWire's episodes.
 */

const AUDIO_EXTENSIONS =
  /^(?:mp3|m4a|m4b|aac|flac|wav|ogg|oga|opus|wma|aiff?|alac|weba)$/;

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

function isSound(file: PostAttachment): boolean {
  return (
    file.mimeType.toLowerCase().startsWith('audio/') ||
    AUDIO_EXTENSIONS.test(fileExtension(file.filename))
  );
}

/** A song as Torq's player takes it. */
export function songTrack(
  song: Pick<QTubeSong, 'name' | 'service' | 'identifier' | 'title' | 'artist'>
): PostAttachment {
  const title = song.artist ? `${song.title} · ${song.artist}` : song.title;
  return {
    name: song.name,
    service: song.service,
    identifier: song.identifier,
    filename: `${title}.mp3`,
    mimeType: guessMimeFromFilename('song.mp3'),
    title,
  };
}

export interface QTubeSongDetails {
  title: string;
  artist: string;
  album: string;
  genre: string;
  cover: string;
  track: PostAttachment;
}

export async function loadQTubeSong(
  name: string,
  identifier: string
): Promise<Loaded<QTubeSongDetails>> {
  const song = await loadMusicSong(name, identifier);
  if (!song) return { status: 'missing' };
  return {
    status: 'ok',
    data: {
      title: song.title,
      artist: song.author,
      album: song.album,
      genre: song.genre,
      cover: song.cover,
      track: songTrack({ ...song.audio, title: song.title, artist: '' }),
    },
  };
}

export interface QTubeAlbumDetails {
  title: string;
  description: string;
  cover?: PostAttachment['thumbnail'];
  coverUrl?: string;
  tracks: PostAttachment[];
  /** Of its songs together, in bytes. */
  size: number;
}

/** An album is a share of Q-Share; its other files, such as a cover, stay out. */
export async function loadQTubeAlbum(
  name: string,
  identifier: string
): Promise<Loaded<QTubeAlbumDetails>> {
  const loaded = await loadQdnJson('DOCUMENT', name, identifier);
  if (loaded.status !== 'ok') return loaded;
  const files = parseQshareMetadata(loaded.data, name, { name, identifier });
  if (!files.length) return { status: 'missing' };
  const tracks = files.filter(isSound);
  const { thumbnail, coverDataUrl } = files[0];
  return {
    status: 'ok',
    data: {
      title: text(loaded.data.title) || 'Album',
      description: descriptionOf(loaded.data),
      ...(thumbnail ? { cover: thumbnail } : {}),
      ...(coverDataUrl ? { coverUrl: coverDataUrl } : {}),
      tracks,
      size: tracks.reduce((sum, track) => sum + (track.size || 0), 0),
    },
  };
}

export interface QTubeEpisodeDetails {
  title: string;
  subtitle: string;
  notes: string;
  cover?: string;
  created: number;
  /** Its sound or video. Its own document, which can take longer to come. */
  loadMedia: () => Promise<Loaded<QTubeEpisodeMedia>>;
}

export interface QTubeEpisodeMedia {
  video?: SubwirePlayableVideo;
  audio?: PostAttachment;
}

/** Torq's own SubWire reader reads it, as for a link to SubWire itself. */
export async function loadQTubeEpisode(
  name: string,
  identifier: string,
  url: string
): Promise<Loaded<QTubeEpisodeDetails>> {
  const episode = await fetchSubwireArticleBody({
    name,
    identifier,
    url,
    app: 'SubWire',
  });
  if (!episode) return { status: 'missing' };
  return {
    status: 'ok',
    data: {
      title: episode.title,
      subtitle: episode.subtitle,
      notes: plainText(episode.html),
      cover: episode.coverImage || undefined,
      created: episode.createdAt || 0,
      loadMedia: async () => {
        const { videos, audios } = await resolveSubwireArticleMedia(
          episode.media,
          episode.groupId
        );
        return { status: 'ok', data: { video: videos[0], audio: audios[0] } };
      },
    },
  };
}
