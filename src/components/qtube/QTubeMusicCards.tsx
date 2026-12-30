import { useMemo, useRef, type ReactNode } from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import AlbumRoundedIcon from '@mui/icons-material/AlbumRounded';
import LibraryMusicRoundedIcon from '@mui/icons-material/LibraryMusicRounded';
import MicExternalOnRoundedIcon from '@mui/icons-material/MicExternalOnRounded';
import MusicVideoRoundedIcon from '@mui/icons-material/MusicVideoRounded';
import PodcastsRoundedIcon from '@mui/icons-material/PodcastsRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { EmbedDescription, MediaEmbedCard } from '../MediaEmbedCard';
import { InlinePostVideo } from '../InlinePostVideo';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import { ThemedAudioPlayer } from '../ThemedAudioPlayer';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from '../tqc1/Tqc1CommentsButton';
import {
  attachmentThumbnailUrl,
  defaultAttachmentTitle,
  formatFileSize,
} from '../../utils/qdnAttachments';
import {
  loadQTubeAlbum,
  loadQTubeEpisode,
  loadQTubeSong,
  type QTubeAlbumDetails,
  type QTubeEpisodeDetails,
  type QTubeEpisodeMedia,
  type QTubeSongDetails,
} from '../../utils/qtubeMusicData';
import type { QTubePage } from '../../utils/qtubePages';
import type { QTubeShareLink } from '../../utils/qtubeShareLinks';
import {
  formatStartTime,
  qtubeShareSubject,
  readQTubeStartTime,
} from '../../utils/qtubeShareLinks';
import { tqc1Subjects } from '../../utils/tqc1';
import { formatDate } from '../qappCardParts';
import {
  CardTitle,
  DetailsSkeleton,
  FooterRow,
  FooterStart,
  MetaLine,
  MissingNote,
  OpenAppButton,
  Poster,
  appBrand,
  countOf,
  useLoaded,
  useNearScreen,
} from './QTubeCardParts';

type LinkOf<Kind extends QTubeShareLink['kind']> = Extract<
  QTubeShareLink,
  { kind: Kind }
>;

/** A long album or playlist scrolls in the card instead of filling the feed. */
export const SONG_LIST_HEIGHT = 264;

/** Who published it, with their picture. */
export function Publisher({ name }: { name: string }) {
  return (
    <>
      <QortalAvatar name={name} sx={{ width: 18, height: 18, fontSize: 10 }} />
      <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
        <QortalDisplayName name={name} />
      </Box>
    </>
  );
}

