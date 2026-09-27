import { useSyncExternalStore } from 'react';
import { qortalAvatarUrl } from './mentionSearch';

const loaded = new Map<string, string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function rememberLoadedAvatar(name: string | undefined, src: string | undefined) {
  if (!name || name === 'User' || !src) return;
  if (loaded.get(name) === src) return;
  loaded.set(name, src);
  emit();
}

export function loadedAvatarSrc(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return loaded.get(name);
}

export function avatarDisplayUrl(name: string | undefined): string | undefined {
  if (!name || name === 'User') return undefined;
  return loaded.get(name) || qortalAvatarUrl(name);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLoadedAvatar(name: string | undefined): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => loadedAvatarSrc(name),
    () => undefined
  );
}

export function resetLoadedAvatars() {
  loaded.clear();
  emit();
}
