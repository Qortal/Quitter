import { useMemo, useState } from 'react';
import { Box, useTheme } from '@mui/material';
import { MediaEmbedCard, MediaEmbedText } from './MediaEmbedCard';
import { AppIcon, Byline, OpenButton } from './qappCardParts';
import { withQuietBoundary } from './RenderBoundary';
import {
  attachmentThumbnailUrl,
  decodeLinkPart,
  type AttachmentThumbnail,
} from '../utils/qdnAttachments';
import type { Tqe1Card, Tqe1EmbedCard } from '../utils/tqe1';

/**
 * The card an app's Torq Standard embed manifest (tqe1) describes for one of
 * its links: the picture, the text, the item's comments, and Open. Every
 * value comes from another app, so all of it is shown as plain text.
 */

/** Kinds with a square picture: cover art, a face, a product. The rest are 16:9. */
const SQUARE_KINDS: ReadonlySet<Tqe1Card['kind']> = new Set([
  'audio',
  'profile',
  'product',
]);
/** Kinds whose length is shown. */
const TIMED_KINDS: ReadonlySet<Tqe1Card['kind']> = new Set(['video', 'audio']);

/** 75 -> 1:15, 3725 -> 1:02:05. */
function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(total % 60)}`
    : `${minutes}:${pad(total % 60)}`;
}

/** The QDN picture of `qortal://IMAGE|THUMBNAIL/{name}/{identifier}`. */
function qdnPicture(image: string): AttachmentThumbnail | null {
  const m = /^qortal:\/\/(IMAGE|THUMBNAIL)\/([^/?#]+)\/([^/?#]+)/.exec(image);
  if (!m) return null;
  const name = decodeLinkPart(m[2]).trim();
  const identifier = decodeLinkPart(m[3]).trim();
  return name && identifier
    ? { service: m[1] as AttachmentThumbnail['service'], name, identifier }
    : null;
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const tagSx = {
  position: 'absolute',
  px: 0.875,
  py: 0.375,
  borderRadius: '6px',
  bgcolor: 'rgba(0, 0, 0, 0.72)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: '0.01em',
  lineHeight: 1.2,
  pointerEvents: 'none',
} as const;

const coverSx = {
  display: 'block',
  height: '100%',
  objectFit: 'cover',
  width: '100%',
} as const;

/**
 * The picture, cropped to fill: 16:9, or a square on a blurred copy of
 * itself. A QDN picture is asked for at once, then waited for, as
 * attachment covers are; one that never comes calls onFailed.
 */
function CardPicture({
  image,
  kind,
  badge,
  duration,
  onFailed,
}: {
  image: string;
  kind: Tqe1Card['kind'];
  badge: string | null;
  duration: number | null;
  onFailed: () => void;
}) {
  const resource = useMemo(() => qdnPicture(image), [image]);
  const [waitForNode, setWaitForNode] = useState(false);
  const src = resource
    ? attachmentThumbnailUrl(resource, { async: !waitForNode })
    : image;
  const square = SQUARE_KINDS.has(kind);
  const picture = (
    <Box
      component="img"
      src={src}
      alt=""
      onError={() => {
        if (resource && !waitForNode) setWaitForNode(true);
        else onFailed();
      }}
      sx={coverSx}
    />
  );
  return (
    <Box
      data-testid="standard-embed-picture"
      sx={{
        overflow: 'hidden',
        position: 'relative',
        ...(square
          ? { display: 'flex', justifyContent: 'center', p: 2 }
          : { aspectRatio: '16 / 9' }),
      }}
    >
      {square ? (
        <>
          <Box
            component="img"
            src={src}
            alt=""
            aria-hidden
            sx={{
              ...coverSx,
              filter: 'blur(22px) brightness(0.6) saturate(1.2)',
              inset: 0,
              position: 'absolute',
              transform: 'scale(1.2)',
            }}
          />
          <Box
            sx={{
              aspectRatio: '1 / 1',
              borderRadius: kind === 'profile' ? '50%' : '12px',
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
              overflow: 'hidden',
              position: 'relative',
              width: 'min(100%, 240px)',
            }}
          >
            {picture}
          </Box>
        </>
      ) : (
        picture
      )}
      {badge ? (
        <Box component="span" sx={{ ...tagSx, left: 10, top: 10 }}>
          {badge}
        </Box>
      ) : null}
      {duration ? (
        <Box component="span" sx={{ ...tagSx, bottom: 10, right: 10 }}>
          {formatDuration(duration)}
        </Box>
      ) : null}
    </Box>
  );
}

function StandardEmbedCardContent({
  embed,
  onDismiss,
}: {
  embed: Tqe1EmbedCard;
  onDismiss?: () => void;
}) {
  const theme = useTheme();
  const { card, appName, link, publisher, comments } = embed;
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const picture =
    card.image &&
    card.image !== failedImage &&
    (card.image.startsWith('data:') || qdnPicture(card.image))
      ? card.image
      : null;
  const duration = TIMED_KINDS.has(card.kind) ? card.duration : null;
  // Without a picture, the length and the badge go under the title.
  const extras = picture
    ? []
    : [duration ? formatDuration(duration) : '', card.badge || ''].filter(
        Boolean
      );
  const byline =
    card.author && publisher && sameName(card.author, publisher) ? (
      <Byline name={publisher} extra={extras} />
    ) : (
      [card.author, ...extras].filter(Boolean).join(' · ') || undefined
    );

  return (
    <MediaEmbedCard
      testId="standard-embed-card"
      brand={appName}
      brandIcon={<AppIcon name={appName} />}
      accent={theme.palette.primary.main}
      kicker={card.kicker || undefined}
      onDismiss={onDismiss}
      media={
        picture ? (
          <CardPicture
            key={picture}
            image={picture}
            kind={card.kind}
            badge={card.badge}
            duration={duration}
            onFailed={() => setFailedImage(picture)}
          />
        ) : undefined
      }
      footer={<OpenButton url={link} label={`Open in ${appName}`} />}
      comments={comments}
    >
      <MediaEmbedText
        title={card.title || appName}
        byline={byline}
        description={card.text || undefined}
      />
    </MediaEmbedCard>
  );
}

// One that breaks hides itself, not the post around it.
export const StandardEmbedCard = withQuietBoundary(
  StandardEmbedCardContent,
  'StandardEmbedCard'
);
