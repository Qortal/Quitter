import { useMemo, useState } from 'react';
import { Box, Skeleton } from '@mui/material';
import { LazyImage } from './LazyImage';
import { ImageViewer } from './ImageViewer';
import { PostGifEmbeds } from './PostGifEmbeds';
import { InlinePostVideo } from './InlinePostVideo';
import { AttachmentVideo } from './AttachmentVideo';
import type { PostAttachment } from '../utils/qdnAttachments';
import type { BackgroundVideoPost } from '../utils/backgroundVideos';
import { useVideoMetadata } from '../hooks/useVideoMetadata';
import {
  libraryGifResourceUrl,
  type PostLibraryGif,
} from '../utils/libraryGifs';

const QUOTE_MEDIA_WIDTH = 280;
/** Five or more pictures sit three across, as on a full post, so six show. */
const QUOTE_GRID_WIDE_WIDTH = 420;
/** Where a full post's grid drops to two across; the quote follows it. */
const QUOTE_NARROW = '@media (max-width: 1000px)';
const QUOTE_TILE_HEIGHT = 78;

type QuoteVideoRef = {
  identifier: string;
  name: string;
  service: string;
  key?: string;
  iv?: string;
  mimeType?: string;
};

/** "+3" over the last tile that fits, in one layout only. */
function MoreTiles({
  count,
  layout,
}: {
  count: number;
  layout: 'wide' | 'narrow';
}) {
  return (
    <Box
      aria-hidden
      data-testid="quoted-more"
      data-layout={layout}
      sx={{
        alignItems: 'center',
        bgcolor: 'rgba(0, 0, 0, 0.55)',
        color: '#fff',
        display: layout === 'wide' ? 'flex' : 'none',
        fontSize: 18,
        fontWeight: 700,
        inset: 0,
        justifyContent: 'center',
        pointerEvents: 'none',
        position: 'absolute',
        [QUOTE_NARROW]: { display: layout === 'wide' ? 'none' : 'flex' },
      }}
    >
      +{count}
    </Box>
  );
}

/**
 * Parent-post images, GIFs, and videos inside a reply quote.
 * Kept smaller than the media on a full post so the quote stays secondary.
 */
