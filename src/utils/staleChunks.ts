/**
 * Torq loads some parts (a profile's Revs tab, the Rev viewer and editor, the
 * emoji picker...) only when they are first needed, from files named after
 * their contents. Publishing Torq again replaces those files, so a Torq that
 * stayed open since then asks for files that are gone. Nothing but loading
 * Torq again fixes that: trying the same part again fails the same way.
 */

import { setQortalFullScreen } from '../hooks/useQortalFullScreen';
import {
  bootBackground,
  readHubFrameTheme,
  readHubIdentifier,
  readHubLang,
  readStoredUiTheme,
} from './hubBoot';

// What browsers and Vite say when a module file can't be loaded.
const STALE_CHUNK = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
  /is not a valid JavaScript MIME type/i,
  /Loading (CSS )?chunk [\w-]+ failed/i,
];

/** The error came from a part of an older Torq that can't be loaded now. */
export function isStaleChunkError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return STALE_CHUNK.some((pattern) => pattern.test(message));
}

/** The address of the module file a failed import names, if it does. */
export function failedModuleUrl(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/https?:\/\/[^\s'"?#]+\.(?:m?js|tsx?)\b/);
  return match ? match[0] : null;
}

/**
 * Where Torq is, as Hub would open it: Torq drops Hub's theme, lang and
 * identifier from its URL, and the node renders a URL without them in light
 * and English whatever Hub shows. A new time skips any cached page.
 */
export function torqReloadUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set('theme', readHubFrameTheme());
  url.searchParams.set('lang', readHubLang());
  url.searchParams.set('identifier', readHubIdentifier());
  url.searchParams.set('time', String(Date.now()));
  return url.href;
}

/** Loads Torq again, where it is, so the newest version opens. */
export function reloadTorq(): void {
  // GO hides its bars for a full screen view until Torq says otherwise, and
  // the next Torq won't know a view had asked.
  setQortalFullScreen(false);
  try {
    // Keep the frame's colour while the next Torq loads.
    const background = bootBackground(readHubFrameTheme(), readStoredUiTheme());
    document.documentElement.style.background = background;
    if (document.body) document.body.style.background = background;
    window.location.replace(torqReloadUrl());
  } catch {
    window.location.reload();
  }
}
