import { useEffect, useMemo, useState } from 'react';
import { Avatar, type AvatarProps } from '@mui/material';
import {
  qortalAvatarUrl,
  type QortalAvatarService,
} from '../utils/mentionSearch';
import { knockOutNearBlackFromImage } from '../utils/avatarTransparency';
import { useRevRing } from '../hooks/useRevRing';
import { revOriginOf } from '../state/global/revs';
import { rememberLoadedAvatar, useLoadedAvatar } from '../utils/loadedAvatar';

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
  /**
   * Show the gold ring while this person has Revs (on by default). Off where
   * a ring would be doubled or out of place, such as inside a Rev.
   */
  revRing?: boolean;
  /**
   * While ringed, a tap plays their Revs instead of what the avatar would
   * do. For avatars that stand for the person, not for menu icons, pickers,
   * or app logos.
   */
  revRingTap?: boolean;
};

export function QortalAvatar({
  name,
  src,
  imgProps,
  preferOriginal = false,
  transparentBackground = false,
  revRing = true,
  revRingTap = false,
  sx,
  onClick,
  ...props
}: QortalAvatarProps) {
  const { ring, open } = useRevRing(revRing ? name : undefined);
  const tappable = Boolean(revRingTap && ring);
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
      data-rev-ring={ring}
      {...props}
      onClick={
        tappable
          ? (event) => {
              if (open(revOriginOf(event.currentTarget))) {
                event.stopPropagation();
                event.preventDefault();
                return;
              }
              onClick?.(event);
            }
          : onClick
      }
      src={currentSrc}
      sx={{
        bgcolor: transparentBackground ? 'transparent' : undefined,
        ...(tappable && { cursor: 'pointer' }),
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
          // The see-through copy is for this spot only; every other avatar
          // of this name keeps the real picture.
          if (knockedSrc) return;
          rememberLoadedAvatar(name, event.currentTarget.currentSrc);
          if (!transparentBackground) return;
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
