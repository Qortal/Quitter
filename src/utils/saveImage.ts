import { inHubWebview, streamSaveToHub } from './hubWebview';
import { FriendlyError } from './friendlyError';

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

type QortalRequest = (params: Record<string, unknown>) => Promise<unknown>;

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
};

export function extensionForImageMime(mime: string) {
  const type = mime.toLowerCase().split(';')[0].trim();
  return IMAGE_EXTENSIONS[type] || '';
}

/** Filesystem-safe name fragment. Keeps spaces so "Simon James" stays readable. */
export function imageAuthorToken(name: string | undefined) {
  return String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function filenameForImageDataUrl(
  dataUrl: string,
  index: number,
  authorName?: string
) {
  const headerMime = dataUrl.match(/^data:([^;,]+)/i)?.[1] || '';
  const mime =
    headerMime ||
    (/\.png(?:\?|#|$)/i.test(dataUrl) ? 'image/png' : '') ||
    (/\.webp(?:\?|#|$)/i.test(dataUrl) ? 'image/webp' : '') ||
    (/\.gif(?:\?|#|$)/i.test(dataUrl) ? 'image/gif' : '') ||
    'image/jpeg';
  const who = imageAuthorToken(authorName);
  const stem = who
    ? `torq-photo-${who}-${index + 1}`
    : `torq-photo-${index + 1}`;
  return `${stem}.${extensionForImageMime(mime) || 'jpg'}`;
}

function alignFilename(filename: string, mime: string) {
  const ext = extensionForImageMime(mime);
  if (!ext) return filename;
  if (filename.toLowerCase().endsWith(`.${ext}`)) return filename;
  const stem = filename.replace(/\.[^.]+$/, '') || 'torq-photo';
  return `${stem}.${ext}`;
}

function sniffImageMime(bytes: Uint8Array) {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46
  ) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return '';
}

function decodeBase64(payload: string) {
  const cleaned = payload.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = cleaned + '='.repeat((4 - (cleaned.length % 4)) % 4);
  return atob(padded);
}

function blobFromDataUrl(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new FriendlyError("Couldn't read this image.");
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  const headerMime = header.match(/^data:([^;,]+)/i)?.[1]?.toLowerCase() || '';
  let binary = '';
  try {
    binary = /;base64/i.test(header)
      ? decodeBase64(payload)
      : decodeURIComponent(payload);
  } catch {
    throw new FriendlyError("Couldn't read this image.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (!bytes.length) throw new FriendlyError("Couldn't read this image.");
  const sniffed = sniffImageMime(bytes);
  const mime = sniffed || (headerMime.startsWith('image/') ? headerMime : 'image/jpeg');
  return new Blob([bytes], { type: mime });
}

function arbitraryCandidates(source: string) {
  const match = source.match(/\/arbitrary\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)/i);
  if (!match) return [source];
  const [, service, name, identifier] = match;
  let key = '';
  try {
    key = new URL(source, 'http://torq.local').searchParams.get('key') || '';
  } catch {
    key = '';
  }
  const params = new URLSearchParams();
  params.set('async', 'false');
  if (key) params.set('key', key);
  const direct = `/arbitrary/${service}/${name}/${identifier}?${params.toString()}`;
  return direct === source ? [source] : [direct, source];
}

async function blobFromResponse(response: Response) {
  if (!response.ok) return null;
  const blob = await response.blob();
  if (!blob.size) return null;
  const declared = blob.type.toLowerCase().split(';')[0].trim();
  if (declared.startsWith('image/')) return blob;
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const sniffed = sniffImageMime(head);
  if (!sniffed) return null;
  return new Blob([await blob.arrayBuffer()], { type: sniffed });
}

async function blobFromRemote(source: string) {
  let lastError: unknown;
  for (const candidate of arbitraryCandidates(source)) {
    try {
      const blob = await blobFromResponse(await fetch(candidate));
      if (blob) return blob;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new FriendlyError("Couldn't read this image.");
}

async function bytesForImage(source: string) {
  const value = source.trim();
  if (!value) throw new FriendlyError("Couldn't read this image.");
  if (value.startsWith('data:')) return blobFromDataUrl(value);
  return blobFromRemote(value);
}

function hubSave(): QortalRequest | null {
  try {
    if (typeof qortalRequest === 'function') return qortalRequest;
  } catch {
    /* Hub has not injected the request bridge. */
  }
  const fromWindow = (globalThis as { qortalRequest?: unknown }).qortalRequest;
  return typeof fromWindow === 'function' ? (fromWindow as QortalRequest) : null;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'error' in error) {
    const inner = (error as { error?: unknown }).error;
    if (typeof inner === 'string') return inner;
    if (inner && typeof inner === 'object') return errorText(inner);
  }
  return '';
}

function isUserDecline(error: unknown) {
  const text = errorText(error).toLowerCase();
  return text.includes('declin') || text.includes('abort');
}

function resolvedError(result: unknown) {
  if (typeof result === 'string') {
    try {
      return errorText(JSON.parse(result) as unknown);
    } catch {
      return '';
    }
  }
  return errorText(result);
}

function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/** A photo shown on the page as a file, named the way a save would name it. */
export async function imageFileFrom(
  source: string,
  filename: string
): Promise<File> {
  const blob = await bytesForImage(source);
  const mime = blob.type || 'image/jpeg';
  return new File([blob], alignFilename(filename, mime), { type: mime });
}

export async function saveImageFromDataUrl(
  dataUrl: string,
  filename: string
): Promise<'saved' | 'cancelled'> {
  const blob = await bytesForImage(dataUrl);
  const mime = blob.type || 'image/jpeg';
  const savedName = alignFilename(filename, mime);
  const request = hubSave();
  // Hub's webview loses the blob of a SAVE_FILE and still reports it saved.
  if (request && inHubWebview()) {
    return streamSaveToHub(request, blob, savedName);
  }
  if (request) {
    try {
      const result = await request({
        action: 'SAVE_FILE',
        filename: savedName,
        blob,
        mimeType: mime,
      });
      const failure = resolvedError(result);
      if (!failure) return 'saved';
      if (isUserDecline(failure)) return 'cancelled';
    } catch (error) {
      if (isUserDecline(error)) return 'cancelled';
    }
  }
  downloadBlob(blob, savedName);
  return 'saved';
}