export function QuotedPostMedia({
  imageUrls,
  gifs,
  videos,
  attachmentVideos = [],
  groupId,
  post,
}: {
  imageUrls: string[];
  gifs: PostLibraryGif[];
  videos?: QuoteVideoRef[] | null;
  attachmentVideos?: PostAttachment[];
  groupId?: number;
  post?: BackgroundVideoPost;
}) {
  const [imageIndex, setImageIndex] = useState<number | null>(null);
  const [gifIndex, setGifIndex] = useState<number | null>(null);
  const { videosWithMetadata, isLoading } = useVideoMetadata(
    videos || undefined,
    groupId
  );

  const pictures = useMemo(
    () => imageUrls.filter((url) => url.length > 0),
    [imageUrls]
  );
  const clips = isLoading ? [] : videosWithMetadata;
  const hasVideos = Boolean(videos?.length) || attachmentVideos.length > 0;
  const hasMedia = pictures.length > 0 || gifs.length > 0 || hasVideos;

  if (!hasMedia) return null;

  const tileCount = pictures.length;
  const threeAcross = tileCount > 4;
  // Two rows show: six pictures three across, or four on a narrow screen.
  // The last tile shown counts the pictures left for the viewer.
  const shown = pictures.slice(0, threeAcross ? 6 : 4);
  const moreWide = tileCount - 6;
  const moreNarrow = tileCount - 4;

  return (
    <Box
      data-testid="quoted-media"
      data-post-attachments
      data-compact="true"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        mt: 0.75,
        maxWidth: threeAcross ? QUOTE_GRID_WIDE_WIDTH : QUOTE_MEDIA_WIDTH,
        width: '100%',
        // GIFs and videos keep the quote size beside a wider grid.
        '& > :not([data-quoted-grid])': { maxWidth: QUOTE_MEDIA_WIDTH },
        [QUOTE_NARROW]: { maxWidth: QUOTE_MEDIA_WIDTH },
      }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      {gifs.length > 0 && (
        <PostGifEmbeds compact gifs={gifs} onOpen={setGifIndex} />
      )}
      {tileCount > 0 && (
        <Box
          data-quoted-grid=""
          sx={{
            display: 'grid',
            gridTemplateColumns:
              tileCount === 1 ? '1fr' : threeAcross ? '1fr 1fr 1fr' : '1fr 1fr',
            [QUOTE_NARROW]: {
              gridTemplateColumns: tileCount === 1 ? '1fr' : '1fr 1fr',
            },
            gap: '2px',
            width: '100%',
            maxHeight: tileCount === 1 ? 168 : 156,
            borderRadius: '12px',
            overflow: 'hidden',
            border: (theme) => `1px solid ${theme.palette.divider}`,
          }}
        >
          {shown.map((url, index) => (
            <Box
              key={`image-${index}`}
              data-testid="quoted-image"
              sx={{
                height: tileCount === 1 ? 168 : QUOTE_TILE_HEIGHT,
                minHeight: 0,
                position: 'relative',
                // Two across, the fifth and sixth wait in the viewer.
                ...(index >= 4 ? { [QUOTE_NARROW]: { display: 'none' } } : {}),
              }}
            >
              <LazyImage
                src={url}
                alt={`Quoted image ${index + 1}`}
                minHeight={tileCount === 1 ? '168px' : `${QUOTE_TILE_HEIGHT}px`}
                onClick={(event) => {
                  event.stopPropagation();
                  setImageIndex(index);
                }}
              />
              {index === 5 && moreWide > 0 ? (
                <MoreTiles count={moreWide} layout="wide" />
              ) : null}
              {index === 3 && threeAcross && moreNarrow > 0 ? (
                <MoreTiles count={moreNarrow} layout="narrow" />
              ) : null}
            </Box>
          ))}
        </Box>
      )}
      {isLoading && hasVideos && (
        <Box
          data-testid="quoted-video"
          aria-label="Loading video"
          sx={{
            position: 'relative',
            width: '100%',
            aspectRatio: '16 / 9',
            maxHeight: 168,
            bgcolor: 'action.hover',
            borderRadius: '12px',
            overflow: 'hidden',
          }}
        >
          <Skeleton variant="rectangular" width="100%" height="100%" />
        </Box>
      )}
      {clips.map((video, index) => {
        const reference = video.metadata?.videoReference;
        if (!reference) return null;
        const title =
          video.metadata?.title ||
          video.metadata?.filename ||
          `Video ${index + 1}`;
        return (
          <InlinePostVideo
            key={`${reference.name}-${reference.identifier}`}
            size="quote"
            title={title}
            poster={video.metadata?.videoImage}
            filename={video.metadata?.filename}
            resource={reference}
            post={post}
            encryption={
              video.key && video.iv
                ? {
                    encryptionType: 'streamed-v1',
                    iv: video.iv,
                    key: video.key,
                    mimeType: video.mimeType || 'video/mp4',
                  }
                : undefined
            }
          />
        );
      })}
      {attachmentVideos.map((attachment) => (
        <AttachmentVideo
          key={`${attachment.name}-${attachment.identifier}`}
          size="quote"
          attachment={attachment}
          post={post}
        />
      ))}

      <ImageViewer
        open={imageIndex !== null}
        images={pictures}
        index={imageIndex ?? 0}
        authorName={post?.authorName}
        onClose={() => setImageIndex(null)}
        onIndexChange={setImageIndex}
      />
      <ImageViewer
        open={gifIndex !== null}
        images={gifs.map((gif) => libraryGifResourceUrl(gif))}
        index={gifIndex ?? 0}
        authorName={post?.authorName}
        onClose={() => setGifIndex(null)}
        onIndexChange={setGifIndex}
      />
    </Box>
  );
}
