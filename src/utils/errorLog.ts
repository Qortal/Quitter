/**
 * The last few errors Torq ran into, kept in memory only. Hub has no DevTools
 * to look at, so the error screens offer "Copy details", which puts these on
 * the clipboard for a bug report. Nothing here is ever sent anywhere.
 *
 * In DevTools (or over Hub's debug port), `__torqErrors` lists them too.
 */
import { TORQ_VERSION } from '../constants/version';
import { resolveQdnBase } from './hubLocation';

export type ErrorLogEntry = {
  /** When it last happened (ms since 1970). */
  at: number;
  /** Where it was caught: error, promise, render, route, or a caller's label. */
  source: string;
  /** Torq's page at the time, without the node's /render/... part. */
  route: string;
  message: string;
  /** The first lines of the stack, when there is one. */
  stack?: string;
  /** The same error again soon after is counted here, not added again. */
  count: number;
};

const LIMIT = 20;
const STACK_LINES = 6;
const MESSAGE_LIMIT = 500;
// The same error repeating within this time folds into one entry.
const REPEAT_MS = 60_000;

// Browser noise that says nothing about Torq: a layout loop the browser
// settles itself, and errors from scripts of other origins, which hide
// everything but "Script error."
const IGNORED = [/^ResizeObserver loop/i, /^Script error\.?$/i];

let entries: ErrorLogEntry[] = [];
// The same Error object is often reported twice (by a boundary, then a page).
let recorded = new WeakSet<object>();
let installed = false;

function currentRoute(): string {
  if (typeof window === 'undefined') return '';
  const path = window.location.pathname;
  const base = resolveQdnBase();
  const inside = base && path.startsWith(base) ? path.slice(base.length) : path;
  return inside || '/';
}

function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

function trimStack(
  stack: string | undefined,
  message: string
): string | undefined {
  if (!stack) return undefined;
  const lines = stack
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  // Chrome starts the stack with the message itself ("TypeError: …").
  const first = lines[0] ?? '';
  const firstMessageLine = message.split('\n')[0];
  if (/^[\w$]*Error\b/.test(first) && first.includes(firstMessageLine)) {
    lines.shift();
  }
  return lines.length ? lines.slice(0, STACK_LINES).join('\n') : undefined;
}

/** A readable message and stack for anything that can be thrown. */
export function describeError(reason: unknown): {
  message: string;
  stack?: string;
} {
  if (reason instanceof Error) {
    const prefix =
      reason.name && reason.name !== 'Error' ? `${reason.name}: ` : '';
    const message = clip(
      `${prefix}${reason.message || '(no message)'}`,
      MESSAGE_LIMIT
    );
    return { message, stack: trimStack(reason.stack, reason.message) };
  }
  if (typeof reason === 'string')
    return { message: clip(reason, MESSAGE_LIMIT) };
  if (reason && typeof reason === 'object') {
    // Hub turns down a qortalRequest with a plain object, e.g. { error: '…' }.
    const { message, error } = reason as { message?: unknown; error?: unknown };
    const text =
      typeof message === 'string' && message
        ? message
        : typeof error === 'string' && error
          ? error
          : safeJson(reason);
    return { message: clip(text, MESSAGE_LIMIT) };
  }
  return { message: String(reason) };
}

/**
 * Keeps an error in the log. `source` says where it was caught, for example
 * "render" or "Follow". Returns the entry, or null when it was left out.
 */
export function recordError(
  reason: unknown,
  source = 'caught'
): ErrorLogEntry | null {
  if (reason && typeof reason === 'object') {
    if (recorded.has(reason)) return null;
    recorded.add(reason);
  }
  const { message, stack } = describeError(reason);
  if (IGNORED.some((pattern) => pattern.test(message))) return null;

  const at = Date.now();
  const route = currentRoute();
  const last = entries[entries.length - 1];
  if (
    last &&
    last.message === message &&
    last.source === source &&
    last.stack === stack &&
    at - last.at < REPEAT_MS
  ) {
    last.count += 1;
    last.at = at;
    last.route = route;
    return last;
  }

  const entry: ErrorLogEntry = { at, source, route, message, stack, count: 1 };
  entries.push(entry);
  if (entries.length > LIMIT) entries = entries.slice(-LIMIT);
  return entry;
}

/** The kept errors, oldest first. */
export function getErrorLog(): ErrorLogEntry[] {
  return entries.slice();
}

/** Forgets every kept error (tests, and a fresh start). */
export function clearErrorLog(): void {
  entries = [];
  recorded = new WeakSet<object>();
}

function clock(at: number): string {
  const time = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`;
}

function formatEntry(entry: ErrorLogEntry): string {
  const repeats = entry.count > 1 ? ` · ×${entry.count}` : '';
  const head = `[${clock(entry.at)}] ${entry.source} · ${entry.route}${repeats}`;
  return [head, entry.message, entry.stack].filter(Boolean).join('\n');
}

/**
 * Text for "Copy details": Torq's version, where it is, the error on screen
 * (when given) and the recent errors, newest first.
 */
export function formatErrorDetails(focus?: unknown): string {
  const lines = [
    `Torq ${TORQ_VERSION} · ${new Date().toISOString()}`,
    `Page: ${currentRoute()}`,
  ];
  if (typeof navigator !== 'undefined' && navigator.userAgent) {
    lines.push(`Browser: ${navigator.userAgent}`);
  }

  const recent = entries.slice().reverse();
  if (focus !== undefined && focus !== null) {
    const { message, stack } = describeError(focus);
    lines.push('', 'This error:', message);
    if (stack) lines.push(stack);
  }
  if (recent.length) {
    lines.push('', `Recent errors (${recent.length}, newest first):`);
    for (const entry of recent) lines.push('', formatEntry(entry));
  } else if (focus === undefined || focus === null) {
    lines.push('', 'No errors kept.');
  }
  return lines.join('\n');
}

/**
 * Keeps every error that nothing else caught: thrown in a handler or timer,
 * or a promise that failed with no catch. Missing images and other files
 * don't reach these listeners, so they stay out of the log.
 */
export function installErrorLog(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    if (event.error !== undefined && event.error !== null) {
      recordError(event.error, 'error');
      return;
    }
    if (!event.message) return;
    const where = event.filename
      ? `${event.filename}:${event.lineno}:${event.colno}`
      : undefined;
    const entry = recordError(event.message, 'error');
    if (entry && where && !entry.stack) entry.stack = where;
  });

  window.addEventListener(
    'unhandledrejection',
    (event: PromiseRejectionEvent) => {
      recordError(event.reason, 'promise');
    }
  );

  try {
    Object.defineProperty(window, '__torqErrors', {
      configurable: true,
      get: getErrorLog,
    });
  } catch {
    // Only a convenience for DevTools.
  }
}
