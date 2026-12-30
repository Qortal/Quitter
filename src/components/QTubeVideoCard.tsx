import { useMemo, useRef } from 'react';
import { Box, Button } from '@mui/material';
import { styled } from '@mui/material/styles';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import qtubeLogo from '../assets/images/qtube.webp';
import { categories } from '../constants/Categories';
import { useIntersectionObserver } from '../hooks/useIntersectionObserver';
import type { VideoMetadataDocument } from '../hooks/useVideoMetadata';
import { openQortalAppOrWebsite } from '../utils/qortalAppMetadata';
import { qtubeAppOf } from '../utils/qtubeApps';
import { buildQTubeAppLink } from '../utils/qtubeLinks';
import { formatVideoDuration } from '../utils/qtubeStats';
import { formatStartTime, readQTubeStartTime } from '../utils/qtubeShareLinks';
import { readQTubeVideoDoc } from '../utils/qtubeShareData';
import type {
  BackgroundVideoEncryption,
  BackgroundVideoPost,
} from '../utils/backgroundVideos';
import { InlinePostVideo } from './InlinePostVideo';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';
import { tqc1Subjects } from '../utils/tqc1';
import { usePostThreadSubject } from '../hooks/usePostThread';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { QTUBE_RED, QTubeReactions } from './qtube/QTubeReactions';
import { QTubeTitleCard } from './qtube/QTubeTitleCard';
import { showFailure } from '../utils/showFailure';

/** A video file not published yet, played from this device. */
export const LocalVideo = styled('video')({
  display: 'block',
  width: '100%',
  maxHeight: 'min(70vh, 520px)',
  background: '#000',
});

/** Q-Tube's category for films: their video links get the film card. */
const FILMS = 1;

type QTubeVideoCardProps = {
  channel: string;
  metadataIdentifier: string;
  metadata: VideoMetadataDocument;
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** In the composer: show the card as it will be, without its buttons. */
  preview?: boolean;
  /** A video being uploaded with the post, played from this device. */
  localVideoSrc?: string;
  /**
   * The link as it was posted, `?t=` and all: Watch opens it, and the video
   * starts where it says.
   */
  link?: string;
};

/**
 * A linked Q-Tube video shown as a card: the player, title, channel,
 * description, Q-Tube likes and SuperLikes, and a button to watch it there.
 * A film (Q-Tube's Movies) gets the film card, poster and all. The composer
 * shows it as a preview: the counts as they stand (none for a video not
 * published yet) and nothing to press.
 */
export function QTubeVideoCard(props: QTubeVideoCardProps) {
  const { channel, metadataIdentifier, metadata, localVideoSrc } = props;
  const isFilm =
    Number(metadata.category) === FILMS &&
    Boolean(metadataIdentifier) &&
    !localVideoSrc &&
    Boolean(metadata.videoReference);
  const known = useMemo(
    () =>
      isFilm
        ? readQTubeVideoDoc(metadata as unknown as Record<string, unknown>)
        : null,
    [isFilm, metadata]
  );
  if (isFilm && known && metadata.videoReference) {
    const url =
      props.link ||
      buildQTubeAppLink({
        name: channel,
        identifier: metadataIdentifier,
        service: 'DOCUMENT',
      });
    return (
      <QTubeTitleCard
        link={{
          kind: 'film',
          app: qtubeAppOf(url),
          url,
          name: channel,
          identifier: metadataIdentifier,
        }}
        known={known}
        playback={{
          resource: metadata.videoReference,
          poster: metadata.videoImage,
          filename: metadata.filename,
          encryption: props.encryption,
          post: props.post,
          startAt: readQTubeStartTime(props.link),
        }}
        onDismiss={props.onDismiss}
        dismissLabel={props.dismissLabel}
        preview={props.preview}
      />
    );
  }
  return <QTubeVideoCardBody {...props} />;
}

