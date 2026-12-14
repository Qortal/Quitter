import type { To } from 'react-router-dom';
import { inHubWebview } from './hubWebview';
import { TORQ_APP_NAME } from './quitterCompat';

const RENDER_BASE_RE = /^\/render\/(?:APP|WEBSITE)\/[^/]+/i;

type QdnWindow = Window & {
  _qdnBase?: string;
  _qdnName?: string;
  _qdnService?: string;
  _qdnIdentifier?: string;
};

let historyPaths: string[] = [];
let historyIndex = -1;
let skipNextHistoryEntry = false;
let hubBackIndex: number | null = null;
let historyReported = false;

function qdnWindow(): QdnWindow | undefined {
  if (typeof window === 'undefined') return undefined;
  return window as QdnWindow;
}

export function resolveQdnBase(): string {
  const injected = qdnWindow()?._qdnBase;
  if (typeof injected === 'string' && injected.trim()) {
    return injected.replace(/\/$/, '');
  }
  if (typeof window === 'undefined') return '';
  const match = window.location.pathname.match(RENDER_BASE_RE);
  return match ? match[0] : '';
}

export function currentQortalAppName(): string {
  const injected = qdnWindow()?._qdnName?.trim();
  if (injected) return injected;
  const base = resolveQdnBase();
  const parts = base.split('/').filter(Boolean);
  const fromBase = parts[parts.length - 1];
  if (fromBase) {
    try {
      return decodeURIComponent(fromBase);
    } catch {
      return fromBase;
    }
  }
  return TORQ_APP_NAME;
}

export function currentQortalService(): 'APP' | 'WEBSITE' {
  const injected = qdnWindow()?._qdnService?.toUpperCase();
  if (injected === 'WEBSITE') return 'WEBSITE';
  return 'APP';
}

