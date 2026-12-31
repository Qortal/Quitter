import {
  Box,
  CircularProgress,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import type { VideoMetadataDocument } from '../hooks/useVideoMetadata';
import type { VideoMetadata } from './VideoMetadataDialog';
import { stripHtmlTags } from '../utils/postQdn';
import { InlinePostVideo } from './InlinePostVideo';
import { LocalVideo, QTubeVideoCard } from './QTubeVideoCard';
import { PostThreadContext } from '../hooks/usePostThread';
import { tqc1Subjects } from '../utils/tqc1';

export type VideoDisplayChoice = 'card' | 'video';

const LINKED_REMOVE_LABEL = 'Remove the video. Its link stays in your text.';
const UPLOAD_REMOVE_LABEL = 'Remove the video';

/** What the card shows for a video still to be uploaded with the post. */
export function uploadPreviewMetadata(
  metadata: VideoMetadata,
  channel: string,
  file: File
): VideoMetadataDocument {
  return {
    title: metadata.title,
    version: 1,
    htmlDescription: metadata.description || '',
    // As the published document will have it, so the card reads the same.
    fullDescription: stripHtmlTags(metadata.description || ''),
    videoImage: metadata.videoImage,
    videoReference: { name: channel, identifier: '', service: 'VIDEO' },
    extracts: metadata.extracts,
    category: metadata.category,
    subcategory: metadata.subcategory,
    videoType: file.type,
    filename: file.name,
    fileSize: file.size,
    duration: metadata.duration ?? 0,
  };
}

/**
 * A video in the composer, shown as the post will show it: the Q-Tube card
 * (title, channel, description, likes and SuperLikes) or just the player,
 * with the choice between them on top.
 */
export function ComposerVideoEmbed({
  display,
  canShowCard,
  onDisplayChange,
  onRemove,
  channel,
  metadataIdentifier,
  metadata,
  localVideoSrc,
  link,
}: {
  display: VideoDisplayChoice;
  /** Only a public Q-Tube video can be a card; a group's stays the player. */
  canShowCard: boolean;
  onDisplayChange: (display: VideoDisplayChoice) => void;
  onRemove: () => void;
  channel: string;
  /** Empty for a video not published yet. */
  metadataIdentifier: string;
  /** Null while a linked video's details load. */
  metadata: VideoMetadataDocument | null;
  /** A video being uploaded with the post, played from this device. */
  localVideoSrc?: string;
  /** The Q-Tube link as pasted, `?t=` and all. */
  link?: string;
}) {
  const shown = canShowCard ? display : 'video';
  const removeLabel = localVideoSrc ? UPLOAD_REMOVE_LABEL : LINKED_REMOVE_LABEL;
  const title = metadata?.title || metadata?.filename || 'Video';

  const removeButton = (
    <Tooltip arrow placement="top" title={removeLabel}>
      <IconButton
        size="small"
        aria-label={removeLabel}
        data-close-x="solid"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        sx={{
          position: 'absolute',
          zIndex: 2,
          top: 8,
          right: 8,
          bgcolor: 'rgba(0, 0, 0, 0.75)',
          color: '#fff',
          '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.9)' },
        }}
      >
        <CloseIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );

  return (
    <Box
      data-testid="composer-video"
      sx={{ mt: 1, width: '100%', minWidth: 0 }}
    >
      {canShowCard ? (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={shown}
          aria-label="How the video shows in the post"
          onChange={(_, value: VideoDisplayChoice | null) => {
            if (value) onDisplayChange(value);
          }}
          sx={{
            '& .MuiToggleButton-root': {
              px: 1.5,
              py: 0.4,
              fontSize: 13,
              fontWeight: 650,
              textTransform: 'none',
            },
          }}
        >
          <ToggleButton value="card">With comments &amp; likes</ToggleButton>
          <ToggleButton value="video">Just the video</ToggleButton>
        </ToggleButtonGroup>
      ) : null}
      {canShowCard ? (
        <Typography
          data-testid="composer-video-hint"
          variant="body2"
          color="text.secondary"
          sx={{ fontSize: 13, mt: 0.5 }}
        >
          {shown === 'card'
            ? 'Its comments, likes and SuperLikes come with your post, and replies here show on Q-Tube too.'
            : 'The video plays in your post. Its comments stay on Q-Tube.'}
        </Typography>
      ) : null}
      {!metadata ? (
        <Box
          aria-label="Loading video"
          sx={{
            position: 'relative',
            mt: 1,
            aspectRatio: '16 / 9',
            maxWidth: 600,
            borderRadius: '14px',
            bgcolor: 'action.hover',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <CircularProgress size={28} />
          {removeButton}
        </Box>
      ) : shown === 'card' ? (
        // As in the post: its row shows the comments and likes, not the card.
        <PostThreadContext.Provider
          value={tqc1Subjects.qdn('DOCUMENT', channel, metadataIdentifier)}
        >
          <QTubeVideoCard
            preview
            channel={channel}
            metadataIdentifier={metadataIdentifier}
            metadata={metadata}
            localVideoSrc={localVideoSrc}
            onDismiss={onRemove}
            dismissLabel={removeLabel}
            link={link}
          />
        </PostThreadContext.Provider>
      ) : (
        <Box
          sx={{
            position: 'relative',
            mt: 1,
            maxWidth: 600,
            borderRadius: '14px',
            overflow: 'hidden',
          }}
        >
          {localVideoSrc ? (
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
              title={title}
              poster={metadata.videoImage}
              filename={metadata.filename}
              resource={metadata.videoReference}
            />
          )}
          {removeButton}
        </Box>
      )}
    </Box>
  );
}