function QTubeVideoCardBody({
  channel,
  metadataIdentifier,
  metadata,
  encryption,
  post,
  onDismiss,
  dismissLabel,
  preview = false,
  localVideoSrc,
  link,
}: QTubeVideoCardProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const visible = useIntersectionObserver(rootRef, {
    rootMargin: '200px',
    triggerOnce: true,
  });

  const title = metadata.title || metadata.filename || 'Q-Tube video';
  const category = categories.find((item) => item.id === metadata.category);
  const duration = formatVideoDuration(metadata.duration);
  // Opened exactly as it was posted, with everything after its `?`.
  const appLink =
    link ||
    buildQTubeAppLink({
      name: channel,
      identifier: metadataIdentifier,
      service: 'DOCUMENT',
    });
  const app = qtubeAppOf(appLink);
  const startAt = readQTubeStartTime(link);
  // The post carries the video's conversation: its row shows the comments,
  // likes and SuperLikes, so the card leaves them out.
  const carried =
    usePostThreadSubject() ===
    tqc1Subjects.qdn('DOCUMENT', channel, metadataIdentifier);

  // Its comment thread: Torq Standard comments, with Q-Tube's own.
  const commentsTarget = useMemo<Tqc1CommentsTarget>(
    () => ({
      subject: tqc1Subjects.qdn('DOCUMENT', channel, metadataIdentifier),
      subjectPublisher: channel,
      title,
      older: { app: 'Q-Tube', metadataIdentifier, channel },
    }),
    [channel, metadataIdentifier, title]
  );

  const openQTube = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (preview) return;
    void openQortalAppOrWebsite(appLink).catch((error: unknown) => {
      showFailure(error, `Couldn't open ${app}. Try again.`, 'Open app');
    });
  };

  return (
    <Box ref={rootRef} sx={{ width: '100%' }}>
      <MediaEmbedCard
        testId="qtube-video-card"
        brand={app}
        brandIcon={
          <Box
            component="img"
            src={qtubeLogo}
            alt=""
            aria-hidden
            sx={{ display: 'block', height: 20, width: 'auto' }}
          />
        }
        accent={QTUBE_RED}
        kicker={category?.name}
        onDismiss={onDismiss}
        dismissLabel={dismissLabel}
        media={
          localVideoSrc ? (
            <LocalVideo
              src={localVideoSrc}
              poster={metadata.videoImage}
              controls
              playsInline
              preload="metadata"
              aria-label={title}
            />
          ) : (
            <InlinePostVideo
              hideCaption
              size="embed"
              title={title}
              poster={metadata.videoImage}
              filename={metadata.filename}
              resource={metadata.videoReference}
              encryption={encryption}
              post={post}
              badge={duration || undefined}
              startAt={startAt}
            />
          )
        }
        footer={
          // One row, even on a phone: the pills give way before Watch wraps.
          <Box
            sx={{
              alignItems: 'center',
              display: 'flex',
              flex: '1 1 100%',
              gap: 1.5,
              minWidth: 0,
              '@container (max-width: 420px)': { gap: 0.75 },
            }}
          >
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                flex: '1 1 auto',
                gap: 0.75,
                minWidth: 0,
                '@container (max-width: 420px)': { gap: 0.5 },
              }}
            >
              {metadataIdentifier ? (
                <Tqc1CommentsButton
                  target={commentsTarget}
                  accent={QTUBE_RED}
                  disabled={preview}
                  active={visible}
                />
              ) : null}
              {carried ? null : (
                <QTubeReactions
                  channel={channel}
                  metadataIdentifier={metadataIdentifier}
                  title={title}
                  preview={preview}
                  visible={visible}
                />
              )}
            </Box>
            <Button
              aria-label={`Watch on ${app}`}
              onClick={openQTube}
              disabled={preview}
              variant="contained"
              endIcon={
                <OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />
              }
              sx={{
                borderRadius: '10px',
                flexShrink: 0,
                fontSize: 13,
                fontWeight: 700,
                minHeight: 36,
                ml: 'auto',
                px: 1.75,
                textTransform: 'none',
                whiteSpace: 'nowrap',
                '&.Mui-disabled img': { opacity: 0.5 },
                '@container (max-width: 420px)': {
                  fontSize: 12.5,
                  px: 0.9,
                  '& .MuiButton-endIcon': { ml: 0.5 },
                },
              }}
            >
              {/* The logo stands in for the name, as in the header above. The
                  new Q-Tube's test name is written out. */}
              {app === 'Q-Tube' ? 'Watch on' : `Watch on ${app}`}
              {app === 'Q-Tube' ? (
                <Box
                  component="img"
                  src={qtubeLogo}
                  alt=""
                  aria-hidden
                  sx={{
                    display: 'block',
                    height: 18,
                    ml: 0.75,
                    width: 'auto',
                    '@container (max-width: 420px)': { height: 16, ml: 0.4 },
                  }}
                />
              ) : null}
            </Button>
          </Box>
        }
      >
        <MediaEmbedText
          title={title}
          byline={
            <>
              <QortalAvatar
                name={channel}
                sx={{ width: 18, height: 18, fontSize: 10 }}
              />
              <Box
                component="span"
                sx={{ color: 'text.primary', fontWeight: 600 }}
              >
                <QortalDisplayName name={channel} />
              </Box>
              {startAt ? (
                <Box
                  component="span"
                  data-testid="qtube-start"
                  sx={{ '&::before': { content: '"·"', mr: 0.75 } }}
                >
                  {`Starts at ${formatStartTime(startAt)}`}
                </Box>
              ) : null}
            </>
          }
          description={metadata.fullDescription?.trim()}
          expandable
        />
      </MediaEmbedCard>
    </Box>
  );
}
