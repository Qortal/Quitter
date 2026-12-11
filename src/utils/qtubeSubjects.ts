import { buildQTubeAppLink } from './qtubeLinks';
import {
  loadQTubePlaylist,
  loadQTubeVideoDoc,
  writtenName,
} from './qtubeShareData';
import {
  QTUBE_QDN_SUBJECT,
  QTUBE_SERIES_SUBJECT,
  isQTubeSubject,
} from './qtubeShareLinks';

/**
 * What a Torq Standard thread on Q-Tube is about, from its subject: a video
 * (a film is one), a playlist, a series or collection, or a TV series put
 * together from several publications. A subject keeps names in lower case,
 * so the name is read back as it was registered.
 */
export interface QTubeSubjectItem {
  kind: 'video' | 'film' | 'playlist' | 'series' | 'tv-series';
  /** The link Torq shows it by, as its card. */
  link: string;
  /** Its title, when known. */
  title: string;
  /** A video's own document: shown with the comment, as a post's video is. */
  video?: { name: string; identifier: string };
}

const encode = encodeURIComponent;

export async function qtubeSubjectItem(
  subject: string | null | undefined
): Promise<QTubeSubjectItem | null> {
  const text = String(subject || '');
  const series = QTUBE_SERIES_SUBJECT.exec(text);
  if (series) {
    return {
      kind: 'tv-series',
      link: `qortal://APP/Q-Tube/title/PLAYLIST/subscreen/${encode(series[1])}`,
      title: '',
    };
  }
  if (!isQTubeSubject(text)) return null;
  const [, service, lowerName, identifier] = QTUBE_QDN_SUBJECT.exec(text)!;
  const name = await writtenName(lowerName);
  if (service === 'DOCUMENT') {
    const doc = await loadQTubeVideoDoc(name, identifier);
    const data = doc.status === 'ok' ? doc.data : null;
    return {
      kind: data?.category === 1 ? 'film' : 'video',
      link: buildQTubeAppLink({ name, identifier, service: 'DOCUMENT' }),
      title: data?.title || '',
      video: { name, identifier },
    };
  }
  const playlist = await loadQTubePlaylist(name, identifier);
  const data = playlist.status === 'ok' ? playlist.data : null;
  // Films and series in a playlist are a series or collection on Q-Tube.
  const titled = data?.category === 1 || data?.category === 2;
  return {
    kind: titled ? 'series' : 'playlist',
    link: titled
      ? `qortal://APP/Q-Tube/title/PLAYLIST/${encode(name)}/${encode(identifier)}`
      : `qortal://APP/Q-Tube/playlist/${encode(name)}/${encode(identifier)}`,
    title: data?.title || '',
  };
}

/** "Project Hail Mary on Q-Tube", "a TV series on Q-Tube": a line for an alert. */
export function qtubeSubjectLabel(item: QTubeSubjectItem): string {
  const what =
    item.kind === 'tv-series'
      ? 'a TV series'
      : item.kind === 'playlist'
        ? 'a playlist'
        : item.kind === 'series'
          ? 'a series'
          : item.kind === 'film'
            ? 'a film'
            : 'a video';
  return item.title ? `On “${item.title}” on Q-Tube` : `On ${what} on Q-Tube`;
}
