type QortalRequest = (params: Record<string, unknown>) => Promise<unknown>;
type QortalRequestWithTimeout = (
  params: Record<string, unknown>,
  timeout: number
) => Promise<unknown>;

/**
 * Qortal Hub's test build of October 2026 runs each Q-App in a webview of
 * its own instead of a frame inside Hub's page. Torq is then the top window
 * of an Electron page, and Hub's bridge picks up requests posted to Torq's
 * own window. That bridge copies each request between processes, which
 * turns a Blob or File into an empty object; bytes and text get through.
 */
export function inHubWebview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.top !== window.self) return false;
  } catch {
    return false;
  }
  return /\bElectron\//.test(navigator.userAgent);
}

// The first request waits on Hub's question and then on a folder picker.
const OPEN_TIMEOUT_MS = 60 * 60 * 1000;
const CHUNK_TIMEOUT_MS = 60 * 1000;
const DEFAULT_CHUNK_BYTES = 256 * 1024;

function withTimeout(): QortalRequestWithTimeout | null {
  const fn = (globalThis as { qortalRequestWithTimeout?: unknown })
    .qortalRequestWithTimeout;
  return typeof fn === 'function' ? (fn as QortalRequestWithTimeout) : null;
}

function errorCode(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const { code, error: inner } = error as { code?: unknown; error?: unknown };
    if (typeof code === 'string') return code;
    if (typeof inner === 'string') return inner;
  }
  return '';
}

/**
 * Saves a file through Hub's own save dialog in small byte chunks, the way
 * the webview Hub can carry it (FILE_SAVE_OPEN, _WRITE, _FINISH).
 */
export async function streamSaveToHub(
  request: QortalRequest,
  blob: Blob,
  filename: string
): Promise<'saved' | 'cancelled'> {
  const ask = (params: Record<string, unknown>, timeout: number) => {
    const timed = withTimeout();
    return timed ? timed(params, timeout) : request(params);
  };

  let opened: { saveId?: unknown; maxChunkBytes?: unknown };
  try {
    opened = (await ask(
      { action: 'FILE_SAVE_OPEN', filename, size: blob.size },
      OPEN_TIMEOUT_MS
    )) as typeof opened;
  } catch (error) {
    if (errorCode(error) === 'SAVE_CANCELLED') return 'cancelled';
    throw error;
  }
  const saveId = opened?.saveId;
  if (typeof saveId !== 'string') throw new Error('Hub did not start the save');
  const limit = Number(opened.maxChunkBytes);
  const chunkBytes =
    limit > 0 ? Math.min(limit, DEFAULT_CHUNK_BYTES) : DEFAULT_CHUNK_BYTES;

  try {
    for (let offset = 0; offset < blob.size; offset += chunkBytes) {
      const data = new Uint8Array(
        await blob.slice(offset, offset + chunkBytes).arrayBuffer()
      );
      await ask(
        { action: 'FILE_SAVE_WRITE', saveId, offset, data },
        CHUNK_TIMEOUT_MS
      );
    }
    await ask({ action: 'FILE_SAVE_FINISH', saveId }, CHUNK_TIMEOUT_MS);
  } catch (error) {
    await Promise.resolve(
      ask({ action: 'FILE_SAVE_ABORT', saveId }, CHUNK_TIMEOUT_MS)
    ).catch(() => undefined);
    if (errorCode(error) === 'SAVE_CANCELLED') return 'cancelled';
    throw error;
  }
  return 'saved';
}
