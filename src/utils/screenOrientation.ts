/** Ask the phone to stay upright, or turn sideways for a wide video. */
export async function lockScreenOrientation(mode: 'portrait' | 'landscape') {
  const host = globalThis as {
    __torqVideoOrientation?: string;
    qortalRequest?: (params: { action: string; mode: string }) => Promise<unknown>;
  };
  host.__torqVideoOrientation = mode;
  const orientation = screen.orientation as
    | { lock?: (next: string) => Promise<void> }
    | undefined;
  try {
    await orientation?.lock?.(mode);
  } catch {
    // The browser may reject the lock until a video is fullscreen.
  }
  if (typeof host.qortalRequest !== 'function') return;
  try {
    await host.qortalRequest({ action: 'SCREEN_ORIENTATION', mode });
  } catch {
    // Older Hub builds omit this action.
  }
}
