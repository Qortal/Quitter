import { useMemo, useRef } from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { MediaEmbedCard } from '../MediaEmbedCard';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from '../tqc1/Tqc1CommentsButton';
import { ThemedAudioPlayer } from '../ThemedAudioPlayer';
import { usePostImageUrls } from '../../hooks/usePostImageUrls';
import { openQortalAppOrWebsite } from '../../utils/qortalAppMetadata';
import { buildQTubeAppLink } from '../../utils/qtubeLinks';
import { formatVideoDuration } from '../../utils/qtubeStats';
import {
  qtubeShareSubject,
  type QTubeShareLink,
} from '../../utils/qtubeShareLinks';
import {
  loadQTubePlaylist,
  playlistCount,
  playlistVideoDoc,
  type QTubePlaylistDoc,
  type QTubeVideoDoc,
} from '../../utils/qtubeShareData';
import { songTrack } from '../../utils/qtubeMusicData';
import { showFailure } from '../../utils/showFailure';
import { SONG_LIST_HEIGHT } from './QTubeMusicCards';
import { QTUBE_RED } from './QTubeReactions';
import {
  CardTitle,
  CornerBadge,
  DetailsSkeleton,
  FooterRow,
  FooterStart,
  MetaLine,
  MissingNote,
  OpenAppButton,
  QTubeLogo,
  appBrand,
  useLoaded,
  useNearScreen,
} from './QTubeCardParts';

type PlaylistLink = Extract<QTubeShareLink, { kind: 'playlist' }>;

const MUSIC = 3;
const SHOWN_VIDEOS = 3;

