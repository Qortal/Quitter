import type { QTubeShareLink } from '../../utils/qtubeShareLinks';
import { QTubeChannelCard } from './QTubeChannelCard';
import { QTubePersonCard } from './QTubePersonCard';
import { QTubePlaylistCard } from './QTubePlaylistCard';
import { QTubeTitleCard } from './QTubeTitleCard';

/**
 * The card for something Q-Tube (or Subscreen) shares: a film, a series, a
 * TV series, a playlist, a channel or a person. A video link has its own
 * card, QTubeVideoCard, with the post's video.
 */
export function QTubeShareCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: QTubeShareLink;
  onDismiss?: () => void;
  /** In the composer: as it will be, nothing to press. */
  preview?: boolean;
}) {
  switch (link.kind) {
    case 'film':
    case 'series':
    case 'tv-series':
      return (
        <QTubeTitleCard link={link} onDismiss={onDismiss} preview={preview} />
      );
    case 'playlist':
      return (
        <QTubePlaylistCard
          link={link}
          onDismiss={onDismiss}
          preview={preview}
        />
      );
    case 'channel':
      return (
        <QTubeChannelCard link={link} onDismiss={onDismiss} preview={preview} />
      );
    case 'person':
      return (
        <QTubePersonCard link={link} onDismiss={onDismiss} preview={preview} />
      );
  }
}
