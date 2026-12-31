import { useCallback, useEffect, useMemo, useState } from 'react';
import { Avatar, type AvatarProps } from '@mui/material';
import {
  qortalAvatarUrl,
  type QortalAvatarService,
} from '../utils/mentionSearch';
import { knockOutNearBlackFromImage } from '../utils/avatarTransparency';
import { useRevRing } from '../hooks/useRevRing';
import { revOriginOf } from '../state/global/revs';
import {
  rememberLoadedAvatar,
  useAvatarMoves,
  useAvatarStorePending,
  useLoadedAvatar,
} from '../utils/loadedAvatar';
import {
  confirmAvatarMissing,
  useAvatarMissing,
} from '../utils/missingAvatars';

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
  /**
   * Fetch the picture only once the avatar scrolls into view, for long
   * lists. MUI's Avatar fetches its picture as soon as it is built, whatever
   * the img's `loading` says.
   */
  lazy?: boolean;
};

// How far ahead of the view a lazy avatar starts loading, also inside
// scrolling lists and menus (scrollMargin, where the browser has it).
const LAZY_MARGIN = '200px';

/** True once the element has come into view (at once without an observer). */
function useInView(enabled: boolean) {
  const [inView, setInView] = useState(!enabled);
  const [node, setNode] = useState<Element | null>(null);
  useEffect(() => {
    if (inView || !node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setInView(true);
        observer.disconnect();
      },
      {
        rootMargin: LAZY_MARGIN,
        scrollMargin: LAZY_MARGIN,
      } as IntersectionObserverInit
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [inView, node]);
  return { inView, setNode };
}

export function QortalAvatar({
  name,
  src,
  imgProps,
  preferOriginal = false,
  transparentBackground = false,
  revRing = true,
  revRingTap = false,
  lazy = false,
  sx,
  onClick,
  ref,
  ...props
}: QortalAvatarProps) {
  const { inView, setNode } = useInView(lazy);
  const setRefs = useCallback(
    (element: HTMLDivElement | null) => {
      setNode(element);
      if (typeof ref === 'function') ref(element);
      else if (ref) ref.current = element;
    },
    [ref, setNode]
  );
  const { ring, open } = useRevRing(revRing ? name : undefined);
  const tappable = Boolean(revRingTap && ring);
  const explicitSrc = typeof src === 'string' ? src : undefined;
  // A name that never published a thumbnail shows its initial at once, or
  // goes straight to the original picture where that's allowed.
  const thumbnailMissing = useAvatarMissing(explicitSrc ? undefined : name);
  const steps = useMemo(
    () =>
      avatarFetchSteps(preferOriginal).filter(
        (step) => !thumbnailMissing || step.service !== 'THUMBNAIL'
      ),
    [preferOriginal, thumbnailMissing]
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [knockedSrc, setKnockedSrc] = useState<string | undefined>();
  const cachedSrc = useLoadedAvatar(name);
  // A see-through copy is one still frame: a moving avatar keeps moving.
  const moves = useAvatarMoves(transparentBackground ? name : undefined);
  // At the start of an open, wait a moment for this device's copy.
  const storePending = useAvatarStorePending();
  const waitForCopy =
    storePending &&
    Boolean(name) &&
    (!explicitSrc || explicitSrc.includes('/qortal_avatar'));

  useEffect(() => {
    setStepIndex(0);
    setKnockedSrc(undefined);
  }, [name, src, preferOriginal, thumbnailMissing]);

  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const resolved =
    explicitSrc ?? (step && avatarSrcForStep(name, undefined, step));

  // Off screen, a lazy avatar shows only a picture already loaded elsewhere.
  const currentSrc =
    (!moves && knockedSrc) ||
    cachedSrc ||
    (inView && !waitForCopy ? resolved : undefined);

  return (
    <Avatar
      data-rev-ring={ring}
      {...props}
      ref={setRefs}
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
          rememberLoadedAvatar(
            name,
            event.currentTarget.currentSrc,
            event.currentTarget
          );
          if (!transparentBackground || moves) return;
          const next = knockOutNearBlackFromImage(event.currentTarget);
          if (next) setKnockedSrc(next);
        },
        onError: (event) => {
          imgProps?.onError?.(event);
          if (explicitSrc || !resolved) return;
          const nextStep = () => {
            if (stepIndex + 1 >= steps.length) return;
            window.setTimeout(() => {
              setStepIndex((current) =>
                current + 1 < steps.length ? current + 1 : current
              );
            }, 350);
          };
          if (step?.service !== 'THUMBNAIL' || stepIndex > 0) {
            nextStep();
            return;
          }
          // Never published, or only not here yet? One search answers for
          // every avatar that failed with it; a missing one stops here.
          void confirmAvatarMissing(name).then((missing) => {
            if (!missing) nextStep();
          });
        },
      }}
    />
  );
}
