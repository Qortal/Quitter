import { InlinePostVideo } from './InlinePostVideo';
import type { BackgroundVideoPost } from '../utils/backgroundVideos';
import {
  attachmentThumbnailUrl,
  defaultAttachmentTitle,
  humanizeAttachmentFilename,
  type PostAttachment,
} from '../utils/qdnAttachments';
import type { VideoFrameSize } from '../utils/videoFrame';

export function AttachmentVideo({
  attachment,
  post,
  size = 'post',
}: {
  attachment: PostAttachment;
  post?: BackgroundVideoPost;
  size?: VideoFrameSize;
}) {
  const title = defaultAttachmentTitle(
    attachment.title || attachment.filename || 'Video'
  );
  return (
    <InlinePostVideo
      size={size}
      title={title}
      poster={attachmentThumbnailUrl(attachment.thumbnail)}
      filename={humanizeAttachmentFilename(attachment.filename)}
      resource={{
        name: attachment.name,
        service: attachment.service,
        identifier: attachment.identifier,
      }}
      post={post}
      encryption={
        attachment.key && attachment.iv
          ? {
              encryptionType: 'streamed-v1',
              iv: attachment.iv,
              key: attachment.key,
              mimeType: attachment.mimeType || 'video/mp4',
            }
          : undefined
      }
    />
  );
}
