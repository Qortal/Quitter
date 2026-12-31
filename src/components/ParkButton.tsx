import { Button, IconButton, Tooltip } from '@mui/material';
import PictureInPictureAltOutlinedIcon from '@mui/icons-material/PictureInPictureAltOutlined';
import { useSetAtom } from 'jotai';
import { backgroundVideosAtom } from '../state/global/backgroundVideos';
import { parkAttachment } from '../utils/backgroundVideos';
import {
  attachmentKind,
  attachmentThumbnailUrl,
  defaultAttachmentTitle,
  type PostAttachment,
} from '../utils/qdnAttachments';

export const PARK_LABEL = 'Keep fetching in the side panel';

/** Move a file that is still fetching from QDN onto the side panel. */
export function useParkAttachment() {
  const setParked = useSetAtom(backgroundVideosAtom);
  return (attachment: PostAttachment) => {
    setParked((current) =>
      parkAttachment(
        current,
        attachment,
        attachmentKind(attachment),
        defaultAttachmentTitle(
          attachment.title || attachment.filename || 'File'
        ),
        attachmentThumbnailUrl(attachment.thumbnail) || undefined
      )
    );
  };
}

export function ParkButton({
  onClick,
  variant = 'icon',
  size = 'small',
}: {
  onClick: () => void;
  /** A labelled button for dialog footers; an icon everywhere else. */
  variant?: 'icon' | 'text';
  size?: 'small' | 'medium';
}) {
  if (variant === 'text') {
    return (
      <Button
        size={size}
        startIcon={<PictureInPictureAltOutlinedIcon />}
        onClick={onClick}
      >
        {PARK_LABEL}
      </Button>
    );
  }
  return (
    <Tooltip title={PARK_LABEL}>
      <IconButton size={size} aria-label={PARK_LABEL} onClick={onClick}>
        <PictureInPictureAltOutlinedIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}
