import { useMemo, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { InlinePostVideo } from '../InlinePostVideo';
import { EmbedDescription, MediaEmbedCard } from '../MediaEmbedCard';
import { QortalAvatar } from '../QortalAvatar';
import { QortalDisplayName } from '../QortalDisplayName';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from '../tqc1/Tqc1CommentsButton';
import { QTubeReactions } from './QTubeReactions';
import {
  CardTitle,
  DetailsSkeleton,
  FooterRow,
  FooterStart,
  MetaLine,
  MissingNote,
  OpenAppButton,
  Poster,
  RatingLine,
  appBrand,
  countOf,
  useLoaded,
  useLoadedValue,
  useNearScreen,
} from './QTubeCardParts';
import {
  formatStartTime,
  qtubeShareSubject,
  titleRatingRef,
  type QTubeShareApp,
  type QTubeShareLink,
} from '../../utils/qtubeShareLinks';
import {
  genreName,
  loadQTubePlaylist,
  loadQTubeVideoDoc,
  loadTitleRating,
  playlistVideoDoc,
  type Loaded,
  type QTubeVideoDoc,
} from '../../utils/qtubeShareData';
import { formatSubscreenRuntime } from '../../utils/subscreenLinks';
import { usePostThreadSubject } from '../../hooks/usePostThread';
import type {
  BackgroundVideoEncryption,
  BackgroundVideoPost,
} from '../../utils/backgroundVideos';

export type QTubeTitleLink = Extract<
  QTubeShareLink,
  { kind: 'film' | 'series' | 'tv-series' }
>;

/** A title this card can play here: the file, and how to play it. */
export interface QTubeTitlePlayback {
  resource: { name: string; service: string; identifier: string };
  poster?: string;
  filename?: string;
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  /** Seconds to start at: a shared link's `?t=`. */
  startAt?: number;
}

/** What the card shows, whichever kind of title it is. */
interface TitleDetails {
  title: string;
  description: string;
  poster?: string;
  /** Genre, length, quality, episodes: what is known of them. */
  meta: string[];
  kicker: string;
  /** The film's own file, when it has one. */
  videoReference?: QTubeVideoDoc['videoReference'];
  filename?: string;
  episodes?: Array<{ name: string; service: string; identifier: string }>;
}

function formatQuality(quality?: number): string {
  if (!quality) return '';
  if (quality >= 2160) return '4K';
  return `${Math.round(quality)}p`;
}

function filmDetails(doc: QTubeVideoDoc): TitleDetails {
  return {
    title: doc.title,
    description: doc.description,
    poster: doc.poster,
    meta: [
      genreName(1, doc.subcategory),
      formatSubscreenRuntime(doc.duration),
      formatQuality(doc.quality),
    ].filter(Boolean),
    kicker: 'Film',
    videoReference: doc.videoReference,
    filename: doc.filename,
  };
}

/** The app's name in "TV series on …". */
function onApp(app: QTubeShareApp) {
  return app === 'Subscreen' ? 'Subscreen' : 'Q-Tube';
}

/**
 * A film, a series or collection, or a TV series put together from several
 * publications: a tall poster beside its title, what it is, Subscreen's
 * rating and its description; its comments, and for a film Q-Tube's likes
 * and SuperLikes; and a button that opens the link as it was posted.
 */
export function QTubeTitleCard({
  link,
  known,
  playback,
  openUrl,
  openApp,
  onDismiss,
  dismissLabel,
  preview = false,
}: {
  link: QTubeTitleLink;
  /** A film's document, when it is already read (a Q-Tube video link). */
  known?: QTubeVideoDoc;
  /** Play it here: a video link's file, or an older post's attached video. */
  playback?: QTubeTitlePlayback;
  /** The link the button opens, when it isn't `link.url`. */
  openUrl?: string;
  /** The app that link opens, when it isn't `link.app`. */
  openApp?: QTubeShareApp;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** In the composer: as it will be, nothing to press. */
  preview?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const near = useNearScreen(rootRef);
  const [playing, setPlaying] = useState(false);

  const linkKey = `${link.kind}\u0000${link.url}`;
  const details = useLoaded<TitleDetails>(
    linkKey,
    near && !known,
    async (): Promise<Loaded<TitleDetails>> => {
      if (link.kind === 'film') {
        const loaded = await loadQTubeVideoDoc(link.name, link.identifier);
        return loaded.status === 'ok'
          ? { status: 'ok', data: filmDetails(loaded.data) }
          : loaded;
      }
      if (link.kind === 'series') {
        const loaded = await loadQTubePlaylist(link.name, link.identifier);
        if (loaded.status !== 'ok') return loaded;
        const playlist = loaded.data;
        const isSeries = playlist.category === 2 || !playlist.category;
        return {
          status: 'ok',
          data: {
            title: playlist.title,
            description: playlist.description,
            poster: playlist.image,
            meta: [
              playlist.videos.length
                ? countOf(playlist.videos.length, 'episode', 'episodes')
                : '',
              genreName(playlist.category, playlist.subcategory),
            ].filter(Boolean),
            kicker: isSeries ? 'Series' : 'Collection',
            episodes: playlist.videos,
          },
        };
      }
      // A TV series isn't a resource: only its poster's holder is read.
      const from = link.from;
      let poster: string | undefined;
      if (from?.service === 'PLAYLIST') {
        const loaded = await loadQTubePlaylist(from.name, from.identifier);
        if (loaded.status === 'ok') poster = loaded.data.image;
      } else if (from?.service === 'DOCUMENT') {
        const loaded = await loadQTubeVideoDoc(from.name, from.identifier);
        if (loaded.status === 'ok') poster = loaded.data.poster;
      }
      return {
        status: 'ok',
        data: {
          title: link.title || `TV series on ${onApp(link.app)}`,
          description: '',
          poster,
          meta: ['TV series'],
          kicker: 'TV series',
        },
      };
    }
  );
  const shown: Loaded<TitleDetails> | null = known
    ? { status: 'ok', data: filmDetails(known) }
    : details;
  const data = shown?.status === 'ok' ? shown.data : null;

  const rating = useLoadedValue(`rating\u0000${linkKey}`, near, () =>
    loadTitleRating(titleRatingRef(link))
  );

  // The episode a series link was shared at (`?episode=` counts from 0).
  const episodeIndex = link.kind === 'series' ? link.episode : undefined;
  const episodeRef =
    episodeIndex !== undefined ? data?.episodes?.[episodeIndex] : undefined;
  const episode = useLoaded(
    `episode\u0000${linkKey}\u0000${episodeIndex}`,
    near && Boolean(episodeRef),
    () =>
      episodeRef
        ? playlistVideoDoc(episodeRef)
        : Promise.resolve({ status: 'missing' } as const)
  );
  const episodeTitle = episode?.status === 'ok' ? episode.data.title : '';
  const sharedEpisode =
    link.kind === 'tv-series'
      ? link.episode
      : episodeRef
        ? episodeIndex
        : undefined;

  const brand = appBrand(link.app);
  const title = data?.title || '';
  const subject = qtubeShareSubject(link);
  const subjectText = subject?.subject || '';
  const subjectOwner = subject?.publisher ?? null;
  const filmId = link.kind === 'film' ? link.identifier : '';
  // The post carries the film's conversation: its row shows the comments,
  // likes and SuperLikes, so the card leaves them out.
  const threadSubject = usePostThreadSubject();
  const carried = Boolean(subjectText) && threadSubject === subjectText;
  const comments = useMemo<Tqc1CommentsTarget | null>(
    () =>
      subjectText
        ? {
            subject: subjectText,
            subjectPublisher: subjectOwner,
            title: title || undefined,
            // A film is a Q-Tube video: its comments there count too.
            ...(filmId
              ? {
                  older: {
                    app: 'Q-Tube' as const,
                    metadataIdentifier: filmId,
                    // The film's publisher: its SuperLikes are paid to them.
                    channel: subjectOwner ?? undefined,
                  },
                }
              : {}),
          }
        : null,
    [filmId, subjectOwner, subjectText, title]
  );

  // What plays here: a video link's file, else the film's own.
  const playable: QTubeTitlePlayback | null =
    playback ??
    (link.kind === 'film' && data?.videoReference
      ? {
          resource: data.videoReference,
          poster: data.poster,
          filename: data.filename,
        }
      : null);
  const canPlay = Boolean(playable) && !preview;

  const missing =
    shown?.status === 'missing'
      ? link.kind === 'film'
        ? 'This film was removed, or it isn’t on QDN.'
        : 'This series was removed, or it isn’t on QDN.'
      : shown?.status === 'error'
        ? 'Couldn’t load this title. Your node may not have it yet.'
        : '';

  const startAt = playable?.startAt;
  const media =
    playing && playable ? (
      <InlinePostVideo
        hideCaption
        size="embed"
        title={title || 'Video'}
        poster={playable.poster || data?.poster}
        filename={playable.filename}
        resource={playable.resource}
        encryption={playable.encryption}
        post={playable.post}
        playRequest={1}
        startAt={startAt}
      />
    ) : undefined;

  const loading = !shown;
  const byline =
    link.kind === 'tv-series' ? null : (
      <>
        <QortalAvatar
          name={link.name}
          sx={{ width: 18, height: 18, fontSize: 10 }}
        />
        <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
          <QortalDisplayName name={link.name} />
        </Box>
      </>
    );

  return (
    <Box ref={rootRef} sx={{ width: '100%' }} data-testid="qtube-title-card">
      <MediaEmbedCard
        testId={`qtube-${link.kind}-card`}
        brand={brand.brand}
        brandIcon={brand.icon}
        accent={brand.accent}
        kicker={data?.kicker}
        onDismiss={onDismiss}
        dismissLabel={dismissLabel}
        media={media}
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
              {link.kind === 'film' && shown?.status !== 'missing' && !carried ? (
                <QTubeReactions
                  channel={link.name}
                  metadataIdentifier={link.identifier}
                  title={title || 'this film'}
                  preview={preview}
                  visible={near}
                />
              ) : null}
            </FooterStart>
            <OpenAppButton
              url={openUrl || link.url}
              app={openApp || link.app}
              label={
                (openApp || link.app) === 'Subscreen'
                  ? 'Watch in Subscreen'
                  : 'Watch on'
              }
              disabled={preview}
            />
          </FooterRow>
        }
      >
        <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0 }}>
          {playing ? null : (
            <Poster
              src={data?.poster || playable?.poster}
              alt={title || brand.brand}
              accent={brand.accent}
              loading={loading}
              onPlay={canPlay ? () => setPlaying(true) : undefined}
              playLabel={title ? `Play ${title}` : 'Play'}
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
            {loading ? (
              <DetailsSkeleton />
            ) : missing ? (
              <>
                {byline ? <MetaLine parts={[byline]} /> : null}
                <MissingNote>{missing}</MissingNote>
              </>
            ) : (
              <>
                <CardTitle>{title}</CardTitle>
                <MetaLine
                  testId="qtube-title-meta"
                  parts={[byline, ...(data?.meta ?? [])]}
                />
                <RatingLine rating={rating} />
                {startAt ? (
                  <MetaLine
                    testId="qtube-start"
                    parts={[`Starts at ${formatStartTime(startAt)}`]}
                  />
                ) : null}
                {sharedEpisode !== undefined ? (
                  <MetaLine
                    testId="qtube-episode"
                    parts={[
                      `Shared at episode ${sharedEpisode + 1}`,
                      episodeTitle,
                    ]}
                  />
                ) : null}
                {data?.description ? (
                  <EmbedDescription
                    description={data.description}
                    linkDescription={false}
                    expandable
                  />
                ) : null}
              </>
            )}
          </Box>
        </Box>
      </MediaEmbedCard>
    </Box>
  );
}