/** A square picture beside the details, and what plays under both. */
function CoverRow({
  cover,
  title,
  loading,
  children,
}: {
  cover?: string;
  title: string;
  loading: boolean;
  children: ReactNode;
}) {
  return (
    <Box sx={{ display: 'flex', gap: 1.75, minWidth: 0 }}>
      <Poster src={cover} alt={title} square loading={loading} />
      <Box
        sx={{
          display: 'flex',
          flex: 1,
          flexDirection: 'column',
          gap: 0.5,
          minWidth: 0,
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

/** A song of Ear-Bump or Q-Music, played here. */
export function QTubeSongCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: LinkOf<'song'>;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const loaded = useLoaded<QTubeSongDetails>(link.url, near, () =>
    loadQTubeSong(link.name, link.identifier)
  );
  const song = loaded?.status === 'ok' ? loaded.data : null;
  const gone = loaded !== null && !song;
  const brand = appBrand(link.app);
  const byPublisher =
    song?.artist.toLowerCase() === link.name.toLowerCase() || !song?.artist;
  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-song-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Song"
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Listen on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        {gone ? (
          <MissingNote>
            This song was removed, or your node doesn’t have it yet.
          </MissingNote>
        ) : (
          <CoverRow
            cover={song?.cover}
            title={song?.title || 'Song'}
            loading={!loaded}
          >
            {!song ? (
              <DetailsSkeleton />
            ) : (
              <>
                <CardTitle>{song.title}</CardTitle>
                {byPublisher ? null : (
                  <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                    {song.artist}
                  </Typography>
                )}
                <MetaLine
                  testId="qtube-song-meta"
                  parts={[
                    <Publisher key="by" name={link.name} />,
                    song.album,
                    song.genre,
                  ]}
                />
              </>
            )}
          </CoverRow>
        )}
        {song ? (
          <Box sx={{ mt: 1 }}>
            <ThemedAudioPlayer
              compact
              coverUrl={song.cover}
              tracks={[song.track]}
            />
          </Box>
        ) : null}
      </MediaEmbedCard>
    </Box>
  );
}

/** An album: its cover and its songs, opened at the one it was shared at. */
export function QTubeAlbumCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: LinkOf<'album'>;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const loaded = useLoaded<QTubeAlbumDetails>(link.url, near, () =>
    loadQTubeAlbum(link.name, link.identifier)
  );
  const album = loaded?.status === 'ok' ? loaded.data : null;
  const gone = loaded !== null && !album;
  const brand = appBrand(link.app);
  const title = album?.title || '';
  // An album is a share of Q-Share, and has that share's comments.
  const comments = useMemo<Tqc1CommentsTarget>(
    () => ({
      subject: tqc1Subjects.qdn('DOCUMENT', link.name, link.identifier),
      subjectPublisher: link.name,
      title: title || undefined,
    }),
    [link.identifier, link.name, title]
  );
  const sharedAt = album
    ? album.tracks.findIndex((track) => track.identifier === link.track)
    : -1;
  const shared = album?.tracks[sharedAt];
  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-album-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Album"
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            <FooterStart>
              {gone ? null : (
                <Tqc1CommentsButton
                  target={comments}
                  accent={brand.accent}
                  disabled={preview}
                  active={near}
                />
              )}
            </FooterStart>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Listen on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        {gone ? (
          <MissingNote>
            This album was removed, or your node doesn’t have it yet.
          </MissingNote>
        ) : (
          <CoverRow
            cover={album?.coverUrl || attachmentThumbnailUrl(album?.cover)}
            title={title || 'Album'}
            loading={!loaded}
          >
            {!album ? (
              <DetailsSkeleton />
            ) : (
              <>
                <CardTitle>{album.title}</CardTitle>
                <MetaLine
                  testId="qtube-album-meta"
                  parts={[
                    <Publisher key="by" name={link.name} />,
                    countOf(album.tracks.length, 'song', 'songs'),
                    formatFileSize(album.size),
                  ]}
                />
                {shared && album.tracks.length > 1 ? (
                  <Typography
                    data-testid="qtube-shared-at"
                    sx={{ color: 'text.secondary', fontSize: 13 }}
                  >
                    {`Shared at ${defaultAttachmentTitle(shared.title || shared.filename)}`}
                  </Typography>
                ) : null}
              </>
            )}
          </CoverRow>
        )}
        {album?.description ? (
          <EmbedDescription
            description={album.description}
            linkDescription={false}
            expandable
          />
        ) : null}
        {album?.tracks.length ? (
          <Box sx={{ mt: 1 }}>
            <ThemedAudioPlayer
              compact
              tracks={album.tracks}
              startIndex={Math.max(0, sharedAt)}
              listMaxHeight={SONG_LIST_HEIGHT}
            />
          </Box>
        ) : null}
      </MediaEmbedCard>
    </Box>
  );
}

