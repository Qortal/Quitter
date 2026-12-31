import { getDefaultStore } from 'jotai';
import {
  blockedNamesAtom,
  hasFetchedBlockedNamesAtom,
} from '../state/global/blockedNames';

const BLOCKED_FETCH_GUARD = Symbol.for('torq.blockedFetch');
// The list as this device last saw it, for the next launch's first frames.
const STORAGE_KEY = 'torq-blocked-names';

type QortalRequest = (params: Record<string, unknown>) => Promise<unknown>;

declare const qortalRequest: QortalRequest | undefined;

/**
 * Check if a user name is blocked
 * @param userName - The user name to check
 * @returns true if the user is blocked, false otherwise
 */
export function isNameBlocked(userName: string): boolean {
  const store = getDefaultStore();
  const blockedNames = store.get(blockedNamesAtom);
  return blockedNames.has(userName);
}

/**
 * Get all blocked names
 * @returns Set of blocked user names
 */
export function getBlockedNames(): Set<string> {
  const store = getDefaultStore();
  return store.get(blockedNamesAtom);
}

export function rememberBlockedNames(names: string[]) {
  const store = getDefaultStore();
  store.set(blockedNamesAtom, new Set(names));
  store.set(hasFetchedBlockedNamesAtom, true);
  storeBlockedNames(names);
}

/**
 * Keeps a block or unblock Hub has just made, so buttons, posts and the
 * Blocked users page show it without asking Hub for the whole list again.
 */
export function applyBlockChange(names: string[], blocked: boolean) {
  const store = getDefaultStore();
  const next = new Set(store.get(blockedNamesAtom));
  for (const name of names) {
    if (blocked) next.add(name);
    else next.delete(name);
  }
  store.set(blockedNamesAtom, next);
  storeBlockedNames([...next]);
}

/** Keeps the list Hub or GO just gave for the next launch. */
export function storeBlockedNames(names: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(names));
  } catch {
    // Without storage the next launch starts empty, as it used to.
  }
}

/**
 * Starts from the list this device saw last, so the first render need not
 * wait for Hub or GO to answer. It is not marked fetched: the list is still
 * asked for, and the answer replaces it.
 */
export function restoreBlockedNames() {
  const store = getDefaultStore();
  if (store.get(hasFetchedBlockedNamesAtom)) return;
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || 'null'
    );
    if (!Array.isArray(saved)) return;
    const names = saved.filter(
      (name): name is string => typeof name === 'string'
    );
    store.set(blockedNamesAtom, new Set(names));
  } catch {
    // A damaged entry is ignored; the fetch fills the list.
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/** Name Hub would refuse because it is on the Qortal blocked list. */
export function blockedNameInUrl(
  url: string
): { name: string; kind: 'search' | 'resource' } | null {
  if (getBlockedNames().size === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(url, 'http://torq.local');
  } catch {
    return null;
  }

  const blocked = (name: string) => {
    let decoded = name;
    try {
      decoded = decodeURIComponent(name.replace(/\+/g, ' '));
    } catch {
      decoded = name;
    }
    return isNameBlocked(decoded);
  };

  if (parsed.pathname.includes('/arbitrary/resources')) {
    const name = parsed.searchParams.get('name');
    if (name && blocked(name)) return { name, kind: 'search' };
    return null;
  }

  const match = parsed.pathname.match(/\/arbitrary\/[^/]+\/([^/]+)\/[^/]+/);
  if (!match || !blocked(match[1])) return null;
  return { name: match[1], kind: 'resource' };
}

export function blockedResourceResponse(url: string): Response | null {
  const hit = blockedNameInUrl(url);
  if (!hit) return null;
  const body = hit.kind === 'search' ? '[]' : JSON.stringify({ text: '' });
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Skip Core reads for blocked names so their cards do not sit on a loader. */
export function installBlockedResourceGuard() {
  if (typeof window === 'undefined') return;
  const current = window.fetch;
  if ((current as typeof current & { [BLOCKED_FETCH_GUARD]?: boolean })[BLOCKED_FETCH_GUARD]) {
    return;
  }
  const original = current.bind(window);
  const wrapped = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const blocked = blockedResourceResponse(requestUrl(input));
    if (blocked) return blocked;
    return original(input, init);
  }) as typeof window.fetch;
  (wrapped as typeof wrapped & { [BLOCKED_FETCH_GUARD]?: boolean })[BLOCKED_FETCH_GUARD] = true;
  window.fetch = wrapped;
}

function windowQortalRequest(): QortalRequest | null {
  const request = (window as unknown as { qortalRequest?: QortalRequest })
    .qortalRequest;
  return typeof request === 'function' ? request : null;
}

async function waitForQortalRequest(timeoutMs: number): Promise<QortalRequest | null> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const request = windowQortalRequest();
    if (request) return request;
    await new Promise((resolve) => window.setTimeout(resolve, 40));
  }
  return null;
}

/**
 * Loads the block list early, so the feed skips blocked names' post bodies.
 * main.tsx no longer waits for it: the list from the last launch covers the
 * first render.
 */
export async function primeBlockedNames(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (getDefaultStore().get(hasFetchedBlockedNamesAtom)) return;
  // Hub declares qortalRequest with `const`: a global name that never shows
  // up on window, so the wait below ran out on every launch and held the
  // first paint. There SocialApp loads the list once the user is signed in.
  if (typeof qortalRequest === 'function' && !windowQortalRequest()) return;
  const request = await waitForQortalRequest(800);
  if (!request) return;
  try {
    const response = await Promise.race([
      request({ action: 'GET_LIST_ITEMS', list_name: 'blockedNames' }),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
    ]);
    if (!Array.isArray(response)) return;
    rememberBlockedNames(response.filter((name) => typeof name === 'string'));
  } catch {
    // SocialApp retries after sign-in if Hub was not ready.
  }
}