export function normalizeHubPath(path: string): string {
  // Hub refresh does `/render/{service}/{name}${path}?theme=&identifier=&time=`.
  // Any `?` we report is concatenated into that URL and corrupts `identifier`.
  const [pathname] = String(path || '').split(/[?#]/);
  let next = pathname || '/';
  const base = resolveQdnBase();
  if (base && (next === base || next.startsWith(`${base}/`))) {
    next = next.slice(base.length) || '/';
  }
  next = next.replace(RENDER_BASE_RE, '') || '/';
  if (!next.startsWith('/')) next = `/${next}`;
  if (next.length > 1) next = next.replace(/\/$/, '');
  return next;
}

/** Hub copy-link is `qortal://APP/{name}{path}`. Home must be empty, not `/?theme=`. */
export function hubDisplayPath(path: string): string {
  const normalized = normalizeHubPath(path);
  return normalized === '/' ? '' : normalized;
}

function hubResourceIdentifier(): string | undefined {
  const identifier = String(qdnWindow()?._qdnIdentifier || '').trim();
  if (!identifier || identifier === 'null' || identifier === 'undefined') {
    return undefined;
  }
  if (identifier.startsWith('?') || /[&=]/.test(identifier)) {
    return undefined;
  }
  return identifier;
}

export function toAppPath(path: To): To {
  if (typeof path !== 'string') return path;
  return normalizeHubPath(path);
}

export function buildPublishedPostLink(name: string, identifier: string): string {
  return `qortal://APP/${currentQortalAppName()}/post/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
}

/** A reply link opens the parent conversation and focuses that reply. */
export function buildSharedPostLink(
  name: string,
  identifier: string,
  parent?: { name?: string; identifier?: string } | null
): string {
  const parentName = parent?.name?.trim() || '';
  const parentId = parent?.identifier?.trim() || '';
  if (parentName && parentId && parentId !== identifier) {
    return `${buildPublishedPostLink(parentName, parentId)}/reply/${encodeURIComponent(identifier)}`;
  }
  return buildPublishedPostLink(name, identifier);
}

/**
 * Hub's or GO's Back is about to show an earlier page. `currentIndex` is the
 * entry it moved to, so Torq's next push or replace starts from there too.
 */
export function markHubNavigationAsNonManual(currentIndex?: unknown) {
  skipNextHistoryEntry = true;
  hubBackIndex = Number.isInteger(currentIndex)
    ? (currentIndex as number)
    : null;
}

/**
 * Back asked for the page already on screen. The router reports nothing
 * then, and the mark would swallow the next new page instead.
 */
export function clearHubNonManualNavigation() {
  skipNextHistoryEntry = false;
  hubBackIndex = null;
}

function hubParentWindow(): Window | null {
  if (typeof window === 'undefined') return null;
  if (window.parent && window.parent !== window) return window.parent;
  if (window.top && window.top !== window) return window.top;
  // Hub's webview has no frame above Torq: it listens on Torq's own window.
  if (inHubWebview()) return window;
  return null;
}

function postToHub(data: Record<string, unknown>) {
  const target = hubParentWindow();
  if (!target) return;
  target.postMessage({ requestedHandler: 'UI', ...data }, '*');
}

/**
 * The mouse's back and forward buttons. They step through the same list
 * Hub's Back uses, both ways, and tell Hub where they stopped so its Back
 * carries on from there. Returns the path to open, or null at either end.
 */
export function stepHubHistory(delta: -1 | 1): string | null {
  const target = historyIndex + delta;
  if (historyIndex < 0 || target < 0 || target >= historyPaths.length) {
    return null;
  }
  markHubNavigationAsNonManual(target);
  historyIndex = target;
  postToHub({
    action: 'NAVIGATION_HISTORY',
    payload: {
      customQDNHistoryPaths: historyPaths,
      currentIndex: historyIndex,
      isDOMContentLoaded: false,
    },
  });
  return historyPaths[target];
}

export function resetHubLocationHistory() {
  historyPaths = [];
  historyIndex = -1;
  skipNextHistoryEntry = false;
  hubBackIndex = null;
  historyReported = false;
}

/**
 * `replace` swaps the current Back entry instead of adding one, the way the
 * router's own replace works. Profile tabs use it, so Back leaves the
 * profile rather than stepping through every tab that was swiped past.
 */
export function notifyHubDisplayedPath(
  path: string,
  { replace = false }: { replace?: boolean } = {}
) {
  const normalized = hubDisplayPath(path);
  const identifier = hubResourceIdentifier();
  postToHub({
    action: 'QDN_RESOURCE_DISPLAYED',
    service: currentQortalService(),
    name: currentQortalAppName(),
    path: normalized,
    ...(identifier ? { identifier } : {}),
  });

  if (skipNextHistoryEntry) {
    skipNextHistoryEntry = false;
    // Follow Back to the entry Hub or GO shows now. Without its index (or
    // when its list is longer after a reload), the nearest earlier entry
    // with this path is the one.
    const at = hubBackIndex;
    hubBackIndex = null;
    if (at !== null && historyPaths[at] === normalized) {
      historyIndex = at;
    } else if (historyIndex > 0) {
      const found = historyPaths.lastIndexOf(normalized, historyIndex - 1);
      if (found >= 0) historyIndex = found;
    }
    return;
  }

  if (historyPaths[historyIndex] !== normalized) {
    historyPaths = historyPaths.slice(0, historyIndex + 1);
    if (
      replace &&
      historyIndex > 0 &&
      historyPaths[historyIndex - 1] === normalized
    ) {
      // Replacing with the page Back would return to leaves that page, not
      // two identical steps in a row.
      historyPaths.pop();
    } else if (replace && historyIndex >= 0) {
      historyPaths[historyIndex] = normalized;
    } else {
      historyPaths.push(normalized);
    }
    historyIndex = historyPaths.length - 1;
  }

  // Hub and GO add the first report to their own list and take later ones
  // as the whole list, so only the very first one is marked as a load.
  const firstReport = !historyReported;
  historyReported = true;
  postToHub({
    action: 'NAVIGATION_HISTORY',
    payload: {
      customQDNHistoryPaths: historyPaths,
      currentIndex: historyIndex,
      isDOMContentLoaded: firstReport,
    },
  });
}