/** A podcast episode of SubWire, which Q-Tube lists among its own. */
export function QTubeEpisodeCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: LinkOf<'episode'>;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const loaded = useLoaded<QTubeEpisodeDetails>(link.url, near, () =>
    loadQTubeEpisode(link.name, link.identifier, link.url)
  );
  const episode = loaded?.status === 'ok' ? loaded.data : null;
  const gone = loaded !== null && !episode;
  const media = useLoaded<QTubeEpisodeMedia>(
    `media\u0000${link.url}`,
    Boolean(episode),
    () => episode?.loadMedia() ?? Promise.resolve({ status: 'missing' })
  );
  const playable = media?.status === 'ok' ? media.data : null;
  const brand = appBrand(link.app);
  const title = episode?.title || '';
  const subject = qtubeShareSubject(link)?.subject || '';
  const comments = useMemo<Tqc1CommentsTarget>(
    () => ({
      subject,
      subjectPublisher: link.name,
      title: title || undefined,
    }),
    [link.name, subject, title]
  );
  const startAt = readQTubeStartTime(link.url);
  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-episode-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Podcast"
        onDismiss={onDismiss}
        media={
          playable?.video && !preview ? (
            <InlinePostVideo
              hideCaption
              size="embed"
              title={title}
              poster={playable.video.poster || episode?.cover}
              filename={playable.video.filename}
              resource={playable.video.resource}
              startAt={startAt}
            />
          ) : undefined
        }
        footer={
          <FooterRow>
            <FooterStart>
              {gone ? null : (
                <Tqc1CommentsButton
                  target={comments}
                  accent={brand.accent}
                  disabled={preview}
                  active={near}
                />
              )}
            </FooterStart>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Listen on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        {gone ? (
          <MissingNote>
            This episode was removed, or your node doesn’t have it yet.
          </MissingNote>
        ) : (
          <CoverRow
            cover={episode?.cover}
            title={title || 'Episode'}
            loading={!loaded}
          >
            {!episode ? (
              <DetailsSkeleton />
            ) : (
              <>
                <CardTitle>{episode.title}</CardTitle>
                <MetaLine
                  testId="qtube-episode-meta"
                  parts={[
                    <Publisher key="by" name={link.name} />,
                    formatDate(episode.created),
                    startAt ? `Shared at ${formatStartTime(startAt)}` : '',
                  ]}
                />
                {episode.subtitle ? (
                  <Typography sx={{ fontSize: 13.5, lineHeight: 1.4 }}>
                    {episode.subtitle}
                  </Typography>
                ) : null}
              </>
            )}
          </CoverRow>
        )}
        {episode?.notes ? (
          <EmbedDescription
            description={episode.notes}
            linkDescription={false}
            expandable
          />
        ) : null}
        {playable?.audio ? (
          <Box sx={{ mt: 1 }}>
            <ThemedAudioPlayer compact tracks={[playable.audio]} />
          </Box>
        ) : episode && !media ? (
          <Skeleton
            variant="rectangular"
            height={98}
            sx={{ borderRadius: '10px', mt: 1 }}
          />
        ) : null}
      </MediaEmbedCard>
    </Box>
  );
}

const PAGE_ICONS: Record<QTubePage['icon'], typeof AlbumRoundedIcon> = {
  music: LibraryMusicRoundedIcon,
  artist: MicExternalOnRoundedIcon,
  video: MusicVideoRoundedIcon,
  search: SearchRoundedIcon,
  podcast: PodcastsRoundedIcon,
};

/** Any other page of Music or Podcasts: what it is, and a button to it. */
export function QTubePageCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: LinkOf<'page'>;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const brand = appBrand(link.app);
  const { page } = link;
  const Icon = PAGE_ICONS[page.icon];
  return (
    <Box sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-page-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker={page.area}
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Open on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 1.75 }}>
          {page.channel ? (
            <QortalAvatar
              name={page.channel}
              variant="rounded"
              sx={{ borderRadius: '14px', fontSize: 24, height: 64, width: 64 }}
            />
          ) : (
            <Box
              aria-hidden
              sx={{
                alignItems: 'center',
                background: `linear-gradient(150deg, ${brand.accent} 0%, ${alpha(brand.accent, 0.55)} 100%)`,
                borderRadius: '14px',
                color: '#fff',
                display: 'flex',
                flexShrink: 0,
                height: 64,
                justifyContent: 'center',
                width: 64,
              }}
            >
              <Icon sx={{ fontSize: 34 }} />
            </Box>
          )}
          <Box sx={{ minWidth: 0 }}>
            <CardTitle>{page.title}</CardTitle>
            <Typography sx={{ color: 'text.secondary', fontSize: 13.5 }}>
              {page.about}
            </Typography>
          </Box>
        </Box>
      </MediaEmbedCard>
    </Box>
  );
}
