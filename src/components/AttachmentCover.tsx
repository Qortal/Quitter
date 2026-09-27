import { useEffect, useState, type ReactNode } from 'react';
import {
  attachmentThumbnailUrl,
  type AttachmentThumbnail,
} from '../utils/qdnAttachments';

export function AttachmentCover({
  thumbnail,
  fallback,
}: {
  thumbnail?: AttachmentThumbnail | null;
  fallback: ReactNode;
}) {
  const [asyncLoad, setAsyncLoad] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setAsyncLoad(true);
    setFailed(false);
  }, [thumbnail?.name, thumbnail?.service, thumbnail?.identifier]);

  const src =
    !failed && thumbnail
      ? attachmentThumbnailUrl(thumbnail, { async: asyncLoad })
      : undefined;

  if (!src) return <>{fallback}</>;

  return (
    <img
      src={src}
      alt=""
      onError={() => {
        if (asyncLoad) {
          setAsyncLoad(false);
          return;
        }
        setFailed(true);
      }}
      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
    />
  );
}
