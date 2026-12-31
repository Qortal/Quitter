import { lazy, type ComponentType } from 'react';

/**
 * Hands lazy() a file that is already here at once. Even a settled promise
 * makes the first render wait for it, and a fallback React shows is then
 * held for 300ms.
 */
function ready<T>(value: T): Promise<T> {
  return {
    then: (resolve: (value: T) => void) => resolve(value),
  } as unknown as Promise<T>;
}

/**
 * A part of Torq in a file of its own, loaded the first time it's shown or
 * earlier with preload(). Once its file is here it renders at once.
 */
export function lazyPart<M, P extends object>(
  load: () => Promise<M>,
  pick: (module: M) => ComponentType<P>
) {
  let loaded: M | undefined;
  let loading: Promise<M> | undefined;

  const fetchPart = (): Promise<M> => {
    loading ??= load().then(
      (module) => (loaded = module),
      (error: unknown) => {
        // An early load that failed may work when the part is shown; one
        // that fails then is the part's boundary's to explain.
        loading = undefined;
        throw error;
      }
    );
    return loading;
  };

  const Part = lazy(() =>
    loaded
      ? ready({ default: pick(loaded) })
      : fetchPart().then((module) => ({ default: pick(module) }))
  );

  return {
    Part,
    /** Starts loading the part's file, if it hasn't loaded yet. */
    preload(): void {
      if (!loaded) fetchPart().catch(() => {});
    },
    /** The part's file has loaded. */
    isLoaded: (): boolean => loaded !== undefined,
  };
}
