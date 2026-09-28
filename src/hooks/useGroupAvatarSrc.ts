import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  groupAvatarUrl,
  loadedGroupAvatarSrc,
  rememberLoadedGroupAvatar,
  subscribeLoadedGroupAvatars,
  waitForGroupAvatar,
} from '../utils/groupMetadata';

type AvatarStep = 'quick' | 'direct' | 'waiting' | 'again' | 'none';

const AFTER_ERROR: Record<AvatarStep, AvatarStep> = {
  quick: 'direct',
  direct: 'waiting',
  waiting: 'none',
  again: 'none',
  none: 'none',
};

/**
 * A group's avatar URL once the image has loaded. Undefined while it loads,
 * and for a group with no avatar.
 *
 * The quick (async) request fails while the node has not downloaded the
 * avatar. A direct request makes the node fetch it. If that is still too
 * slow, wait until the node has it and ask once more.
 */
export function useGroupAvatarSrc(
  ownerName?: string,
  groupId?: number
): string | undefined {
  const loaded = useSyncExternalStore(
    subscribeLoadedGroupAvatars,
    () => loadedGroupAvatarSrc(ownerName, groupId),
    () => undefined
  );
  const [step, setStep] = useState<AvatarStep>('quick');

  useEffect(() => {
    setStep('quick');
  }, [ownerName, groupId]);

  const url =
    !ownerName || !groupId || loaded || step === 'waiting' || step === 'none'
      ? undefined
      : groupAvatarUrl(ownerName, groupId, { async: step === 'quick' });

  useEffect(() => {
    if (!url || !ownerName || !groupId) return;
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active) rememberLoadedGroupAvatar(ownerName, groupId, url);
    };
    image.onerror = () => {
      if (active) setStep((current) => AFTER_ERROR[current]);
    };
    image.src = url;
    return () => {
      active = false;
    };
  }, [groupId, ownerName, url]);

  useEffect(() => {
    if (step !== 'waiting' || !ownerName || !groupId) return;
    let active = true;
    void waitForGroupAvatar(ownerName, groupId).then((ready) => {
      if (active) setStep(ready ? 'again' : 'none');
    });
    return () => {
      active = false;
    };
  }, [groupId, ownerName, step]);

  return loaded;
}