/** The playlist's cover with two more behind it, like a stack of videos. */
function StackedCover({
  src,
  square,
  loading,
  title,
}: {
  src?: string;
  square: boolean;
  loading: boolean;
  title: string;
}) {
  const sources = useMemo(() => (src ? [src] : []), [src]);
  const shown = usePostImageUrls(sources)[0];
  const width = square ? 112 : 152;
  const narrow = square ? 92 : 120;
  const layer = (inset: number, opacity: number) => ({
    background: alpha(QTUBE_RED, opacity),
    borderRadius: '8px',
    height: 8,
    left: inset,
    position: 'absolute' as const,
    right: inset,
    top: -8 + (inset / 6) * 4,
  });
  return (
    <Box
      data-testid="qtube-playlist-cover"
      sx={{
        flexShrink: 0,
        mt: 1,
        position: 'relative',
        width,
        '@container (max-width: 420px)': { width: narrow },
      }}
    >
      <Box aria-hidden sx={layer(12, 0.28)} />
      <Box aria-hidden sx={layer(6, 0.5)} />
      {loading ? (
        <Skeleton
          variant="rectangular"
          sx={{
            aspectRatio: square ? '1 / 1' : '16 / 9',
            borderRadius: '10px',
            height: 'auto',
            position: 'relative',
          }}
        />
      ) : (
        <Box
          sx={{
            alignItems: 'center',
            aspectRatio: square ? '1 / 1' : '16 / 9',
            background: shown
              ? '#000'
              : `linear-gradient(160deg, ${alpha(QTUBE_RED, 0.55)} 0%, #1a1420 60%, #0d0b10 100%)`,
            borderRadius: '10px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
            display: 'flex',
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {shown ? (
            <Box
              component="img"
              src={shown}
              alt={title}
              sx={{
                display: 'block',
                height: '100%',
                objectFit: 'cover',
                width: '100%',
              }}
            />
          ) : (
            <QTubeLogo height={20} />
          )}
        </Box>
      )}
    </Box>
  );
}

/** One of the first videos: a small picture, its title and length. */
function PlaylistRow({
  video,
  app,
  number,
  active,
}: {
  video: { name: string; service: string; identifier: string };
  /** Where it opens: the app of the playlist's link. */
  app: PlaylistLink['app'];
  number: number;
  active: boolean;
}) {
  const doc = useLoaded<QTubeVideoDoc>(
    `${video.name}\u0000${video.identifier}`,
    active,
    () => playlistVideoDoc(video)
  );
  const data = doc?.status === 'ok' ? doc.data : null;
  const sources = useMemo(
    () => (data?.poster ? [data.poster] : []),
    [data?.poster]
  );
  const shown = usePostImageUrls(sources)[0];
  // A video that is gone leaves no row.
  if (doc && doc.status !== 'ok') return null;
  const title = data?.title || '';
  const length = formatVideoDuration(data?.duration);
  const identifier =
    video.service.toUpperCase() === 'VIDEO' &&
    !video.identifier.endsWith('_metadata')
      ? `${video.identifier}_metadata`
      : video.identifier;
  const open = (event: React.MouseEvent) => {
    event.stopPropagation();
    void openQortalAppOrWebsite(
      buildQTubeAppLink(
        { name: video.name, identifier, service: 'DOCUMENT' },
        app
      )
    ).catch((error: unknown) => {
      showFailure(error, `Couldn't open ${app}. Try again.`, 'Open app');
    });
  };
  return (
    <Box
      component="button"
      type="button"
      data-testid="qtube-playlist-row"
      aria-label={title ? `Open ${title}` : undefined}
      disabled={!data}
      onClick={open}
      sx={{
        alignItems: 'center',
        background: 'none',
        border: 0,
        borderRadius: '8px',
        color: 'inherit',
        cursor: data ? 'pointer' : 'default',
        display: 'flex',
        font: 'inherit',
        gap: 1.25,
        minWidth: 0,
        p: 0.5,
        textAlign: 'left',
        width: '100%',
        '&:hover:not(:disabled)': { bgcolor: 'action.hover' },
        '&:focus-visible': {
          outline: '2px solid',
          outlineColor: 'primary.main',
        },
      }}
    >
      <Typography
        component="span"
        sx={{
          color: 'text.secondary',
          flexShrink: 0,
          fontSize: 12,
          fontWeight: 700,
          textAlign: 'right',
          width: 14,
        }}
      >
        {number}
      </Typography>
      <Box
        sx={{
          aspectRatio: '16 / 9',
          background: shown ? '#000' : alpha(QTUBE_RED, 0.18),
          borderRadius: '6px',
          flexShrink: 0,
          overflow: 'hidden',
          position: 'relative',
          width: 88,
        }}
      >
        {!data ? (
          <Skeleton
            variant="rectangular"
            sx={{ height: '100%', width: '100%' }}
          />
        ) : shown ? (
          <Box
            component="img"
            src={shown}
            alt=""
            sx={{
              display: 'block',
              height: '100%',
              objectFit: 'cover',
              width: '100%',
            }}
          />
        ) : null}
        {length ? <CornerBadge>{length}</CornerBadge> : null}
      </Box>
      {data ? (
        <Typography
          component="span"
          title={title}
          sx={{
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 2,
            display: '-webkit-box',
            fontSize: 13,
            fontWeight: 650,
            lineHeight: 1.3,
            minWidth: 0,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
          }}
        >
          {title}
        </Typography>
      ) : (
        <Skeleton height={18} sx={{ flex: 1 }} />
      )}
    </Box>
  );
}

/**
 * A Q-Tube playlist: a stacked cover, its title, channel and how many videos,
 * the first three, the songs it has beside them, its comments, and a button
 * that opens it in the app of its link.
 */
export function QTubePlaylistCard({
  link,
  onDismiss,
  preview = false,
}: {
  link: PlaylistLink;
  onDismiss?: () => void;
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const loaded = useLoaded<QTubePlaylistDoc>(link.url, near, () =>
    loadQTubePlaylist(link.name, link.identifier)
  );
  const playlist = loaded?.status === 'ok' ? loaded.data : null;
  const title = playlist?.title || '';
  const subject = qtubeShareSubject(link);
  const subjectText = subject?.subject || '';
  const comments = useMemo<Tqc1CommentsTarget | null>(
    () =>
      subjectText
        ? {
            subject: subjectText,
            subjectPublisher: link.name,
            title: title || undefined,
          }
        : null,
    [link.name, subjectText, title]
  );
  const brand = appBrand(link.app);
  const square =
    playlist?.category === MUSIC ||
    Boolean(playlist?.songs.length && !playlist.videos.length);
  const firstVideo = playlist?.videos[0];
  const firstDoc = useLoaded<QTubeVideoDoc>(
    `cover\u0000${link.url}`,
    near && Boolean(playlist && !playlist.image && firstVideo),
    () =>
      firstVideo
        ? playlistVideoDoc(firstVideo)
        : Promise.resolve({ status: 'missing' } as const)
  );
  const cover =
    playlist?.image ||
    (firstDoc?.status === 'ok' ? firstDoc.data.poster : undefined) ||
    (firstVideo ? undefined : playlist?.songs[0]?.cover);
  const songs = useMemo(
    () => (playlist?.songs ?? []).map(songTrack),
    [playlist]
  );
  const missing =
    loaded?.status === 'missing'
      ? 'This playlist was removed, or it isn’t on QDN.'
      : loaded?.status === 'error'
        ? 'Couldn’t load this playlist. Your node may not have it yet.'
        : '';
  const shared =
    link.index !== undefined && playlist && link.index < playlist.videos.length
      ? link.index
      : undefined;

  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-playlist-card"
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker="Playlist"
        onDismiss={onDismiss}
        footer={
          <FooterRow>
            <FooterStart>
              {comments ? (
                <Tqc1CommentsButton
                  target={comments}
                  accent={brand.accent}
                  disabled={preview}
                  active={near}
                />
              ) : null}
            </FooterStart>
            <OpenAppButton
              url={link.url}
              app={link.app}
              label="Open on"
              disabled={preview}
            />
          </FooterRow>
        }
      >
        <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 1.75 }}>
          {missing ? null : (
            <StackedCover
              src={cover}
              square={square}
              loading={!loaded}
              title={title}
            />
          )}
          <Box
            sx={{
              display: 'flex',
              flex: 1,
              flexDirection: 'column',
              gap: 0.5,
              minWidth: 0,
            }}
          >
            {!loaded ? (
              <DetailsSkeleton />
            ) : (
              <>
                {missing ? null : <CardTitle>{title}</CardTitle>}
                <MetaLine
                  testId="qtube-playlist-meta"
                  parts={[
                    <>
                      <QortalAvatar
                        name={link.name}
                        sx={{ width: 18, height: 18, fontSize: 10 }}
                      />
                      <Box
                        component="span"
                        sx={{ color: 'text.primary', fontWeight: 600 }}
                      >
                        <QortalDisplayName name={link.name} />
                      </Box>
                    </>,
                    playlist ? playlistCount(playlist) : '',
                  ]}
                />
                {missing ? <MissingNote>{missing}</MissingNote> : null}
                {shared !== undefined ? (
                  <MetaLine
                    testId="qtube-shared-at"
                    parts={[`Shared at video ${shared + 1}`]}
                  />
                ) : null}
              </>
            )}
          </Box>
        </Box>
        {playlist && playlist.videos.length ? (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 0.25,
              mt: 1,
              mx: -0.5,
            }}
          >
            {playlist.videos.slice(0, SHOWN_VIDEOS).map((video, index) => (
              <PlaylistRow
                key={`${video.name}:${video.identifier}`}
                video={video}
                app={link.app}
                number={index + 1}
                active={near}
              />
            ))}
          </Box>
        ) : null}
        {songs.length ? (
          <Box sx={{ mt: 1 }}>
            <ThemedAudioPlayer
              compact
              tracks={songs}
              listMaxHeight={SONG_LIST_HEIGHT}
            />
          </Box>
        ) : null}
      </MediaEmbedCard>
    </Box>
  );
}
