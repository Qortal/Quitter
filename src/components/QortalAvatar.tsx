import { useEffect, useState } from 'react';
import { Avatar, type AvatarProps } from '@mui/material';
import {
  qortalAvatarUrl,
  type QortalAvatarService,
} from '../utils/mentionSearch';
import { knockOutNearBlackFromImage } from '../utils/avatarTransparency';

export const MAX_AVATAR_RETRIES = 4;

export function resolveComposerAvatarSrc(
  name?: string,
  src?: string,
  service: QortalAvatarService = 'THUMBNAIL'
): string | undefined {
  if (src) return src;
  if (name && name !== 'User') return qortalAvatarUrl(name, service);
  return undefined;
}

export function withAvatarRetry(url: string, attempt: number): string {
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}try=${attempt}`;
}

type QortalAvatarProps = AvatarProps & {
  name?: string;
  /** Prefer the original IMAGE so PNG alpha is not flattened by the thumbnail. */
  preferOriginal?: boolean;
  /** Transparent plate + knock out leftover black so chosen-name avatars sit cleanly. */
  transparentBackground?: boolean;
};

export function QortalAvatar({
  name,
  src,
  imgProps,
  preferOriginal = false,
  transparentBackground = false,
  sx,
  ...props
}: QortalAvatarProps) {
  const [service, setService] = useState<QortalAvatarService>(
    preferOriginal ? 'IMAGE' : 'THUMBNAIL'
  );
  const [attempt, setAttempt] = useState(0);
  const [knockedSrc, setKnockedSrc] = useState<string | undefined>();

  const resolved = resolveComposerAvatarSrc(
    name,
    typeof src === 'string' ? src : undefined,
    service
  );

  useEffect(() => {
    setAttempt(0);
    setService(preferOriginal ? 'IMAGE' : 'THUMBNAIL');
    setKnockedSrc(undefined);
  }, [name, src, preferOriginal]);

  const currentSrc = knockedSrc
    ? knockedSrc
    : resolved
      ? withAvatarRetry(resolved, attempt)
      : undefined;

  return (
    <Avatar
      {...props}
      src={currentSrc}
      sx={{
        bgcolor: transparentBackground ? 'transparent' : undefined,
        '& .MuiAvatar-img': {
          objectFit: transparentBackground ? 'contain' : undefined,
          backgroundColor: 'transparent',
        },
        ...sx,
      }}
      imgProps={{
        ...imgProps,
        onLoad: (event) => {
          imgProps?.onLoad?.(event);
          if (!transparentBackground || knockedSrc) return;
          const next = knockOutNearBlackFromImage(event.currentTarget);
          if (next) setKnockedSrc(next);
        },
        onError: (event) => {
          imgProps?.onError?.(event);
          if (!resolved) return;
          if (attempt < MAX_AVATAR_RETRIES) {
            const nextAttempt = attempt + 1;
            window.setTimeout(() => {
              setAttempt(nextAttempt);
            }, 500 * nextAttempt);
            return;
          }
          if (preferOriginal && service === 'IMAGE') {
            setService('THUMBNAIL');
            setAttempt(0);
          }
        },
      }}
    />
  );
}
