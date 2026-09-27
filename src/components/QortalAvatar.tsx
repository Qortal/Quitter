import { useEffect, useMemo, useState } from 'react';
import { Avatar, type AvatarProps } from '@mui/material';
import {
  qortalAvatarUrl,
  type QortalAvatarService,
} from '../utils/mentionSearch';
import { knockOutNearBlackFromImage } from '../utils/avatarTransparency';
import {
  rememberLoadedAvatar,
  useLoadedAvatar,
} from '../utils/loadedAvatar';

export type AvatarFetchStep = {
  service: QortalAvatarService;
  async: boolean;
};

export function resolveComposerAvatarSrc(
  name?: string,
  src?: string,
  service: QortalAvatarService = 'THUMBNAIL'
): string | undefined {
  if (src) return src;
  if (name && name !== 'User') return qortalAvatarUrl(name, service);
  return undefined;
}

export function avatarFetchSteps(preferOriginal = false): AvatarFetchStep[] {
  const steps: AvatarFetchStep[] = [
    { service: 'THUMBNAIL', async: true },
    { service: 'THUMBNAIL', async: false },
  ];
  if (preferOriginal) {
    steps.push(
      { service: 'IMAGE', async: false },
      { service: 'IMAGE', async: true }
    );
  }
  return steps;
}

export function avatarSrcForStep(
  name: string | undefined,
  src: string | undefined,
  step: AvatarFetchStep
): string | undefined {
  if (src) return src;
  if (!name || name === 'User') return undefined;
  return qortalAvatarUrl(name, step.service, { async: step.async });
}

type QortalAvatarProps = AvatarProps & {
  name?: string;
  /** After thumbnails fail, also try the original IMAGE. */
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
  const steps = useMemo(
    () => avatarFetchSteps(preferOriginal),
    [preferOriginal]
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [knockedSrc, setKnockedSrc] = useState<string | undefined>();
  const cachedSrc = useLoadedAvatar(name);

  useEffect(() => {
    setStepIndex(0);
    setKnockedSrc(undefined);
  }, [name, src, preferOriginal]);

  const resolved = avatarSrcForStep(
    name,
    typeof src === 'string' ? src : undefined,
    steps[Math.min(stepIndex, steps.length - 1)]
  );

  const currentSrc = knockedSrc || cachedSrc || resolved;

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
          rememberLoadedAvatar(name, event.currentTarget.currentSrc);
          if (!transparentBackground || knockedSrc) return;
          const next = knockOutNearBlackFromImage(event.currentTarget);
          if (next) setKnockedSrc(next);
        },
        onError: (event) => {
          imgProps?.onError?.(event);
          if (typeof src === 'string' || !resolved) return;
          if (stepIndex + 1 >= steps.length) return;
          window.setTimeout(() => {
            setStepIndex((current) =>
              current + 1 < steps.length ? current + 1 : current
            );
          }, 350);
        },
      }}
    />
  );
}
